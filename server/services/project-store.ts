import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
  compileDirectedTimeline,
  createDefaultDirectorSpec,
  validateDirectorSpec,
  type DirectorSpec,
} from "../../src/ResearchVideo/director";
import {
  directorSpecAnyVersionSchema,
  validateDirectorSpecV2,
  type DirectorSpecV2,
} from "../../src/ResearchVideo/director-v2";
import {compileMotionProgramV2} from "../../src/ResearchVideo/recipes/compiler";
import {recipeRecommendationsArtifactSchema, type RecipeRecommendationsArtifact} from "../../src/ResearchVideo/recipes/contracts";
import {
  sequenceContinuityPlanSchema,
  validateSequenceContinuityPlan,
  type SequenceContinuityHashes,
  type SequenceContinuityPlan,
} from "../../src/ResearchVideo/continuity";
import {getRegistryVersion} from "../../src/ResearchVideo/recipes/registry";
import {
  normalizePlanningBundle,
  planningBundleSchema,
  planningBundleV2Schema,
  projectStatusSchema,
  projectSummarySchema,
  type PlanningBundle,
  type PlanningBundleV2,
  type ProjectStatus,
  type ProjectSummary,
} from "../../shared";
import {
  assertArtifactPath,
  assertMediaPath,
  getAvailableActions,
  hashPlanningBundle,
  validateProjectId,
  WorkbenchCoreError,
} from "../core";

interface ProjectStoreOptions {
  root: string;
  beforeContinuityCommit?: (name: string) => void | Promise<void>;
  afterDirectorInvalidation?: (name: string) => void | Promise<void>;
  beforeDirectorCommit?: (name: string) => void | Promise<void>;
  afterPlanningInvalidation?: (name: string) => void | Promise<void>;
}

type AnyDirectorSpec = DirectorSpec | DirectorSpecV2;

interface ProjectRecord {
  schemaVersion: number;
  id: string;
  title: string;
  createdAt: string;
  source?: unknown;
  [key: string]: unknown;
}

interface StateRecord {
  schemaVersion: number;
  status: ProjectStatus;
  history?: Array<{ status: string; at: string }>;
  [key: string]: unknown;
}

export interface ProjectDetail {
  summary: ProjectSummary;
  project: ProjectRecord;
  state: StateRecord;
  planningBundle: PlanningBundle | null;
  planningSource: PlanningBundle | PlanningBundleV2 | null;
}

export class ProjectStoreError extends Error {
  public constructor(
    public readonly code: "NOT_FOUND" | "REVISION_REQUIRED" | "INVALID_PROJECT",
    message: string,
  ) {
    super(message);
    this.name = "ProjectStoreError";
  }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const zPlanningSource = (value: unknown): PlanningBundle | PlanningBundleV2 => {
  const version = value && typeof value === "object" && "schemaVersion" in value
    ? (value as {schemaVersion?: unknown}).schemaVersion
    : undefined;
  return version === 2 ? planningBundleV2Schema.parse(value) : planningBundleSchema.parse(value);
};

const readJson = async (filePath: string): Promise<unknown> =>
  JSON.parse(await readFile(filePath, "utf8"));

const csvCell = (value: string): string =>
  /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

const planningFiles = (bundle: PlanningBundle, source: PlanningBundle | PlanningBundleV2 = bundle): Record<string, string> => {
  const renderProps = {
    metadata: {
      title: bundle.brief.title.slice(0, 80),
      language: "zh-CN",
      author: "Research Workbench",
    },
    claims: bundle.claims,
    scenes: bundle.storyboard.scenes,
    timeline: bundle.timeline,
  };
  const narration = bundle.storyboard.scenes
    .map((scene) => `## ${scene.id} ${scene.title}\n${scene.narration}`)
    .join("\n\n");
  const shotList = [
    "scene_id,kind,title,narration,source_claim_ids",
    ...bundle.storyboard.scenes.map((scene) =>
      [
        scene.id,
        scene.kind,
        scene.title,
        scene.narration,
        scene.sourceClaimIds.join("|"),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
  return {
    "planning-bundle.json": json(source),
    "brief.json": json(bundle.brief),
    "claims.json": json(bundle.claims),
    "storyboard.json": json(bundle.storyboard),
    "narration.txt": `${narration}\n`,
    "image-prompts.json": json(bundle.imagePrompts),
    "subtitles.json": json({
      schemaVersion: 1,
      projectId: bundle.subtitles.projectId,
      scenes: bundle.subtitles.scenes.map((scene) => ({
        sceneId: scene.sceneId,
        subtitleSegments: scene.segments,
      })),
    }),
    "timeline.json": json({ schemaVersion: 1, ...bundle.timeline }),
    "render-props.json": json(renderProps),
    "shot-list.csv": `${shotList}\n`,
  };
};

const revisionInfo = (
  projectId: string,
): Pick<ProjectSummary, "revision" | "baseProjectId"> => {
  const match = /^(.*)-r([2-9]|[1-9]\d+)$/u.exec(projectId);
  if (!match) return { revision: null, baseProjectId: null };
  return { revision: Number(match[2]), baseProjectId: validateProjectId(match[1]) };
};

const immutablePlanningStatuses = new Set<ProjectStatus>([
  "approved",
  "assets_ready",
  "preview_ready",
  "technical_qc_passed",
  "awaiting_preview_approval",
  "qc_passed",
  "final_ready",
]);

export class ProjectStore {
  private readonly projectsDirectory: string;
  private readonly lockTails = new Map<string, Promise<void>>();

  public constructor(private readonly options: ProjectStoreOptions) {
    this.projectsDirectory = path.join(options.root, "video-projects");
  }

  private directory(projectId: string): string {
    return path.join(this.projectsDirectory, validateProjectId(projectId));
  }

  private async assertProject(projectId: string): Promise<string> {
    const directory = this.directory(projectId);
    try {
      if (!(await stat(directory)).isDirectory()) throw new Error("not a directory");
      return directory;
    } catch {
      throw new ProjectStoreError("NOT_FOUND", `Project not found: ${projectId}.`);
    }
  }

  private async readRecords(projectId: string): Promise<{
    directory: string;
    project: ProjectRecord;
    state: StateRecord;
  }> {
    const directory = await this.assertProject(projectId);
    try {
      const [projectValue, stateValue] = await Promise.all([
        readJson(path.join(directory, "project.json")),
        readJson(path.join(directory, "state.json")),
      ]);
      const project = projectValue as ProjectRecord;
      const state = stateValue as StateRecord;
      if (project.id !== projectId || typeof project.title !== "string") {
        throw new Error("project.json does not match its directory");
      }
      state.status = projectStatusSchema.parse(state.status);
      return { directory, project, state };
    } catch (error) {
      if (error instanceof ProjectStoreError) throw error;
      throw new ProjectStoreError(
        "INVALID_PROJECT",
        `Invalid project ${projectId}: ${error instanceof Error ? error.message : String(error)}.`,
      );
    }
  }

  private async summary(
    projectId: string,
    project: ProjectRecord,
    state: StateRecord,
  ): Promise<ProjectSummary> {
    // Legacy packages may not contain planning-bundle.json; use the
    // normalized V1 bundle synthesized by loadPlanning() for a stable hash.
    const bundle = (await this.loadPlanningSource(projectId)) ?? (await this.loadPlanning(projectId));
    const updatedAt =
      state.history?.at(-1)?.at ?? project.createdAt ?? new Date(0).toISOString();
    return projectSummarySchema.parse({
      schemaVersion: 1,
      projectId,
      title: project.title,
      status: state.status,
      bundleHash: bundle ? hashPlanningBundle(bundle) : null,
      ...revisionInfo(projectId),
      updatedAt,
      availableActions: getAvailableActions(state.status),
    });
  }

  public async list(): Promise<ProjectSummary[]> {
    let entries;
    try {
      entries = await readdir(this.projectsDirectory, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const summaries = await Promise.all(
      entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map(async (entry) => {
          try {
            const { project, state } = await this.readRecords(entry.name);
            return await this.summary(entry.name, project, state);
          } catch {
            return null;
          }
        }),
    );
    return summaries
      .filter((summary): summary is ProjectSummary => summary !== null)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  public async get(projectId: string): Promise<ProjectDetail> {
    const { project, state } = await this.readRecords(projectId);
    const planningBundle = await this.loadPlanning(projectId);
    const planningSource = await this.loadPlanningSource(projectId);
    return {
      summary: await this.summary(projectId, project, state),
      project,
      state,
      planningBundle,
      planningSource,
    };
  }

  public async loadPlanning(projectId: string): Promise<PlanningBundle | null> {
    const directory = await this.assertProject(projectId);
    try {
      const source = await readJson(path.join(directory, "planning-bundle.json"));
      const parsed = zPlanningSource(source);
      return normalizePlanningBundle(parsed);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    try {
      const [brief, claims, storyboard, imagePrompts, renderProps] = (await Promise.all([
        readJson(path.join(directory, "brief.json")),
        readJson(path.join(directory, "claims.json")),
        readJson(path.join(directory, "storyboard.json")),
        readJson(path.join(directory, "image-prompts.json")),
        readJson(path.join(directory, "render-props.json")),
      ])) as [
        PlanningBundle["brief"],
        PlanningBundle["claims"],
        {
          projectId?: unknown;
          scenes?: Array<Record<string, unknown>>;
        },
        PlanningBundle["imagePrompts"],
        {
          scenes?: PlanningBundle["storyboard"]["scenes"];
          timeline?: PlanningBundle["timeline"];
        } | null,
      ];
      if (
        !Array.isArray(storyboard?.scenes) ||
        !Array.isArray(renderProps?.scenes) ||
        !renderProps.timeline ||
        storyboard.scenes.length !== renderProps.scenes.length ||
        (storyboard.projectId !== undefined && storyboard.projectId !== projectId)
      ) {
        return null;
      }
      const summariesMatch = storyboard.scenes.every((summary, index) => {
        const scene = renderProps.scenes![index];
        if (!scene || summary.id !== scene.id) return false;
        for (const field of ["kind", "title"] as const) {
          if (summary[field] !== undefined && summary[field] !== scene[field]) return false;
        }
        return (
          summary.sourceClaimIds === undefined ||
          JSON.stringify(summary.sourceClaimIds) === JSON.stringify(scene.sourceClaimIds)
        );
      });
      if (!summariesMatch) return null;
      const scenes = renderProps.scenes;
      const candidate = {
        schemaVersion: 1,
        brief,
        claims,
        storyboard: { schemaVersion: 1, projectId, scenes },
        narration: {
          schemaVersion: 1,
          projectId,
          scenes: scenes.map((scene) => ({
            sceneId: scene.id,
            text: scene.narration,
          })),
        },
        imagePrompts,
        subtitles: {
          schemaVersion: 1,
          projectId,
          scenes: scenes.map((scene) => ({
            sceneId: scene.id,
            segments: scene.subtitleSegments,
          })),
        },
        timeline: renderProps.timeline,
      };
      const parsed = planningBundleSchema.safeParse(candidate);
      return parsed.success ? parsed.data : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  public async loadPlanningSource(projectId: string): Promise<PlanningBundle | PlanningBundleV2 | null> {
    const directory = await this.assertProject(projectId);
    try { return zPlanningSource(await readJson(path.join(directory, "planning-bundle.json"))); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  }

  public async loadDirector(projectId: string): Promise<AnyDirectorSpec | null> {
    const directory = await this.assertProject(projectId);
    try {
      return directorSpecAnyVersionSchema.parse(await readJson(path.join(directory, "director.json")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  public async loadRecipeRecommendations(projectId: string): Promise<RecipeRecommendationsArtifact | null> {
    const directory = await this.assertProject(projectId);
    try {
      return recipeRecommendationsArtifactSchema.parse(await readJson(path.join(directory, "recipe-recommendations.json")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  public async loadContinuityPlan(projectId: string): Promise<SequenceContinuityPlan | null> {
    const directory = await this.assertProject(projectId);
    try {
      const plan = sequenceContinuityPlanSchema.parse(await readJson(path.join(directory, "continuity-plan.json")));
      const [planning, director, assets] = await Promise.all([
        this.loadPlanningSource(projectId),
        this.loadDirector(projectId),
        readJson(path.join(directory, "assets.json")),
      ]);
      if (planning?.schemaVersion !== 2 || director?.schemaVersion !== 2) return null;
      const expected = {
        planningHash: hashPlanningBundle(planning),
        directorHash: hashPlanningBundle(director),
        assetsHash: hashPlanningBundle(assets),
      };
      return validateSequenceContinuityPlan(planning, director, plan, expected).issues.some((issue) => issue.severity === "blocker") ? null : plan;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  public async saveContinuityPlan(projectId: string, input: unknown, expectedHashes: SequenceContinuityHashes): Promise<SequenceContinuityPlan> {
    return this.withLock(validateProjectId(projectId), async () => {
      const directory = await this.assertProject(projectId);
      const [planning, director, assets] = await Promise.all([
        this.loadPlanningSource(projectId),
        this.loadDirector(projectId),
        readJson(path.join(directory, "assets.json")),
      ]);
      if (planning?.schemaVersion !== 2 || director?.schemaVersion !== 2) throw new ProjectStoreError("INVALID_PROJECT", "Continuity plans require PlanningBundle and DirectorSpec V2.");
      const currentHashes = {
        planningHash: hashPlanningBundle(planning),
        directorHash: hashPlanningBundle(director),
        assetsHash: hashPlanningBundle(assets),
      };
      if (currentHashes.planningHash !== expectedHashes.planningHash || currentHashes.directorHash !== expectedHashes.directorHash || currentHashes.assetsHash !== expectedHashes.assetsHash) throw new WorkbenchCoreError("HASH_CONFLICT", "Continuity input hashes do not match current planning, director, and assets.");
      const plan = sequenceContinuityPlanSchema.parse(input);
      const validation = validateSequenceContinuityPlan(planning, director, plan, currentHashes);
      const blockers = validation.issues.filter((issue) => issue.severity === "blocker");
      if (blockers.length > 0) throw new ProjectStoreError("INVALID_PROJECT", `Invalid continuity plan: ${blockers.map((issue) => issue.code).join(", ")}.`);
      const continuityHash = hashPlanningBundle(plan);
      const normalized = normalizePlanningBundle(planning);
      const motionProgram = compileMotionProgramV2({
        planning,
        director,
        planningHash: currentHashes.planningHash,
        directorHash: currentHashes.directorHash,
        assetsHash: currentHashes.assetsHash,
        measuredTimelineHash: hashPlanningBundle(normalized.timeline),
        fps: 30,
        continuityPlan: plan,
        continuityHash,
      });
      const renderProps = await readJson(path.join(directory, "render-props.json")) as Record<string, unknown>;
      const baseProps = {...renderProps};
      delete baseProps.directedTimeline;
      const {state} = await this.readRecords(projectId);
      const invalidatesPreview = ["preview_ready", "technical_qc_passed", "awaiting_preview_approval", "qc_passed", "final_ready"].includes(state.status);
      const now = new Date().toISOString();
      const nextState = invalidatesPreview ? {
        ...state,
        status: "assets_ready" as const,
        history: [...(state.history ?? []), {status: "assets_ready", at: now, reason: "continuity-updated"}],
        stages: {...(state.stages as Record<string, unknown> ?? {}), assets_ready: {completedAt: now, reason: "continuity-updated"}},
      } : null;
      const files: Record<string, string> = {
        "continuity-plan.json": json(plan),
        "motion-program.json": json(motionProgram),
        "render-props.json": json({...baseProps, director, continuityPlan: plan, continuityHash, motionProgram}),
        ...(nextState ? {"state.json": json(nextState)} : {}),
      };
      const transactionDirectory = path.join(directory, `.continuity-txn-${randomUUID()}`);
      const stagedDirectory = path.join(transactionDirectory, "staged");
      const backupDirectory = path.join(transactionDirectory, "backup");
      await Promise.all([mkdir(stagedDirectory, {recursive: true}), mkdir(backupDirectory, {recursive: true})]);
      await Promise.all(Object.entries(files).map(([name, contents]) => writeFile(path.join(stagedDirectory, name), contents)));
      const replaced: Array<{name: string; hadOriginal: boolean}> = [];
      const invalidated: string[] = [];
      const invalidationPaths = invalidatesPreview ? [
        "outputs/preview.mp4",
        "outputs/final-1080p.mp4",
        "outputs/contact-sheet.jpg",
        "outputs/qc.md",
        "outputs/render-ledger.json",
        "quality-report.json",
        "preview-review.json",
      ] : [];
      try {
        for (const name of invalidationPaths) {
          await this.options.beforeContinuityCommit?.(name);
          const backup = path.join(backupDirectory, name);
          await mkdir(path.dirname(backup), {recursive: true});
          try {
            await rename(path.join(directory, name), backup);
            invalidated.push(name);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
        for (const name of Object.keys(files)) {
          await this.options.beforeContinuityCommit?.(name);
          const target = path.join(directory, name);
          let hadOriginal = true;
          try { await rename(target, path.join(backupDirectory, name)); }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; hadOriginal = false; }
          replaced.push({name, hadOriginal});
          await rename(path.join(stagedDirectory, name), target);
        }
      } catch (error) {
        for (const {name, hadOriginal} of replaced.reverse()) {
          await rm(path.join(directory, name), {force: true});
          if (hadOriginal) await rename(path.join(backupDirectory, name), path.join(directory, name));
        }
        for (const name of invalidated.reverse()) {
          await rm(path.join(directory, name), {force: true});
          await rename(path.join(backupDirectory, name), path.join(directory, name));
        }
        throw error;
      } finally {
        await rm(transactionDirectory, {recursive: true, force: true});
      }
      return plan;
    });
  }

  public async saveRecipeRecommendations(projectId: string, input: unknown, expectedPlanningHash: string): Promise<RecipeRecommendationsArtifact> {
    return this.withLock(validateProjectId(projectId), async () => {
      const id = validateProjectId(projectId);
      const directory = await this.assertProject(id);
      const source = await this.loadPlanningSource(id);
      if (source?.schemaVersion !== 2) throw new ProjectStoreError("INVALID_PROJECT", "Recipe recommendations require PlanningBundle V2.");
      const planningHash = hashPlanningBundle(source);
      if (planningHash !== expectedPlanningHash) throw new WorkbenchCoreError("HASH_CONFLICT", `Recipe recommendation planning hash conflict: expected ${expectedPlanningHash}, current ${planningHash}.`);
      const artifact = recipeRecommendationsArtifactSchema.parse(input);
      if (artifact.projectId !== id || artifact.planningHash !== planningHash || artifact.registryVersion !== getRegistryVersion()) throw new ProjectStoreError("INVALID_PROJECT", "Recipe recommendations are not bound to the current project, planning Hash, and registry.");
      const target = path.join(directory, "recipe-recommendations.json");
      const temporary = `${target}.tmp-${randomUUID()}`;
      await writeFile(temporary, json(artifact));
      await rename(temporary, target);
      return artifact;
    });
  }

  public async ensureDirector(projectId: string): Promise<AnyDirectorSpec> {
    const existing = await this.loadDirector(projectId);
    if (existing) return existing;
    const source = await this.loadPlanningSource(projectId);
    if (source?.schemaVersion !== 2) {
      throw new ProjectStoreError(
        "INVALID_PROJECT",
        `Project ${projectId} requires a PlanningBundle V2 before a DirectorSpec can be generated.`,
      );
    }
    const planningHash = hashPlanningBundle(source);
    const director = createDefaultDirectorSpec(source, planningHash);
    await this.saveDirector(projectId, director, planningHash);
    return director;
  }

  public async saveDirector(
    projectId: string,
    input: unknown,
    expectedPlanningHash: string,
  ): Promise<AnyDirectorSpec> {
    return this.withLock(validateProjectId(projectId), async () => {
      const directory = await this.assertProject(projectId);
      const source = await this.loadPlanningSource(projectId);
      if (source?.schemaVersion !== 2) {
        throw new ProjectStoreError(
          "INVALID_PROJECT",
          `Project ${projectId} requires a PlanningBundle V2 before a DirectorSpec can be saved.`,
        );
      }
      const planningHash = hashPlanningBundle(source);
      if (expectedPlanningHash !== planningHash) {
        throw new WorkbenchCoreError(
          "HASH_CONFLICT",
          `Director planning hash conflict: expected ${expectedPlanningHash}, current ${planningHash}.`,
        );
      }
      const director = directorSpecAnyVersionSchema.parse(input);
      const issues = director.schemaVersion === 1
        ? validateDirectorSpec(source, director, planningHash)
        : validateDirectorSpecV2(source, director, planningHash);
      if (issues.length > 0) {
        throw new ProjectStoreError(
          "INVALID_PROJECT",
          `Invalid DirectorSpec: ${issues.map((issue) => `${issue.code}: ${issue.message}`).join("; ")}`,
        );
      }
      const renderProps = await readJson(path.join(directory, "render-props.json")) as Record<string, unknown>;
      let files: Record<string, string>;
      let preserveContinuityPlan = false;
      if (director.schemaVersion === 1) {
        const directedTimeline = compileDirectedTimeline({planning: source, director, fps: 30});
        const baseProps = {...renderProps};
        delete baseProps.motionProgram;
        delete baseProps.continuityPlan;
        delete baseProps.continuityHash;
        files = {
          "director.json": json(director),
          "directed-timeline.json": json(directedTimeline),
          "render-props.json": json({...baseProps, director, directedTimeline}),
        };
      } else {
        const normalized = normalizePlanningBundle(source);
        const directorHash = hashPlanningBundle(director);
        let continuityPlan: SequenceContinuityPlan | null = null;
        let continuityHash: string | undefined;
        let continuityAssetsHash: string | undefined;
        try {
          const candidate = sequenceContinuityPlanSchema.parse(await readJson(path.join(directory, "continuity-plan.json")));
          const assets = await readJson(path.join(directory, "assets.json"));
          const expected = {planningHash, directorHash, assetsHash: hashPlanningBundle(assets)};
          if (!validateSequenceContinuityPlan(source, director, candidate, expected).issues.some((issue) => issue.severity === "blocker")) {
            continuityPlan = candidate;
            continuityHash = hashPlanningBundle(candidate);
            continuityAssetsHash = expected.assetsHash;
            preserveContinuityPlan = true;
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        const motionProgram = compileMotionProgramV2({
          planning: source,
          director,
          planningHash,
          directorHash,
          measuredTimelineHash: hashPlanningBundle(normalized.timeline),
          fps: 30,
          ...(continuityPlan && continuityHash ? {continuityPlan, continuityHash} : {}),
          ...(continuityPlan && continuityAssetsHash ? {assetsHash: continuityAssetsHash} : {}),
        });
        const baseProps = {...renderProps};
        delete baseProps.directedTimeline;
        delete baseProps.continuityPlan;
        delete baseProps.continuityHash;
        files = {
          "director.json": json(director),
          "motion-program.json": json(motionProgram),
          "render-props.json": json({...baseProps, director, ...(continuityPlan && continuityHash ? {continuityPlan, continuityHash} : {}), motionProgram}),
        };
      }
      const {state} = await this.readRecords(projectId);
      const invalidatesPreview = ["preview_ready", "technical_qc_passed", "awaiting_preview_approval", "qc_passed", "final_ready"].includes(state.status);
      if (invalidatesPreview) {
        const now = new Date().toISOString();
        files["state.json"] = json({
          ...state,
          status: "assets_ready" as const,
          history: [...(state.history ?? []), {status: "assets_ready", at: now, reason: "director-updated"}],
          stages: {...(state.stages as Record<string, unknown> ?? {}), assets_ready: {completedAt: now, reason: "director-updated"}},
        });
      }
      const transactionDirectory = path.join(directory, `.director-txn-${randomUUID()}`);
      const stagedDirectory = path.join(transactionDirectory, "staged");
      const backupDirectory = path.join(transactionDirectory, "backup");
      await Promise.all([
        mkdir(stagedDirectory, {recursive: true}),
        mkdir(backupDirectory, {recursive: true}),
      ]);
      await Promise.all(Object.entries(files).map(([name, contents]) =>
        writeFile(path.join(stagedDirectory, name), contents),
      ));
      const replaced: Array<{name: string; hadOriginal: boolean}> = [];
      const invalidated: string[] = [];
      const invalidationPaths = [
        ...(!preserveContinuityPlan ? ["continuity-plan.json"] : []),
        director.schemaVersion === 1 ? "motion-program.json" : "directed-timeline.json",
        ...(invalidatesPreview ? [
          "outputs/preview.mp4", "outputs/final-1080p.mp4", "outputs/contact-sheet.jpg", "outputs/qc.md",
          "outputs/render-ledger.json", "quality-report.json", "preview-review.json",
        ] : []),
      ];
      try {
        for (const name of invalidationPaths) {
          const backup = path.join(backupDirectory, name);
          await mkdir(path.dirname(backup), {recursive: true});
          try {
            await rename(path.join(directory, name), backup);
            invalidated.push(name);
            await this.options.afterDirectorInvalidation?.(name);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
        for (const name of Object.keys(files)) {
          await this.options.beforeDirectorCommit?.(name);
          const target = path.join(directory, name);
          let hadOriginal = true;
          try {
            await rename(target, path.join(backupDirectory, name));
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            hadOriginal = false;
          }
          replaced.push({name, hadOriginal});
          await rename(path.join(stagedDirectory, name), target);
        }
      } catch (error) {
        for (const {name, hadOriginal} of replaced.reverse()) {
          await rm(path.join(directory, name), {force: true});
          if (hadOriginal) await rename(path.join(backupDirectory, name), path.join(directory, name));
        }
        for (const name of invalidated.reverse()) {
          await rm(path.join(directory, name), {force: true});
          await rename(path.join(backupDirectory, name), path.join(directory, name));
        }
        throw error;
      } finally {
        await rm(transactionDirectory, {recursive: true, force: true});
      }
      return director;
    });
  }

  public async readArtifact(projectId: string, artifactPath: unknown): Promise<Buffer> {
    const directory = await this.assertProject(projectId);
    return readFile(path.join(directory, assertArtifactPath(artifactPath)));
  }

  public async readMedia(projectId: string, mediaPath: unknown): Promise<Buffer> {
    const directory = await this.assertProject(projectId);
    return readFile(path.join(directory, assertMediaPath(mediaPath)));
  }

  public async resolveMedia(projectId: string, mediaPath: unknown): Promise<string> {
    const directory = await this.assertProject(projectId);
    return path.join(directory, assertMediaPath(mediaPath));
  }

  private async withLock<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.lockTails.get(projectId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.lockTails.set(projectId, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.lockTails.get(projectId) === tail) this.lockTails.delete(projectId);
    }
  }

  public async savePlanning(
    projectId: string,
    input: unknown,
    expectedHash: string | null,
  ): Promise<ProjectSummary> {
    return this.withLock(validateProjectId(projectId), async () => {
      const { directory, project, state } = await this.readRecords(projectId);
      if (immutablePlanningStatuses.has(state.status)) {
        throw new ProjectStoreError(
          "REVISION_REQUIRED",
          `Project ${projectId} is approved; revision required for planning changes.`,
        );
      }
      const current = await this.loadPlanningSource(projectId);
      const currentHash = current ? hashPlanningBundle(current) : null;
      if (expectedHash !== currentHash) {
        throw new WorkbenchCoreError(
          "HASH_CONFLICT",
          `Planning bundle hash conflict: expected ${expectedHash ?? "none"}, current ${currentHash ?? "none"}.`,
        );
      }
      const source = zPlanningSource(input);
      const bundle = normalizePlanningBundle(source);
      if (source.brief.projectId !== projectId) {
        throw new ProjectStoreError(
          "INVALID_PROJECT",
          "Planning bundle projectId must match the target project.",
        );
      }

      const transactionDirectory = path.join(
        directory,
        `.planning-txn-${randomUUID()}`,
      );
      const stagedDirectory = path.join(transactionDirectory, "staged");
      const backupDirectory = path.join(transactionDirectory, "backup");
      const files = planningFiles(bundle, source);
      await Promise.all([
        mkdir(stagedDirectory, { recursive: true }),
        mkdir(backupDirectory, { recursive: true }),
      ]);
      await Promise.all(
        Object.entries(files).map(([name, contents]) =>
          writeFile(path.join(stagedDirectory, name), contents),
        ),
      );

      const replaced: Array<{ name: string; hadOriginal: boolean }> = [];
      const invalidated: string[] = [];
      const invalidationPaths = ["continuity-plan.json", "motion-program.json", "director.json", "directed-timeline.json"];
      try {
        for (const name of invalidationPaths) {
          try {
            await rename(path.join(directory, name), path.join(backupDirectory, name));
            invalidated.push(name);
            await this.options.afterPlanningInvalidation?.(name);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
        for (const name of Object.keys(files)) {
          const target = path.join(directory, name);
          let hadOriginal = true;
          try {
            await rename(target, path.join(backupDirectory, name));
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            hadOriginal = false;
          }
          replaced.push({ name, hadOriginal });
          await rename(path.join(stagedDirectory, name), target);
        }
      } catch (error) {
        for (const { name, hadOriginal } of replaced.reverse()) {
          await rm(path.join(directory, name), { force: true });
          if (hadOriginal) {
            await rename(path.join(backupDirectory, name), path.join(directory, name));
          }
        }
        for (const name of invalidated.reverse()) {
          await rm(path.join(directory, name), {force: true});
          await rename(path.join(backupDirectory, name), path.join(directory, name));
        }
        throw error;
      } finally {
        await rm(transactionDirectory, { recursive: true, force: true });
      }
      return this.summary(projectId, project, state);
    });
  }
}
