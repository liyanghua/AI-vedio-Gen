import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PlanningBundle, PlanningBundleV2 } from "../../shared";
import {
  buildApprovedRevisionManifest,
  hashPlanningBundle,
  validateProjectId,
  WorkbenchCoreError,
} from "../core";
import type { ProjectStore } from "./project-store";

interface RevisionServiceOptions {
  root: string;
  projectStore: ProjectStore;
  clock?: () => Date;
}

export interface RevisionResult {
  projectId: string;
  revision: number;
  revisionOf: string;
}

export interface ImageRegenerationRevisionResult extends RevisionResult {
  beatIds: string[];
}

export class RevisionServiceError extends Error {
  public constructor(
    public readonly code: "REVISION_EXISTS" | "INVALID_REVISION",
    message: string,
  ) {
    super(message);
    this.name = "RevisionServiceError";
  }
}

const writeJson = async (filePath: string, value: unknown) =>
  writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);

const copyIfPresent = async (source: string, destination: string, recursive: boolean) => {
  try {
    await stat(source);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(source, destination, { recursive, force: true });
};

const cleanBundle = (bundle: PlanningBundle, projectId: string): PlanningBundle => ({
  ...bundle,
  brief: { ...bundle.brief, projectId },
  storyboard: {
    ...bundle.storyboard,
    projectId,
    scenes: bundle.storyboard.scenes.map((scene) => {
      const cleanScene = { ...scene };
      delete cleanScene.narrationAsset;
      return cleanScene;
    }),
  },
  narration: { ...bundle.narration, projectId },
  imagePrompts: { ...bundle.imagePrompts, projectId },
  subtitles: { ...bundle.subtitles, projectId },
});

const cleanPlanningSource = (
  bundle: PlanningBundle | PlanningBundleV2,
  projectId: string,
): PlanningBundle | PlanningBundleV2 => bundle.schemaVersion === 1
  ? cleanBundle(bundle, projectId)
  : {
      ...bundle,
      brief: {...bundle.brief, projectId},
      imagePrompts: {...bundle.imagePrompts, projectId},
    };

export class RevisionService {
  private readonly clock: () => Date;
  private readonly familyTails = new Map<string, Promise<void>>();

  public constructor(private readonly options: RevisionServiceOptions) {
    this.clock = options.clock ?? (() => new Date());
  }

  public async create(projectId: string, expectedHash: string): Promise<RevisionResult> {
    const validated = validateProjectId(projectId);
    const family = validated.replace(/-r\d+$/u, "");
    const previous = this.familyTails.get(family) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.familyTails.set(family, tail);
    await previous;
    try {
      return await this.createUnlocked(validated, expectedHash);
    } finally {
      release();
      if (this.familyTails.get(family) === tail) this.familyTails.delete(family);
    }
  }

  public async createImageRegeneration(
    projectId: string,
    expectedHash: string,
    requestedBeatIds: readonly string[],
  ): Promise<ImageRegenerationRevisionResult> {
    const id = validateProjectId(projectId);
    const planning = await this.options.projectStore.loadPlanningSource(id);
    if (planning?.schemaVersion !== 2) {
      throw new RevisionServiceError("INVALID_REVISION", "Image regeneration requires PlanningBundle V2.");
    }
    const beatIds = [...new Set(requestedBeatIds)];
    if (beatIds.length === 0 || beatIds.some((beatId) => !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(beatId))) {
      throw new RevisionServiceError("INVALID_REVISION", "Image regeneration requires one or more valid Beat IDs.");
    }
    const beatById = new Map(planning.beats.map((beat) => [beat.id, beat]));
    for (const beatId of beatIds) {
      const beat = beatById.get(beatId);
      if (!beat?.assetRequest) {
        throw new RevisionServiceError("INVALID_REVISION", `Beat ${beatId} does not request an image.`);
      }
    }

    const revision = await this.create(id, expectedHash);
    const sourceDirectory = path.join(this.options.root, "video-projects", id);
    const targetDirectory = path.join(this.options.root, "video-projects", revision.projectId);
    try {
      for (const entry of [
        {source: "public/audio", destination: "public/audio", recursive: true},
        {source: "assets.json", destination: "assets.json", recursive: false},
        {source: "asset-build.json", destination: "asset-build.json", recursive: false},
        {source: "quality-report.json", destination: "quality-report.json", recursive: false},
        {source: "render-props.json", destination: "render-props.json", recursive: false},
      ]) {
        await copyIfPresent(
          path.join(sourceDirectory, entry.source),
          path.join(targetDirectory, entry.destination),
          entry.recursive,
        );
      }

      const targetPlanning = await this.options.projectStore.loadPlanningSource(revision.projectId);
      if (targetPlanning?.schemaVersion !== 2) throw new Error("Image revision did not preserve PlanningBundle V2.");
      const targetHash = hashPlanningBundle(targetPlanning);
      try {
        const sourceDirector = JSON.parse(await readFile(path.join(sourceDirectory, "director.json"), "utf8"));
        await this.options.projectStore.saveDirector(
          revision.projectId,
          {...sourceDirector, projectId: revision.projectId, planningHash: targetHash},
          targetHash,
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }

      for (const file of ["assets.json", "asset-build.json", "quality-report.json"]) {
        const filePath = path.join(targetDirectory, file);
        try {
          const value = JSON.parse(await readFile(filePath, "utf8"));
          value.projectId = revision.projectId;
          await writeJson(filePath, value);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }

      const now = this.clock().toISOString();
      const statePath = path.join(targetDirectory, "state.json");
      const state = JSON.parse(await readFile(statePath, "utf8"));
      state.status = "approved";
      state.history = [...(state.history ?? []), {status: "approved", at: now, reason: "image-regeneration"}];
      state.stages = {...(state.stages ?? {}), approved: {completedAt: now, inheritedFrom: id}};
      await Promise.all([
        writeJson(statePath, state),
        writeJson(path.join(targetDirectory, "image-regeneration.json"), {
          schemaVersion: 1,
          projectId: revision.projectId,
          sourceProjectId: id,
          planningHash: targetHash,
          beatIds,
          createdAt: now,
        }),
      ]);
      return {...revision, beatIds};
    } catch (error) {
      await rm(targetDirectory, {recursive: true, force: true});
      throw error;
    }
  }

  private async createUnlocked(projectId: string, expectedHash: string): Promise<RevisionResult> {
    const source = await this.options.projectStore.get(projectId);
    const bundle = (await this.options.projectStore.loadPlanningSource(projectId)) ??
      (await this.options.projectStore.loadPlanning(projectId));
    const currentHash = bundle ? hashPlanningBundle(bundle) : null;
    if (expectedHash !== currentHash) {
      throw new WorkbenchCoreError(
        "HASH_CONFLICT",
        `Planning bundle hash conflict: expected ${expectedHash}, current ${currentHash ?? "none"}.`,
      );
    }
    if (!bundle) throw new RevisionServiceError("INVALID_REVISION", "Project has no planning bundle.");
    const existingProjectIds = (await this.options.projectStore.list()).map(
      (summary) => summary.projectId,
    );
    let manifest;
    try {
      manifest = buildApprovedRevisionManifest({
        projectId,
        status: source.summary.status,
        existingProjectIds,
      });
    } catch (error) {
      throw new RevisionServiceError(
        "INVALID_REVISION",
        error instanceof Error ? error.message : String(error),
      );
    }
    const targetRevision = Number(/-r(\d+)$/u.exec(manifest.targetProjectId)?.[1]);
    const sourceDirectory = path.join(this.options.root, "video-projects", projectId);
    const targetDirectory = path.join(
      this.options.root,
      "video-projects",
      manifest.targetProjectId,
    );
    try {
      await stat(targetDirectory);
      throw new RevisionServiceError(
        "REVISION_EXISTS",
        `Revision project already exists: ${manifest.targetProjectId}.`,
      );
    } catch (error) {
      if (error instanceof RevisionServiceError) throw error;
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    try {
      await mkdir(targetDirectory, { recursive: false });
      for (const copy of manifest.copies) {
        await copyIfPresent(
          path.join(sourceDirectory, copy.source),
          path.join(targetDirectory, copy.destination),
          copy.recursive,
        );
      }
      await copyIfPresent(
        path.join(sourceDirectory, ".asset-cache/narration"),
        path.join(targetDirectory, ".asset-cache/narration"),
        true,
      );
      await Promise.all([
        mkdir(path.join(targetDirectory, "public/audio/narration/raw"), { recursive: true }),
        mkdir(path.join(targetDirectory, "public/audio/narration/final"), { recursive: true }),
        mkdir(path.join(targetDirectory, "public/audio/music"), { recursive: true }),
        mkdir(path.join(targetDirectory, "outputs"), { recursive: true }),
        mkdir(path.join(targetDirectory, "agent"), { recursive: true }),
      ]);
      const now = this.clock().toISOString();
      const targetBundle = cleanPlanningSource(bundle, manifest.targetProjectId);
      await Promise.all([
        writeJson(path.join(targetDirectory, "project.json"), {
          ...source.project,
          id: manifest.targetProjectId,
          title: `${source.project.title} (Revision ${targetRevision})`,
          createdAt: now,
          revisionOf: projectId,
          source: source.project.source,
        }),
        writeJson(path.join(targetDirectory, "state.json"), {
          schemaVersion: 1,
          status: "awaiting_approval",
          history: [
            { status: "created", at: now },
            { status: "ingested", at: now },
            { status: "planned", at: now },
            { status: "awaiting_approval", at: now },
          ],
          stages: {
            created: { completedAt: now },
            ingested: { completedAt: now },
            planned: { completedAt: now },
            awaiting_approval: { completedAt: now },
          },
          revisionOf: projectId,
        }),
        writeJson(path.join(targetDirectory, "assets.json"), {
          schemaVersion: 1,
          projectId: manifest.targetProjectId,
          disclosure: [],
          assets: [],
        }),
        writeJson(path.join(targetDirectory, "agent/session.json"), {
          schemaVersion: 1,
          messages: [],
        }),
      ]);
      await this.options.projectStore.savePlanning(manifest.targetProjectId, targetBundle, null);
      return {
        projectId: manifest.targetProjectId,
        revision: targetRevision,
        revisionOf: projectId,
      };
    } catch (error) {
      await rm(targetDirectory, { recursive: true, force: true });
      throw error;
    }
  }
}
