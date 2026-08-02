import {createHash, randomUUID} from "node:crypto";
import {constants} from "node:fs";
import {copyFile, cp, mkdir, readFile, rename, rm, stat, writeFile} from "node:fs/promises";
import path from "node:path";
import {loadImage} from "@napi-rs/canvas";
import {
  imageGenerationDraftSchema,
  imageGenerationResultSchema,
  type ImageGenerationCandidate,
  type ImageGenerationDraft,
  type ImageGenerationResult,
  type ImageModelCandidate,
  type ReferenceAsset,
} from "../../shared";
import {hashPlanningBundle, validateProjectId, WorkbenchCoreError} from "../core";
import {compileImageRequests, createLegacyImageDraft, hashImageGenerationDraft} from "./image-prompt";
import type {ProjectStore} from "./project-store";
import type {ReferenceAssetService} from "./reference-asset-service";
import type {RevisionService} from "./revision-service";
import type {RunStore} from "./run-store";
import {OpenRouterImageModelCatalog} from "./openrouter-image-model-catalog";
import type {ImageModelCatalog} from "./configured-image-model-catalog";

type GeneratedImage = {
  buffer: Buffer;
  mediaType: "image/png";
  width: number;
  height: number;
  usage?: unknown;
  attempts?: number;
  sourceWidth?: number;
  sourceHeight?: number;
};

type ImageReference = ReferenceAsset & {buffer: Buffer};

export type ImageRequestAdapter = (input: {
  apiKey: string;
  model: string;
  prompt: string;
  references: ImageReference[];
}) => Promise<GeneratedImage>;

export class ImageGenerationServiceError extends Error {
  public constructor(public readonly code:
    | "UNKNOWN_BEAT"
    | "IMAGE_REQUEST_MISSING"
    | "DRAFT_NOT_FOUND"
    | "DRAFT_HASH_CONFLICT"
    | "REFERENCE_HASH_CONFLICT"
    | "REFERENCE_ASSET_NOT_FOUND"
    | "IMAGE_REFERENCES_UNSUPPORTED"
    | "IMAGE_PROVIDER_UNAVAILABLE"
    | "IMAGE_PROVIDER_UNAUTHORIZED"
    | "IMAGE_PROVIDER_FORBIDDEN"
    | "IMAGE_PROVIDER_RATE_LIMITED"
    | "IMAGE_PROVIDER_SERVER_ERROR"
    | "IMAGE_GENERATION_NOT_FOUND"
    | "IMAGE_CANDIDATE_NOT_FOUND"
    | "IMAGE_GENERATION_ALREADY_APPLIED"
    | "FALLBACK_NOT_AVAILABLE"
    | "FALLBACK_REASON_REQUIRED"
    | "INVALID_IMAGE_APPLICATION",
  message: string) {
    super(message);
    this.name = "ImageGenerationServiceError";
  }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const candidateIdFor = (beatId: string, runId: string, index: number) => {
  const suffix = `-${sha256(runId).slice(0, 8)}-c${index + 1}`;
  return `${beatId.slice(0, 80 - suffix.length)}${suffix}`;
};
const locks = new Map<string, Promise<void>>();

const copyClone = async (source: string, destination: string) => {
  await mkdir(path.dirname(destination), {recursive: true});
  try { await copyFile(source, destination, constants.COPYFILE_FICLONE); }
  catch { await copyFile(source, destination); }
};

const providerError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  if ((error as {code?: unknown})?.code === "IMAGE_REFERENCES_UNSUPPORTED") {
    return {code: "IMAGE_REFERENCES_UNSUPPORTED" as const, message: "当前图片模型不支持参考图片输入。"};
  }
  if (/HTTP\s+401\b/u.test(message)) return {code: "IMAGE_PROVIDER_UNAUTHORIZED" as const, message: "图片服务认证失败，请检查当前图片 Provider 的 API Key。"};
  if (/HTTP\s+403\b/u.test(message)) return {code: "IMAGE_PROVIDER_FORBIDDEN" as const, message: "图片服务拒绝了当前模型请求，请检查账号权限、模型授权或区域可用性。"};
  if (/HTTP\s+429\b/u.test(message)) return {code: "IMAGE_PROVIDER_RATE_LIMITED" as const, message: "图片服务请求过于频繁，请稍后重试。"};
  if (/HTTP\s+5\d\d\b/u.test(message)) return {code: "IMAGE_PROVIDER_SERVER_ERROR" as const, message: "图片服务暂时异常，请稍后重试。"};
  return {code: "IMAGE_GENERATION_FAILED" as const, message: message.slice(0, 1_000)};
};

const defaultRequestImage: ImageRequestAdapter = async ({apiKey, model, prompt, references}) => {
  // @ts-expect-error The runtime JS image adapter does not publish declarations.
  const client = await import("../../scripts/lib/openrouter-image-client.mjs") as {
    requestOpenRouterImage: (input: {apiKey: string; model: string; prompt: string; references: ImageReference[]}) => Promise<{buffer: Buffer; mediaType: string; usage?: unknown; attempts?: number}>;
    normalizeGeneratedImage: (input: {buffer: Buffer; mediaType: string}) => Promise<Omit<GeneratedImage, "usage" | "attempts">>;
  };
  const response = await client.requestOpenRouterImage({apiKey, model, prompt, references});
  const normalized = await client.normalizeGeneratedImage(response);
  return {...normalized, usage: response.usage, attempts: response.attempts};
};

export class ImageGenerationService {
  private readonly requestImage: ImageRequestAdapter;
  private readonly clock: () => Date;
  private readonly idFactory: () => string;
  private readonly model: string;
  private readonly modelCatalog: Pick<ImageModelCatalog, "requireAvailable">;
  private readonly apiKey: string;

  public constructor(private readonly options: {
    root: string;
    projectStore: ProjectStore;
    referenceAssetService: ReferenceAssetService;
    revisionService: Pick<RevisionService, "create">;
    runStore: RunStore;
    model?: string;
    modelCatalog?: Pick<ImageModelCatalog, "requireAvailable">;
    apiKey?: string;
    requestImage?: ImageRequestAdapter;
    supportsReferences?: boolean;
    idFactory?: () => string;
    clock?: () => Date;
  }) {
    this.requestImage = options.requestImage ?? defaultRequestImage;
    this.clock = options.clock ?? (() => new Date());
    this.idFactory = options.idFactory ?? (() => randomUUID());
    this.model = options.model ?? process.env.OPENROUTER_IMAGE_MODEL ?? "google/gemini-3.1-flash-lite-image";
    this.modelCatalog = options.modelCatalog ?? (options.model
      ? {requireAvailable: async (modelId, validation) => {
          if (modelId !== options.model) throw Object.assign(new Error(`图片模型未配置：${modelId}。`), {code: "IMAGE_MODEL_NOT_CONFIGURED"});
          if (validation.hasReferences && options.supportsReferences === false) throw Object.assign(new Error("当前图片模型不支持参考图片输入。"), {code: "IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED"});
          return {
            modelId,
            label: modelId,
            availability: "available",
            supportsTextInput: true,
            supportsImageReferences: options.supportsReferences !== false,
            supportsImageOutput: true,
            catalogCheckedAt: this.now(),
          } satisfies ImageModelCandidate;
        }}
      : new OpenRouterImageModelCatalog());
    this.apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY ?? "";
  }

  private now() { return this.clock().toISOString(); }
  private projectDirectory(projectId: string) { return path.join(this.options.root, "video-projects", validateProjectId(projectId)); }
  private draftsDirectory(projectId: string) { return path.join(this.projectDirectory(projectId), "image-generation-drafts"); }
  private draftPath(projectId: string, beatId: string) { return path.join(this.draftsDirectory(projectId), `${this.validateStableId(beatId)}.json`); }
  private generationDirectory(projectId: string, runId: string) { return path.join(this.projectDirectory(projectId), "runs", this.validateStableId(runId), "artifacts", "image-generation"); }

  private validateStableId(value: string) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u.test(value)) throw new TypeError("Invalid stable identifier.");
    return value;
  }

  private async withLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const previous = locks.get(key) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    locks.set(key, tail);
    await previous;
    try { return await operation(); }
    finally { release(); if (locks.get(key) === tail) locks.delete(key); }
  }

  private async currentPlanning(projectId: string) {
    const project = await this.options.projectStore.get(projectId);
    const planning = project.planningSource;
    if (planning?.schemaVersion !== 2) throw new ImageGenerationServiceError("IMAGE_REQUEST_MISSING", "图片工作台需要 PlanningBundle V2。 ");
    const planningHash = hashPlanningBundle(planning);
    return {project, planning, planningHash};
  }

  private async beat(projectId: string, beatId: string) {
    const current = await this.currentPlanning(projectId);
    const beat = current.planning.beats.find((item) => item.id === beatId);
    if (!beat) throw new ImageGenerationServiceError("UNKNOWN_BEAT", `未知 Beat：${beatId}。`);
    if (!beat.assetRequest) throw new ImageGenerationServiceError("IMAGE_REQUEST_MISSING", `Beat ${beatId} 没有图片请求。`);
    return {...current, beat};
  }

  public async loadDraft(projectId: string, beatId: string): Promise<{draft: ImageGenerationDraft; draftHash: string; saved: boolean}> {
    const current = await this.beat(projectId, beatId);
    try {
      const draft = imageGenerationDraftSchema.parse(JSON.parse(await readFile(this.draftPath(projectId, beatId), "utf8")));
      if (draft.planningHash !== current.planningHash) {
        throw new ImageGenerationServiceError("DRAFT_HASH_CONFLICT", "图片草稿绑定的策划版本已过期。 ");
      }
      return {draft, draftHash: hashImageGenerationDraft(draft), saved: true};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const draft = createLegacyImageDraft({
        projectId,
        planningHash: current.planningHash,
        beat: {...current.beat, assetRequest: current.beat.assetRequest!},
        now: this.now(),
      });
      return {draft, draftHash: hashImageGenerationDraft(draft), saved: false};
    }
  }

  public async saveDraft(projectId: string, input: unknown): Promise<{draft: ImageGenerationDraft; draftHash: string}> {
    const draft = imageGenerationDraftSchema.parse(input);
    if (draft.projectId !== projectId) throw new WorkbenchCoreError("HASH_CONFLICT", "图片草稿的项目 ID 不匹配。 ");
    const current = await this.beat(projectId, draft.beatId);
    if (draft.planningHash !== current.planningHash) throw new WorkbenchCoreError("HASH_CONFLICT", "图片草稿的 Planning Hash 已过期。 ");
    const ledger = await this.options.referenceAssetService.list(projectId);
    const known = new Set(ledger.assets.map((asset) => asset.assetId));
    const missing = draft.referenceAssetIds.find((assetId) => !known.has(assetId));
    if (missing) throw new ImageGenerationServiceError("REFERENCE_ASSET_NOT_FOUND", `未找到参考素材：${missing}。`);
    const saved = imageGenerationDraftSchema.parse({...draft, updatedAt: this.now()});
    const filePath = this.draftPath(projectId, draft.beatId);
    const temporary = `${filePath}.tmp-${randomUUID()}`;
    await mkdir(path.dirname(filePath), {recursive: true});
    try { await writeFile(temporary, json(saved)); await rename(temporary, filePath); }
    finally { await rm(temporary, {force: true}); }
    return {draft: saved, draftHash: hashImageGenerationDraft(saved)};
  }

  public async inspectDraft(projectId: string, beatId: string, modelId?: string) {
    const loaded = await this.loadDraft(projectId, beatId);
    const current = await this.beat(projectId, beatId);
    const references = await this.resolveReferences(projectId, loaded.draft);
    const selectedModelId = modelId === undefined
      ? this.model
      : (await this.modelCatalog.requireAvailable(modelId, {hasReferences: references.length > 0})).modelId;
    return {
      ...loaded,
      model: selectedModelId,
      references: references.map(({buffer, ...reference}) => { void buffer; return reference; }),
      resolvedRequests: this.compileRequests(loaded.draft, references, current.beat, selectedModelId),
    };
  }

  private async resolveReferences(projectId: string, draft: ImageGenerationDraft): Promise<ImageReference[]> {
    const ledger = await this.options.referenceAssetService.list(projectId);
    const byId = new Map(ledger.assets.map((asset) => [asset.assetId, asset]));
    const assets = draft.referenceAssetIds.map((assetId) => {
      const asset = byId.get(assetId);
      if (!asset) throw new ImageGenerationServiceError("REFERENCE_ASSET_NOT_FOUND", `未找到参考素材：${assetId}。`);
      return asset;
    });
    const explicitAssets = await Promise.all(assets.map(async (asset) => ({
      ...asset,
      buffer: await readFile(path.join(this.projectDirectory(projectId), "public", asset.file)),
    })));
    const contextAssets: ImageReference[] = [];
    if (draft.mode === "refine" || (draft.mode === "continuity" && draft.neighborPolicy !== "none")) {
      const {planning} = await this.currentPlanning(projectId);
      const index = planning.beats.findIndex((beat) => beat.id === draft.beatId);
      const props = JSON.parse(await readFile(path.join(this.projectDirectory(projectId), "render-props.json"), "utf8")) as {scenes?: Array<{id: string; imageAsset?: string}>};
      const byBeat = new Map((props.scenes ?? []).map((scene) => [scene.id, scene]));
      const contextBeatIds = draft.mode === "refine"
        ? [draft.beatId]
        : [
            ...(draft.neighborPolicy === "previous" || draft.neighborPolicy === "both" ? [planning.beats[index - 1]?.id] : []),
            ...(draft.neighborPolicy === "both" ? [planning.beats[index + 1]?.id] : []),
          ].filter((value): value is string => Boolean(value));
      for (const contextBeatId of contextBeatIds) {
        const imageAsset = byBeat.get(contextBeatId)?.imageAsset;
        if (!imageAsset || !/^images\/[A-Za-z0-9][A-Za-z0-9._/-]{0,180}\.(?:png|jpe?g|webp)$/iu.test(imageAsset)) continue;
        const buffer = await readFile(path.join(this.projectDirectory(projectId), "public", imageAsset));
        const extension = path.extname(imageAsset).toLowerCase();
        const mediaType = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
        const decoded = await loadImage(buffer);
        const prefix = draft.mode === "refine" ? "current" : "neighbor";
        contextAssets.push({
          assetId: `${prefix}-${contextBeatId}`.slice(0, 80),
          label: draft.mode === "refine" ? "当前已选图片" : `相邻镜头 ${contextBeatId}`,
          kind: "candidate",
          file: `images/references/${prefix}-${contextBeatId}${extension}`,
          mediaType,
          width: decoded.width,
          height: decoded.height,
          bytes: buffer.length,
          sha256: sha256(buffer),
          provenance: draft.mode === "refine" ? "当前 Beat 已选图片" : "相邻 Beat 已选图片",
          createdAt: this.now(),
          buffer,
        });
      }
    }
    const seenAssetIds = new Set<string>();
    const combined = [...contextAssets, ...explicitAssets].filter((reference) => {
      if (seenAssetIds.has(reference.assetId)) return false;
      seenAssetIds.add(reference.assetId);
      return true;
    }).slice(0, 4);
    if (combined.length > 0 && this.options.supportsReferences === false) {
      throw new ImageGenerationServiceError("IMAGE_REFERENCES_UNSUPPORTED", "当前图片模型不支持参考图输入。 ");
    }
    return combined;
  }

  private compileRequests(draft: ImageGenerationDraft, references: ImageReference[], beat: {purpose: string; message: string; narrationCues: Array<{spokenText: string}>; visualStrategy: string}, model = this.model) {
    const explicitIds = new Set(draft.referenceAssetIds);
    return compileImageRequests({
      draft,
      references: references.filter((reference) => explicitIds.has(reference.assetId)),
      implicitReferences: references.filter((reference) => !explicitIds.has(reference.assetId)),
      referencesArePreselected: true,
      beatContext: {
        purpose: beat.purpose,
        message: beat.message,
        narration: beat.narrationCues.map((cue) => cue.spokenText).join(" "),
        visualStrategy: beat.visualStrategy,
      },
      model,
    });
  }

  public async start(projectId: string, input: {
    modelId: string;
    beatId: string;
    planningHash: string;
    draftHash: string;
    referenceHashes: Array<{assetId: string; sha256: string}>;
  }): Promise<{runId: string; completion: Promise<ImageGenerationResult>}> {
    const current = await this.beat(projectId, input.beatId);
    if (input.planningHash !== current.planningHash) throw new WorkbenchCoreError("HASH_CONFLICT", "图片生成请求的 Planning Hash 已过期。 ");
    const loaded = await this.loadDraft(projectId, input.beatId);
    if (loaded.draftHash !== input.draftHash) throw new ImageGenerationServiceError("DRAFT_HASH_CONFLICT", "图片生成草稿已被修改，请重新确认。 ");
    const references = await this.resolveReferences(projectId, loaded.draft);
    const expectedHashes = references.map(({assetId, sha256: digest}) => ({assetId, sha256: digest}));
    if (JSON.stringify([...input.referenceHashes].sort((a, b) => a.assetId.localeCompare(b.assetId))) !== JSON.stringify([...expectedHashes].sort((a, b) => a.assetId.localeCompare(b.assetId)))) {
      throw new ImageGenerationServiceError("REFERENCE_HASH_CONFLICT", "参考素材已变化，请重新确认。 ");
    }
    const selectedModel = await this.modelCatalog.requireAvailable(input.modelId, {hasReferences: references.length > 0});
    const runId = this.validateStableId(this.idFactory());
    await this.options.runStore.create({runId, projectId, kind: "image-generation", inputHash: input.draftHash, model: selectedModel.modelId});
    const completion = this.generate(projectId, runId, loaded.draft, references, current.beat, selectedModel.modelId);
    return {runId, completion};
  }

  private async writeArtifact(projectId: string, runId: string, file: string, value: unknown) {
    const target = path.join(this.generationDirectory(projectId, runId), file);
    const temporary = `${target}.tmp-${randomUUID()}`;
    await mkdir(path.dirname(target), {recursive: true});
    try { await writeFile(temporary, typeof value === "string" || Buffer.isBuffer(value) ? value : json(value)); await rename(temporary, target); }
    finally { await rm(temporary, {force: true}); }
  }

  private async generate(projectId: string, runId: string, draft: ImageGenerationDraft, references: ImageReference[], beat: {purpose: string; message: string; narrationCues: Array<{spokenText: string}>; visualStrategy: string}, modelId: string): Promise<ImageGenerationResult> {
    try {
      return await this.generateWorker(projectId, runId, draft, references, beat, modelId);
    } catch (error) {
      try {
        const run = await this.options.runStore.get(projectId, runId);
        const completedAt = this.now();
        const runningStage = run.stages.find((stage) => stage.status === "running")?.id;
        const stages = run.stages.length > 0
          ? run.stages.map((stage) => stage.status === "running" ? {...stage, status: "failed" as const, completedAt, message: "图片生成任务意外终止。"} : stage)
          : [{id: "worker", label: "图片生成任务", status: "failed" as const, completedAt, message: "图片生成任务意外终止。"}];
        await this.options.runStore.update(projectId, runId, {
          status: "failed",
          currentStage: runningStage ?? run.currentStage ?? "worker",
          stages,
          error: {code: "IMAGE_GENERATION_WORKER_FAILED", message: "图片生成任务意外终止。", stage: runningStage ?? run.currentStage ?? "worker", at: completedAt},
        });
      } catch {
        // The original worker failure remains authoritative when terminal persistence also fails.
      }
      throw error;
    }
  }

  private async generateWorker(projectId: string, runId: string, draft: ImageGenerationDraft, references: ImageReference[], beat: {purpose: string; message: string; narrationCues: Array<{spokenText: string}>; visualStrategy: string}, modelId: string): Promise<ImageGenerationResult> {
    const startedAt = Date.now();
    await this.options.runStore.update(projectId, runId, {currentStage: "compile", stages: [{id: "compile", label: "编译图片请求", status: "running", startedAt: this.now()}]});
    const requests = this.compileRequests(draft, references, beat, modelId);
    await Promise.all([
      this.writeArtifact(projectId, runId, "draft.json", draft),
      this.writeArtifact(projectId, runId, "resolved-request.json", {schemaVersion: 1, requests}),
    ]);
    const candidates: ImageGenerationCandidate[] = [];
    const diagnostics: Array<{requestHash: string; status: "completed" | "failed"; code?: string; message?: string; attempts?: number; usage?: unknown}> = [];
    for (const [index, request] of requests.entries()) {
      await this.options.runStore.update(projectId, runId, {
        currentStage: "generate",
        progress: {completed: index, total: requests.length, unit: "steps", percent: Math.round(index / requests.length * 100), elapsedMs: Date.now() - startedAt},
        stages: [{id: "compile", label: "编译图片请求", status: "completed"}, {id: "generate", label: "生成图片候选", status: "running", message: `候选 ${index + 1}/${requests.length}`}],
      });
      try {
        const image = await this.requestImage({apiKey: this.apiKey, model: modelId, prompt: request.resolvedPrompt, references});
        if (image.mediaType !== "image/png" || image.width !== 1920 || image.height !== 1080) {
          throw new Error("Generated image adapter must return a normalized 1920x1080 PNG.");
        }
        const candidateId = candidateIdFor(draft.beatId, runId, index);
        const file = `candidates/${candidateId}.png`;
        await this.writeArtifact(projectId, runId, file, image.buffer);
        candidates.push({
          candidateId,
          beatId: draft.beatId,
          file,
          mediaType: "image/png",
          width: 1920,
          height: 1080,
          bytes: image.buffer.length,
          sha256: sha256(image.buffer),
          requestHash: request.requestHash,
        });
        diagnostics.push({requestHash: request.requestHash, status: "completed", attempts: image.attempts, usage: image.usage});
      } catch (error) {
        const classified = providerError(error);
        diagnostics.push({requestHash: request.requestHash, status: "failed", ...classified});
      }
    }
    const warnings = diagnostics.filter((item) => item.status === "failed").map((item) => ({code: item.code ?? "IMAGE_GENERATION_FAILED", message: item.message ?? "图片生成失败。"}));
    const result = imageGenerationResultSchema.parse({
      schemaVersion: 1,
      projectId,
      runId,
      beatId: draft.beatId,
      draftHash: hashImageGenerationDraft(draft),
      status: "awaiting_review",
      candidates,
      warnings,
      fallbackRequired: candidates.length === 0,
      createdAt: this.now(),
    });
    await Promise.all([
      this.writeArtifact(projectId, runId, "diagnostics.json", {schemaVersion: 1, diagnostics}),
      this.writeArtifact(projectId, runId, "result.json", result),
    ]);
    const artifactBase = "image-generation/";
    const artifacts = [
      {artifactId: "image-draft", label: "图片生成草稿", kind: "report" as const, file: `${artifactBase}draft.json`, available: true},
      {artifactId: "image-request", label: "实际图片请求", kind: "report" as const, file: `${artifactBase}resolved-request.json`, available: true},
      {artifactId: "image-diagnostics", label: "图片生成诊断", kind: "report" as const, file: `${artifactBase}diagnostics.json`, available: true},
      {artifactId: "image-result", label: "图片候选结果", kind: "report" as const, file: `${artifactBase}result.json`, available: true},
      ...candidates.map((candidate, index) => ({artifactId: `candidate-${index + 1}`, label: `图片候选 ${index + 1}`, kind: "image" as const, file: `${artifactBase}${candidate.file}`, sha256: candidate.sha256, bytes: candidate.bytes, available: true})),
    ];
    if (candidates.length === 0) {
      const first = warnings[0] ?? {code: "IMAGE_GENERATION_FAILED", message: "没有生成可用图片候选。"};
      const completedAt = this.now();
      await this.options.runStore.update(projectId, runId, {
        status: "failed",
        currentStage: "generate",
        artifacts,
        stages: [
          {id: "compile", label: "编译图片请求", status: "completed", completedAt},
          {id: "generate", label: "生成图片候选", status: "failed", message: first.message, completedAt},
        ],
        error: {...first, stage: "generate", at: completedAt},
      });
    } else {
      await this.options.runStore.update(projectId, runId, {status: "completed", currentStage: "awaiting-review", outputHash: sha256(JSON.stringify(result)), artifacts, progress: {completed: requests.length, total: requests.length, unit: "steps", percent: 100, elapsedMs: Date.now() - startedAt}});
    }
    return result;
  }

  public async result(projectId: string, runId: string): Promise<ImageGenerationResult> {
    try { return imageGenerationResultSchema.parse(JSON.parse(await readFile(path.join(this.generationDirectory(projectId, runId), "result.json"), "utf8"))); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new ImageGenerationServiceError("IMAGE_GENERATION_NOT_FOUND", `未找到图片生成运行：${runId}。`);
      throw error;
    }
  }

  private async inheritAssets(sourceProjectId: string, targetProjectId: string) {
    const source = this.projectDirectory(sourceProjectId);
    const target = this.projectDirectory(targetProjectId);
    await Promise.all([
      cp(path.join(source, "public/audio"), path.join(target, "public/audio"), {recursive: true, force: true}).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; }),
      copyClone(path.join(source, "assets.json"), path.join(target, "assets.json")),
      copyClone(path.join(source, "asset-build.json"), path.join(target, "asset-build.json")).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; }),
      copyClone(path.join(source, "reference-assets.json"), path.join(target, "reference-assets.json")).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; }),
    ]);
    const [sourceProps, targetProps] = await Promise.all([
      readFile(path.join(source, "render-props.json"), "utf8").then(JSON.parse) as Promise<{scenes?: Array<Record<string, unknown> & {id: string}>; musicAsset?: string}>,
      readFile(path.join(target, "render-props.json"), "utf8").then(JSON.parse) as Promise<{scenes?: Array<Record<string, unknown> & {id: string}>; musicAsset?: string}>,
    ]);
    const byId = new Map((sourceProps.scenes ?? []).map((scene) => [scene.id, scene]));
    targetProps.scenes = (targetProps.scenes ?? []).map((scene) => {
      const inherited = byId.get(scene.id);
      return {...scene,
        ...(inherited?.narrationAsset ? {narrationAsset: inherited.narrationAsset} : {}),
        ...(inherited?.imageAsset ? {imageAsset: inherited.imageAsset} : {}),
        ...(inherited?.subtitleSegments ? {subtitleSegments: inherited.subtitleSegments} : {}),
        ...(typeof inherited?.plannedDurationSeconds === "number" ? {plannedDurationSeconds: inherited.plannedDurationSeconds} : {}),
      };
    });
    if (sourceProps.musicAsset) targetProps.musicAsset = sourceProps.musicAsset;
    await writeFile(path.join(target, "render-props.json"), json(targetProps));
  }

  public async apply(projectId: string, runId: string, input: {
    planningHash: string;
    draftHash: string;
    candidateId?: string;
    acceptFallback?: boolean;
    fallbackReason?: string;
  }) {
    return this.withLock(`${projectId}/${runId}/apply`, async () => {
      const result = await this.result(projectId, runId);
      const current = await this.currentPlanning(projectId);
      if (input.planningHash !== current.planningHash) throw new WorkbenchCoreError("HASH_CONFLICT", "策划版本已变化，请重新确认图片应用。 ");
      if (input.draftHash !== result.draftHash) throw new ImageGenerationServiceError("DRAFT_HASH_CONFLICT", "图片生成草稿 Hash 不匹配。 ");
      const applicationPath = path.join(this.generationDirectory(projectId, runId), "application.json");
      if (await stat(applicationPath).then(() => true).catch(() => false)) throw new ImageGenerationServiceError("IMAGE_GENERATION_ALREADY_APPLIED", "该图片运行已经应用过。 ");
      const candidate = input.candidateId ? result.candidates.find((item) => item.candidateId === input.candidateId) : null;
      const fallback = input.acceptFallback === true;
      if (Boolean(candidate) === fallback) throw new ImageGenerationServiceError("INVALID_IMAGE_APPLICATION", "必须选择一个候选，或明确接受信息图回退。 ");
      if (input.candidateId && !candidate) throw new ImageGenerationServiceError("IMAGE_CANDIDATE_NOT_FOUND", `未找到图片候选：${input.candidateId}。`);
      if (fallback && !result.fallbackRequired) throw new ImageGenerationServiceError("FALLBACK_NOT_AVAILABLE", "当前运行已有图片候选，不能直接接受无图回退。 ");
      if (fallback && !(input.fallbackReason?.trim())) throw new ImageGenerationServiceError("FALLBACK_REASON_REQUIRED", "接受信息图回退时必须填写原因。 ");
      const revision = await this.options.revisionService.create(projectId, current.planningHash);
      const targetDirectory = this.projectDirectory(revision.projectId);
      try {
        await this.inheritAssets(projectId, revision.projectId);
        const [props, ledger] = await Promise.all([
          readFile(path.join(targetDirectory, "render-props.json"), "utf8").then(JSON.parse) as Promise<{scenes?: Array<Record<string, unknown> & {id: string}>}>,
          readFile(path.join(targetDirectory, "assets.json"), "utf8").then(JSON.parse) as Promise<Record<string, unknown> & {assets?: Array<Record<string, unknown>>; imageGeneration?: Record<string, unknown>}>,
        ]);
        const scene = props.scenes?.find((item) => item.id === result.beatId);
        if (!scene) throw new ImageGenerationServiceError("UNKNOWN_BEAT", `渲染数据中不存在 Beat：${result.beatId}。`);
        const assets = (ledger.assets ?? []).filter((asset) => !(asset.kind === "image" && (asset.sceneId === result.beatId || asset.beatId === result.beatId)));
        if (candidate) {
          const destination = path.join(targetDirectory, "public/images", `${result.beatId}.png`);
          await copyClone(path.join(this.generationDirectory(projectId, runId), candidate.file), destination);
          scene.imageAsset = `images/${result.beatId}.png`;
          assets.push({kind: "image", file: scene.imageAsset, bytes: candidate.bytes, sha256: candidate.sha256, sceneId: result.beatId, beatId: result.beatId, role: "generated-image"});
        } else {
          delete scene.imageAsset;
          await rm(path.join(targetDirectory, "public/images", `${result.beatId}.png`), {force: true});
        }
        ledger.projectId = revision.projectId;
        ledger.assets = assets;
        const run = await this.options.runStore.get(projectId, runId);
        ledger.imageGeneration = {
          ...(ledger.imageGeneration ?? {}),
          provider: "openrouter",
          model: run.model,
          lastApplication: {
            runId,
            beatId: result.beatId,
            ...(candidate ? {candidateId: candidate.candidateId, sha256: candidate.sha256} : {fallback: true, reason: input.fallbackReason!.trim()}),
            appliedAt: this.now(),
          },
        };
        const statePath = path.join(targetDirectory, "state.json");
        const state = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown> & {history?: unknown[]; stages?: Record<string, unknown>};
        state.status = "assets_ready";
        state.history = [...(state.history ?? []), {status: "approved", at: this.now(), reason: "approved-content-inherited"}, {status: "assets_ready", at: this.now(), reason: candidate ? "image-candidate-applied" : "infographic-fallback-accepted"}];
        state.stages = {...(state.stages ?? {}), approved: {completedAt: this.now(), inheritedFrom: projectId}, assets_ready: {completedAt: this.now(), inheritedFrom: projectId}};
        const application = {
          schemaVersion: 1,
          projectId: revision.projectId,
          revisionOf: projectId,
          runId,
          beatId: result.beatId,
          draftHash: result.draftHash,
          fallback,
          ...(candidate ? {candidateId: candidate.candidateId, imageSha256: candidate.sha256} : {fallbackReason: input.fallbackReason!.trim()}),
          appliedAt: this.now(),
        };
        await Promise.all([
          writeFile(path.join(targetDirectory, "render-props.json"), json(props)),
          writeFile(path.join(targetDirectory, "assets.json"), json(ledger)),
          writeFile(statePath, json(state)),
          writeFile(path.join(targetDirectory, "image-generation-application.json"), json(application)),
        ]);
        await this.writeArtifact(projectId, runId, "application.json", application);
        return {projectId: revision.projectId, revisionOf: projectId, beatId: result.beatId, fallback, candidateId: candidate?.candidateId ?? null};
      } catch (error) {
        await rm(targetDirectory, {recursive: true, force: true});
        throw error;
      }
    });
  }
}
