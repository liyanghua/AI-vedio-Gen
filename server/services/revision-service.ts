import {createHash, randomUUID} from "node:crypto";
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {ZodError} from "zod";
import type { PlanningBundle, PlanningBundleV2 } from "../../shared";
import {
  buildApprovedRevisionManifest,
  hashPlanningBundle,
  validateProjectId,
  WorkbenchCoreError,
} from "../core";
import type { ProjectStore } from "./project-store";
import {createSequenceContinuityPlan} from "../../src/ResearchVideo/continuity";
import type {DirectorSpecV2} from "../../src/ResearchVideo/director-v2";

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

export interface ContinuityQualityRefreshResult {
  projectId: string;
  sourceProjectId: string;
  beatCount: number;
  inputHash: string;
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

const writeJsonAtomic = async (filePath: string, value: unknown) => {
  const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeJson(temporary, value);
    await rename(temporary, filePath);
  } finally {
    await rm(temporary, {force: true});
  }
};

const maxProjectTitleLength = 120;
const revisionTitleSuffixPattern = /(?:\s*\(Revision \d+\))+$/u;

const buildRevisionTitle = (sourceTitle: string, revision: number): string => {
  const suffix = ` (Revision ${revision})`;
  const stripped = sourceTitle.replace(revisionTitleSuffixPattern, "").trim();
  const base = stripped || "Project";
  return `${base.slice(0, maxProjectTitleLength - suffix.length).trimEnd()}${suffix}`;
};

const revisionValidationError = (error: ZodError): RevisionServiceError => {
  const issue = error.issues[0];
  const field = issue?.path.length ? ` at ${issue.path.join(".")}` : "";
  return new RevisionServiceError(
    "INVALID_REVISION",
    `Revision validation failed${field}: ${issue?.message ?? "Invalid revision data."}`,
  );
};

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

const fileHashes = async (directory: string, prefix = ""): Promise<Record<string, string>> => {
  let entries;
  try {
    entries = await readdir(directory, {withFileTypes: true});
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  const hashes: Record<string, string> = {};
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) Object.assign(hashes, await fileHashes(entryPath, relative));
    else hashes[relative] = createHash("sha256").update(await readFile(entryPath)).digest("hex");
  }
  return hashes;
};

const semanticCueHash = (planning: PlanningBundleV2) => hashPlanningBundle(
  planning.beats.flatMap((beat) => beat.narrationCues.map((cue) => ({
    id: cue.id,
    spokenText: cue.spokenText,
    captionText: cue.captionText,
  }))),
);

const renderOnlyQualityCodes = new Set(["INSUFFICIENT_VISUAL_CHANGE", "EXCESSIVE_GLOBAL_MOTION"]);

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

const inheritedContinuityQuality = ({
  sourceQuality,
  projectId,
  renderProps,
  planning,
  generatedAt,
}: {
  sourceQuality: unknown;
  projectId: string;
  renderProps: unknown;
  planning: PlanningBundleV2;
  generatedAt: string;
}) => {
  const source = record(sourceQuality);
  if (source?.schemaVersion !== 1 || !Array.isArray(source.beats) || !Array.isArray(source.issues)) {
    throw new RevisionServiceError("INVALID_REVISION", "Continuity source quality-report.json is missing or invalid.");
  }
  const measuredById = new Map<string, Record<string, unknown>>();
  for (const value of source.beats) {
    const beat = record(value);
    if (!beat || typeof beat.id !== "string" || typeof beat.finalSeconds !== "number" || !Number.isFinite(beat.finalSeconds) || measuredById.has(beat.id)) {
      throw new RevisionServiceError("INVALID_REVISION", "Continuity source quality report has invalid or duplicate Beat measurements.");
    }
    measuredById.set(beat.id, beat);
  }
  const expectedIds = new Set(planning.beats.map((beat) => beat.id));
  const missing = planning.beats.filter((beat) => !measuredById.has(beat.id)).map((beat) => beat.id);
  const extra = [...measuredById.keys()].filter((beatId) => !expectedIds.has(beatId));
  if (missing.length > 0 || extra.length > 0) {
    throw new RevisionServiceError(
      "INVALID_REVISION",
      `Continuity quality measurements do not match target Beats (missing: ${missing.join(", ") || "none"}; extra: ${extra.join(", ") || "none"}).`,
    );
  }
  const issues = source.issues.flatMap((value) => {
    const issue = record(value);
    return issue && typeof issue.code === "string" && !renderOnlyQualityCodes.has(issue.code) ? [issue] : [];
  });
  const dimensions = record(source.dimensions) ?? {};
  const visualRhythm = record(dimensions.visualRhythm) ?? {};
  const {qaFrameMeasurements: _qaFrameMeasurements, ...nonRenderVisualRhythm} = visualRhythm;
  void _qaFrameMeasurements;
  const visualIssues = issues.filter((issue) => issue.code === "ADJACENT_MESSAGE_REPEAT");
  const visualStatus = visualIssues.some((issue) => issue.severity === "blocker")
    ? "blocked"
    : visualIssues.length > 0
      ? "warning"
      : "passed";
  const status = issues.some((issue) => issue.severity === "blocker")
    ? "blocked"
    : issues.length > 0
      ? "warning"
      : "passed";
  return {
    ...source,
    projectId,
    inputHash: hashPlanningBundle(renderProps),
    generatedAt,
    status,
    dimensions: {
      ...dimensions,
      visualRhythm: {...nonRenderVisualRhythm, status: visualStatus},
      technicalMedia: {status: "pending"},
    },
    beats: planning.beats.map((beat) => measuredById.get(beat.id)),
    issues,
  };
};

const visualStyleKeys = ["textTone", "backdrop", "scrimOpacity", "emphasis", "textScale", "maxWidth", "position", "align"] as const;

const reusableVisualStyle = (value: unknown): Record<string, Record<string, unknown>> | undefined => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const result: Record<string, Record<string, unknown>> = {};
  for (const [anchorId, rawStyle] of Object.entries(value as Record<string, unknown>)) {
    if (!rawStyle || typeof rawStyle !== "object" || Array.isArray(rawStyle)) continue;
    const style = rawStyle as Record<string, unknown>;
    const picked = Object.fromEntries(visualStyleKeys.filter((key) => style[key] !== undefined).map((key) => [key, style[key]]));
    if (Object.keys(picked).length > 0) result[anchorId] = picked;
  }
  return Object.keys(result).length > 0 ? result : undefined;
};

const reusableSubtitleSegments = (value: unknown) => Array.isArray(value)
  ? value.flatMap((segment) => {
      if (!segment || typeof segment !== "object" || Array.isArray(segment)) return [];
      const candidate = segment as Record<string, unknown>;
      return typeof candidate.text === "string" && typeof candidate.startSeconds === "number" && typeof candidate.endSeconds === "number"
        ? [{text: candidate.text, startSeconds: candidate.startSeconds, endSeconds: candidate.endSeconds}]
        : [];
    })
  : undefined;

const mergeReusableRenderProps = (
  targetProps: Record<string, unknown>,
  sourceProps: Record<string, unknown>,
): Record<string, unknown> => {
  const sourceScenes = new Map(
    (Array.isArray(sourceProps.scenes) ? sourceProps.scenes : [])
      .filter((scene): scene is Record<string, unknown> => Boolean(scene) && typeof scene === "object" && !Array.isArray(scene) && typeof (scene as Record<string, unknown>).id === "string")
      .map((scene) => [scene.id as string, scene]),
  );
  const scenes = (Array.isArray(targetProps.scenes) ? targetProps.scenes : []).map((scene) => {
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) return scene;
    const targetScene = scene as Record<string, unknown>;
    const sourceScene = typeof targetScene.id === "string" ? sourceScenes.get(targetScene.id) : undefined;
    if (!sourceScene) return targetScene;
    const visualStyle = reusableVisualStyle(sourceScene.visualStyle);
    const subtitleSegments = reusableSubtitleSegments(sourceScene.subtitleSegments);
    return {
      ...targetScene,
      ...(typeof sourceScene.narrationAsset === "string" ? {narrationAsset: sourceScene.narrationAsset} : {}),
      ...(typeof sourceScene.imageAsset === "string" ? {imageAsset: sourceScene.imageAsset} : {}),
      ...(visualStyle ? {visualStyle} : {}),
      ...(subtitleSegments ? {subtitleSegments} : {}),
      ...(typeof sourceScene.plannedDurationSeconds === "number" ? {plannedDurationSeconds: sourceScene.plannedDurationSeconds} : {}),
    };
  });
  return {
    ...targetProps,
    scenes,
    ...(typeof sourceProps.musicAsset === "string" ? {musicAsset: sourceProps.musicAsset} : {}),
    ...(typeof sourceProps.narrationVolume === "number" ? {narrationVolume: sourceProps.narrationVolume} : {}),
    ...(typeof sourceProps.musicVolume === "number" ? {musicVolume: sourceProps.musicVolume} : {}),
  };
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
    } catch (error) {
      if (error instanceof ZodError) throw revisionValidationError(error);
      throw error;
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

  public async createContinuityRevision(
    sourceProjectId: string,
    expectedPlanningHash: string,
  ): Promise<RevisionResult> {
    const sourceId = validateProjectId(sourceProjectId);
    const sourcePlanning = await this.options.projectStore.loadPlanningSource(sourceId);
    if (sourcePlanning?.schemaVersion !== 2) {
      throw new RevisionServiceError("INVALID_REVISION", "Continuity revision requires PlanningBundle V2.");
    }
    const sourceDirectory = path.join(this.options.root, "video-projects", sourceId);
    const sourceCueHash = semanticCueHash(sourcePlanning);
    const [sourceAudioHashes, sourceImageHashes] = await Promise.all([
      fileHashes(path.join(sourceDirectory, "public/audio")),
      fileHashes(path.join(sourceDirectory, "public/images")),
    ]);
    const revision = await this.create(sourceId, expectedPlanningHash);
    const targetDirectory = path.join(this.options.root, "video-projects", revision.projectId);

    try {
      for (const entry of [
        {source: "public/audio", destination: "public/audio", recursive: true},
        {source: "public/images", destination: "public/images", recursive: true},
        {source: "public/fonts", destination: "public/fonts", recursive: true},
        {source: "assets.json", destination: "assets.json", recursive: false},
        {source: "asset-build.json", destination: "asset-build.json", recursive: false},
        {source: ".asset-cache/narration", destination: ".asset-cache/narration", recursive: true},
      ]) {
        await copyIfPresent(
          path.join(sourceDirectory, entry.source),
          path.join(targetDirectory, entry.destination),
          entry.recursive,
        );
      }

      const targetPlanning = await this.options.projectStore.loadPlanningSource(revision.projectId);
      if (targetPlanning?.schemaVersion !== 2) {
        throw new RevisionServiceError("INVALID_REVISION", "Continuity revision did not preserve PlanningBundle V2.");
      }
      const targetPlanningHash = hashPlanningBundle(targetPlanning);
      const sourceDirector = JSON.parse(await readFile(path.join(sourceDirectory, "director.json"), "utf8")) as DirectorSpecV2;
      if (sourceDirector.schemaVersion !== 2) {
        throw new RevisionServiceError("INVALID_REVISION", "Continuity revision requires DirectorSpec V2.");
      }

      const [sourceProps, targetProps] = await Promise.all([
        readFile(path.join(sourceDirectory, "render-props.json"), "utf8").then(JSON.parse) as Promise<Record<string, unknown>>,
        readFile(path.join(targetDirectory, "render-props.json"), "utf8").then(JSON.parse) as Promise<Record<string, unknown>>,
      ]);
      await writeJson(path.join(targetDirectory, "render-props.json"), mergeReusableRenderProps(targetProps, sourceProps));

      const assetsPath = path.join(targetDirectory, "assets.json");
      const assets = JSON.parse(await readFile(assetsPath, "utf8")) as Record<string, unknown>;
      assets.projectId = revision.projectId;
      await writeJson(assetsPath, assets);
      const assetBuildPath = path.join(targetDirectory, "asset-build.json");
      try {
        const assetBuild = JSON.parse(await readFile(assetBuildPath, "utf8")) as Record<string, unknown>;
        assetBuild.projectId = revision.projectId;
        if (typeof assetBuild.inputHash === "string") assetBuild.inputHash = targetPlanningHash;
        await writeJson(assetBuildPath, assetBuild);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }

      const targetDirector = {
        ...sourceDirector,
        projectId: revision.projectId,
        planningHash: targetPlanningHash,
      } satisfies DirectorSpecV2;
      await this.options.projectStore.saveDirector(revision.projectId, targetDirector, targetPlanningHash);
      const savedDirector = await this.options.projectStore.loadDirector(revision.projectId);
      if (savedDirector?.schemaVersion !== 2) {
        throw new RevisionServiceError("INVALID_REVISION", "Continuity revision did not save DirectorSpec V2.");
      }
      const hashes = {
        planningHash: targetPlanningHash,
        directorHash: hashPlanningBundle(savedDirector),
        assetsHash: hashPlanningBundle(assets),
      };
      const continuityPlan = createSequenceContinuityPlan(targetPlanning, savedDirector, hashes);
      await this.options.projectStore.saveContinuityPlan(revision.projectId, continuityPlan, hashes);

      const targetCueHash = semanticCueHash(targetPlanning);
      const [targetAudioHashes, targetImageHashes] = await Promise.all([
        fileHashes(path.join(targetDirectory, "public/audio")),
        fileHashes(path.join(targetDirectory, "public/images")),
      ]);
      if (sourceCueHash !== targetCueHash || JSON.stringify(sourceAudioHashes) !== JSON.stringify(targetAudioHashes)) {
        throw new RevisionServiceError("INVALID_REVISION", "Continuity revision changed semantic cues or audio content.");
      }
      if (JSON.stringify(sourceImageHashes) !== JSON.stringify(targetImageHashes)) {
        throw new RevisionServiceError("INVALID_REVISION", "Continuity revision changed copied image content.");
      }
      const now = this.clock().toISOString();
      const statePath = path.join(targetDirectory, "state.json");
      const state = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown> & {
        history?: Array<Record<string, unknown>>;
        stages?: Record<string, unknown>;
      };
      const nextState = {
        ...state,
        status: "assets_ready",
        history: [
          ...(state.history ?? []),
          {status: "approved", at: now, reason: "continuity-revision-inherited", inheritedFrom: sourceId},
          {status: "assets_ready", at: now, reason: "continuity-revision-inherited", inheritedFrom: sourceId},
        ],
        stages: {
          ...(state.stages ?? {}),
          approved: {completedAt: now, inheritedFrom: sourceId},
          assets_ready: {completedAt: now, inheritedFrom: sourceId},
        },
      };
      await Promise.all([
        writeJson(statePath, nextState),
        writeJson(path.join(targetDirectory, "continuity-revision.json"), {
          schemaVersion: 1,
          sourceProjectId: sourceId,
          targetProjectId: revision.projectId,
          source: {semanticCueHash: sourceCueHash, audioHashes: sourceAudioHashes, imageHashes: sourceImageHashes},
          target: {semanticCueHash: targetCueHash, audioHashes: targetAudioHashes, imageHashes: targetImageHashes},
          hashes: {planning: hashes.planningHash, director: hashes.directorHash, assets: hashes.assetsHash, continuity: hashPlanningBundle(continuityPlan)},
          createdAt: now,
        }),
      ]);
      await this.refreshContinuityQuality(revision.projectId);
      return revision;
    } catch (error) {
      await rm(targetDirectory, {recursive: true, force: true});
      throw error;
    }
  }

  public async refreshContinuityQuality(projectId: string): Promise<ContinuityQualityRefreshResult> {
    const id = validateProjectId(projectId);
    const directory = path.join(this.options.root, "video-projects", id);
    let audit: Record<string, unknown>;
    try {
      const parsed = record(JSON.parse(await readFile(path.join(directory, "continuity-revision.json"), "utf8")));
      if (!parsed) throw new Error("invalid audit");
      audit = parsed;
    } catch (error) {
      if (error instanceof RevisionServiceError) throw error;
      throw new RevisionServiceError("INVALID_REVISION", `Project ${id} has no valid continuity-revision.json audit.`);
    }
    const sourceProjectId = typeof audit.sourceProjectId === "string" ? validateProjectId(audit.sourceProjectId) : null;
    if (!sourceProjectId || audit.targetProjectId !== id) {
      throw new RevisionServiceError("INVALID_REVISION", "Continuity revision audit does not match the requested target project.");
    }
    const sourceDirectory = path.join(this.options.root, "video-projects", sourceProjectId);
    const [planning, director, continuityPlan, assets, renderProps, sourceQuality, audioHashes, imageHashes] = await Promise.all([
      this.options.projectStore.loadPlanningSource(id),
      this.options.projectStore.loadDirector(id),
      this.options.projectStore.loadContinuityPlan(id),
      readFile(path.join(directory, "assets.json"), "utf8").then(JSON.parse),
      readFile(path.join(directory, "render-props.json"), "utf8").then(JSON.parse),
      readFile(path.join(sourceDirectory, "quality-report.json"), "utf8").then(JSON.parse),
      fileHashes(path.join(directory, "public/audio")),
      fileHashes(path.join(directory, "public/images")),
    ]);
    if (planning?.schemaVersion !== 2 || !director || !continuityPlan) {
      throw new RevisionServiceError("INVALID_REVISION", "Continuity quality refresh requires PlanningBundle V2, DirectorSpec and continuity plan.");
    }
    const hashes = record(audit.hashes);
    const source = record(audit.source);
    const target = record(audit.target);
    const expectedAudio = record(target?.audioHashes);
    const expectedImages = record(target?.imageHashes);
    const sourceAudio = record(source?.audioHashes);
    const sourceImages = record(source?.imageHashes);
    const currentCueHash = semanticCueHash(planning);
    const actualHashes = {
      planning: hashPlanningBundle(planning),
      director: hashPlanningBundle(director),
      assets: hashPlanningBundle(assets),
      continuity: hashPlanningBundle(continuityPlan),
    };
    if (
      source?.semanticCueHash !== currentCueHash ||
      target?.semanticCueHash !== currentCueHash ||
      JSON.stringify(sourceAudio) !== JSON.stringify(expectedAudio) ||
      JSON.stringify(sourceImages) !== JSON.stringify(expectedImages) ||
      JSON.stringify(audioHashes) !== JSON.stringify(expectedAudio) ||
      JSON.stringify(imageHashes) !== JSON.stringify(expectedImages) ||
      Object.entries(actualHashes).some(([key, value]) => hashes?.[key] !== value)
    ) {
      throw new RevisionServiceError("INVALID_REVISION", "Continuity quality refresh rejected stale semantic, media or content hashes.");
    }
    const quality = inheritedContinuityQuality({
      sourceQuality,
      projectId: id,
      renderProps,
      planning,
      generatedAt: this.clock().toISOString(),
    });
    await writeJsonAtomic(path.join(directory, "quality-report.json"), quality);
    return {
      projectId: id,
      sourceProjectId,
      beatCount: planning.beats.length,
      inputHash: quality.inputHash,
    };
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
          title: buildRevisionTitle(source.project.title, targetRevision),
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
