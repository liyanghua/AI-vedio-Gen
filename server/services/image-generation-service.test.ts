import {createCanvas} from "@napi-rs/canvas";
import {createHash} from "node:crypto";
import {mkdir, readFile, stat, writeFile} from "node:fs/promises";
import path from "node:path";
import {afterEach, describe, expect, it, vi} from "vitest";
import {hashPlanningBundle} from "../core";
import {cleanupRoots, makeBundleV2, makeProject, makeRoot} from "../test-fixtures";
import {ImageGenerationService, type ImageRequestAdapter} from "./image-generation-service";
import {ProjectStore} from "./project-store";
import {ReferenceAssetService} from "./reference-asset-service";
import {RevisionService} from "./revision-service";
import {RunStore} from "./run-store";

afterEach(cleanupRoots);

const png = async (color: string) => {
  const canvas = createCanvas(1920, 1080);
  const context = canvas.getContext("2d");
  context.fillStyle = color;
  context.fillRect(0, 0, 1920, 1080);
  return Buffer.from(await canvas.encode("png"));
};

const modelId = "google/gemini-3.1-flash-lite-image";
const availableModel = {
  modelId,
  label: "Gemini 3.1 Flash Lite Image",
  availability: "available" as const,
  supportsTextInput: true,
  supportsImageReferences: true,
  supportsImageOutput: true,
  catalogCheckedAt: "2026-07-24T00:00:00.000Z",
};

const setup = async (beatId = "beat-1") => {
  const root = await makeRoot();
  const directory = await makeProject(root, "demo-project", "ingested");
  const projectStore = new ProjectStore({root});
  const planning = makeBundleV2();
  planning.beats[0]!.id = beatId;
  planning.beats[0]!.visualStrategy = "generated-image";
  planning.beats[0]!.assetRequest = {
    prompt: "企业团队在同一张流程图前协作",
    negativePrompt: "可读文字、水印、品牌标志",
    required: false,
    candidates: 2,
  };
  await projectStore.savePlanning("demo-project", planning, null);
  const planningHash = hashPlanningBundle(planning);
  const statePath = path.join(directory, "state.json");
  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.status = "awaiting_preview_approval";
  state.history.push({status: "awaiting_preview_approval", at: "2026-07-23T08:00:00.000Z"});
  await writeFile(statePath, JSON.stringify(state));
  await mkdir(path.join(directory, "public/audio/music"), {recursive: true});
  await mkdir(path.join(directory, "public/audio/narration/final"), {recursive: true});
  await writeFile(path.join(directory, "public/audio/music/ambient.mp3"), "music");
  await writeFile(path.join(directory, "public/audio/narration/final/s01.mp3"), "voice");
  const renderPropsPath = path.join(directory, "render-props.json");
  const renderProps = JSON.parse(await readFile(renderPropsPath, "utf8"));
  renderProps.scenes[0].narrationAsset = "audio/narration/final/s01.mp3";
  renderProps.musicAsset = "audio/music/ambient.mp3";
  await writeFile(renderPropsPath, JSON.stringify(renderProps));
  await writeFile(path.join(directory, "assets.json"), JSON.stringify({
    schemaVersion: 1,
    projectId: "demo-project",
    disclosure: [],
    assets: [
      {kind: "audio", file: "audio/narration/final/s01.mp3", sha256: "a".repeat(64), sceneId: "beat-1"},
      {kind: "audio", file: "audio/music/ambient.mp3", sha256: "b".repeat(64), sceneId: null},
      {kind: "font", file: "fonts/inter.woff2", sha256: "c".repeat(64)},
    ],
  }));
  const runStore = new RunStore({root, clock: () => new Date("2026-07-23T08:00:00.000Z")});
  let referenceAssetIndex = 0;
  const referenceAssets = new ReferenceAssetService({
    root,
    projectStore,
    clock: () => new Date("2026-07-23T08:00:00.000Z"),
    idFactory: () => ["style-main", "style-2", "style-3", "style-4"][referenceAssetIndex++] ?? `style-${referenceAssetIndex}`,
  });
  const revisionService = new RevisionService({root, projectStore, clock: () => new Date("2026-07-23T08:00:00.000Z")});
  return {root, directory, projectStore, planning, planningHash, runStore, referenceAssets, revisionService};
};

describe("ImageGenerationService", () => {
  it("compiles negative prompts and audited references into distinct candidate requests without creating a revision", async () => {
    const context = await setup();
    const reference = await context.referenceAssets.add("demo-project", {
      label: "企业纪实风格",
      kind: "style",
      provenance: "用户上传",
      contents: await png("#334155"),
    });
    const requestImage = vi.fn(async ({references}: Parameters<ImageRequestAdapter>[0]) => ({
      buffer: await png(references.length ? "#2563eb" : "#ef4444"),
      mediaType: "image/png" as const,
      width: 1920 as const,
      height: 1080 as const,
      usage: null,
      attempts: 1,
    }));
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: "google/gemini-3.1-flash-lite-image",
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-1",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const legacy = await service.loadDraft("demo-project", "beat-1");
    const saved = await service.saveDraft("demo-project", {
      ...legacy.draft,
      referenceAssetIds: [reference.assetId],
      negativePrompt: "可读文字、水印、低清晰度",
    });

    const operation = await service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: saved.draftHash,
      referenceHashes: [{assetId: reference.assetId, sha256: reference.sha256}],
    });
    const result = await operation.completion;

    expect(result.candidates).toHaveLength(2);
    expect(new Set(result.candidates.map((candidate) => candidate.requestHash)).size).toBe(2);
    expect(requestImage).toHaveBeenCalledTimes(2);
    expect(requestImage.mock.calls[0]![0].model).toBe(modelId);
    expect(requestImage.mock.calls[0]![0].prompt).toContain("禁止项：可读文字、水印、低清晰度");
    expect(requestImage.mock.calls[0]![0].references[0]).toMatchObject({assetId: "style-main", mediaType: "image/png"});
    await expect(stat(path.join(context.root, "video-projects/demo-project-r2"))).rejects.toMatchObject({code: "ENOENT"});
    await expect(readFile(path.join(context.directory, "runs/image-run-1/artifacts/image-generation/resolved-request.json"), "utf8")).resolves.toContain(reference.sha256);
  });

  it("records an unavailable provider as a reviewable fallback without creating an empty revision", async () => {
    const context = await setup();
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: "google/gemini-3.1-flash-lite-image",
      apiKey: "test-key",
      requestImage: async () => { throw new Error("Image HTTP 403: model unavailable in this region."); },
      idFactory: () => "image-run-403",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");
    const operation = await service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    });

    const result = await operation.completion;

    expect(result).toMatchObject({candidates: [], fallbackRequired: true});
    expect(result.warnings.every((warning) => warning.code === "IMAGE_PROVIDER_FORBIDDEN")).toBe(true);
    await expect(context.runStore.get("demo-project", "image-run-403")).resolves.toMatchObject({
      status: "failed",
      currentStage: "generate",
      error: {code: "IMAGE_PROVIDER_FORBIDDEN"},
      stages: expect.arrayContaining([expect.objectContaining({id: "generate", status: "failed", completedAt: "2026-07-23T08:00:00.000Z"})]),
    });
    await expect(stat(path.join(context.root, "video-projects/demo-project-r2"))).rejects.toMatchObject({code: "ENOENT"});
  });

  it("marks the Run failed when worker infrastructure throws and preserves the completion error", async () => {
    const context = await setup();
    const infrastructureError = new Error("run update storage failed");
    let failNextUpdate = true;
    const runStore = {
      create: context.runStore.create.bind(context.runStore),
      get: context.runStore.get.bind(context.runStore),
      update: vi.fn(async (...args: Parameters<RunStore["update"]>) => {
        if (failNextUpdate) {
          failNextUpdate = false;
          throw infrastructureError;
        }
        return context.runStore.update(...args);
      }),
    } as unknown as RunStore;
    const requestImage = vi.fn();
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore,
      model: modelId,
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-worker-failure",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");
    const operation = await service.start("demo-project", {modelId, beatId: "beat-1", planningHash: context.planningHash, draftHash: loaded.draftHash, referenceHashes: []});

    await expect(operation.completion).rejects.toBe(infrastructureError);

    expect(requestImage).not.toHaveBeenCalled();
    await expect(context.runStore.get("demo-project", operation.runId)).resolves.toMatchObject({
      status: "failed",
      currentStage: "worker",
      error: {code: "IMAGE_GENERATION_WORKER_FAILED", message: "图片生成任务意外终止。"},
    });
    expect((await context.runStore.get("demo-project", operation.runId)).stages.some((stage) => stage.status === "running")).toBe(false);
  });

  it("keeps three candidate IDs and files unique for the longest legal Beat ID", async () => {
    const beatId = "b".repeat(64);
    const context = await setup(beatId);
    const generated = await png("#854d0e");
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: modelId,
      apiKey: "test-key",
      requestImage: async () => ({buffer: generated, mediaType: "image/png", width: 1920, height: 1080}),
      idFactory: () => "r".repeat(80),
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", beatId);
    const saved = await service.saveDraft("demo-project", {...loaded.draft, candidates: 3});
    const operation = await service.start("demo-project", {modelId, beatId, planningHash: context.planningHash, draftHash: saved.draftHash, referenceHashes: []});

    const result = await operation.completion;

    expect(new Set(result.candidates.map((candidate) => candidate.candidateId)).size).toBe(3);
    expect(new Set(result.candidates.map((candidate) => candidate.file)).size).toBe(3);
    expect(result.candidates.map((candidate) => candidate.candidateId)).toEqual(expect.arrayContaining([
      expect.stringMatching(/-c1$/u),
      expect.stringMatching(/-c2$/u),
      expect.stringMatching(/-c3$/u),
    ]));
    expect(result.candidates.every((candidate) => candidate.candidateId.length <= 80)).toBe(true);
  });

  it("applies one staged candidate through exactly one asset-ready revision while preserving audio and font ledger entries", async () => {
    const context = await setup();
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: "google/gemini-3.1-flash-lite-image",
      apiKey: "test-key",
      requestImage: async () => ({buffer: await png("#0f766e"), mediaType: "image/png", width: 1920, height: 1080, usage: null, attempts: 1}),
      idFactory: () => "image-run-apply",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");
    const operation = await service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    });
    const result = await operation.completion;

    const applied = await service.apply("demo-project", "image-run-apply", {
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      candidateId: result.candidates[0]!.candidateId,
    });

    expect(applied).toMatchObject({projectId: "demo-project-r2", revisionOf: "demo-project", beatId: "beat-1", fallback: false});
    const target = path.join(context.root, "video-projects/demo-project-r2");
    await expect(readFile(path.join(target, "state.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({status: "assets_ready"});
    const targetProps = JSON.parse(await readFile(path.join(target, "render-props.json"), "utf8"));
    expect(targetProps.musicAsset).toBe("audio/music/ambient.mp3");
    expect(targetProps.scenes.find((scene: {id: string}) => scene.id === "beat-1")).toMatchObject({
      narrationAsset: "audio/narration/final/s01.mp3",
      imageAsset: "images/beat-1.png",
    });
    const ledger = JSON.parse(await readFile(path.join(target, "assets.json"), "utf8"));
    expect(ledger.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({kind: "audio", file: "audio/narration/final/s01.mp3"}),
      expect.objectContaining({kind: "audio", file: "audio/music/ambient.mp3"}),
      expect.objectContaining({kind: "font", file: "fonts/inter.woff2"}),
      expect.objectContaining({kind: "image", file: "images/beat-1.png", sceneId: "beat-1"}),
    ]));
    await expect(stat(path.join(context.root, "video-projects/demo-project-r3"))).rejects.toMatchObject({code: "ENOENT"});
  });

  it("requires an explicit fallback reason before creating an infographic fallback revision", async () => {
    const context = await setup();
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: "google/gemini-3.1-flash-lite-image",
      apiKey: "test-key",
      requestImage: async () => { throw new Error("Image HTTP 403: unavailable."); },
      idFactory: () => "image-run-fallback",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");
    const operation = await service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    });
    await operation.completion;

    await expect(service.apply("demo-project", "image-run-fallback", {
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      acceptFallback: true,
      fallbackReason: "",
    })).rejects.toMatchObject({code: "FALLBACK_REASON_REQUIRED"});

    const applied = await service.apply("demo-project", "image-run-fallback", {
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      acceptFallback: true,
      fallbackReason: "区域限制，人工确认使用原生信息图。",
    });
    expect(applied).toMatchObject({projectId: "demo-project-r2", fallback: true});
    await expect(readFile(path.join(context.root, "video-projects/demo-project-r2/image-generation-application.json"), "utf8")).resolves.toContain("区域限制");
  });

  it("resolves the previous selected image into a continuity request and confirmation hash set", async () => {
    const context = await setup();
    const previous = await png("#7c3aed");
    await writeFile(path.join(context.directory, "public/images/beat-1.png"), previous);
    context.planning.beats[1]!.visualStrategy = "generated-image";
    context.planning.beats[1]!.assetRequest = {prompt: "延续上一镜头的企业团队", required: false, candidates: 1};
    const statePath = path.join(context.directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "ingested";
    await writeFile(statePath, JSON.stringify(state));
    await context.projectStore.savePlanning("demo-project", context.planning, context.planningHash);
    const propsPath = path.join(context.directory, "render-props.json");
    const props = JSON.parse(await readFile(propsPath, "utf8"));
    props.scenes[0].imageAsset = "images/beat-1.png";
    await writeFile(propsPath, JSON.stringify(props));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const planningHash = hashPlanningBundle(context.planning);
    const requestImage = vi.fn(async (input: Parameters<ImageRequestAdapter>[0]) => { void input; return {buffer: await png("#0891b2"), mediaType: "image/png" as const, width: 1920 as const, height: 1080 as const}; });
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: modelId,
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-continuity",
    });
    const legacy = await service.loadDraft("demo-project", "beat-2");
    const saved = await service.saveDraft("demo-project", {...legacy.draft, mode: "continuity", neighborPolicy: "previous"});
    const inspected = await service.inspectDraft("demo-project", "beat-2");
    const neighborHash = sha256ForTest(previous);

    expect(inspected.references).toEqual([expect.objectContaining({assetId: "neighbor-beat-1", sha256: neighborHash})]);
    const operation = await service.start("demo-project", {modelId, beatId: "beat-2", planningHash, draftHash: saved.draftHash, referenceHashes: [{assetId: "neighbor-beat-1", sha256: neighborHash}]});
    await operation.completion;
    expect(requestImage).toHaveBeenCalled();
    expect(requestImage.mock.calls.at(0)![0].references[0]).toMatchObject({assetId: "neighbor-beat-1", sha256: neighborHash});
  });

  it("prioritizes continuity context before explicit references within the four-image cap", async () => {
    const context = await setup();
    await Promise.all([
      writeFile(path.join(context.directory, "public/images/beat-1.png"), await png("#7c3aed")),
      writeFile(path.join(context.directory, "public/images/beat-3.png"), await png("#0891b2")),
    ]);
    const explicitAssets = [];
    for (const color of ["#334155", "#475569", "#64748b", "#94a3b8"]) {
      explicitAssets.push(await context.referenceAssets.add("demo-project", {
        label: `显式参考 ${explicitAssets.length + 1}`,
        kind: "style",
        provenance: "用户上传",
        contents: await png(color),
      }));
    }
    context.planning.beats[1]!.visualStrategy = "generated-image";
    context.planning.beats[1]!.assetRequest = {prompt: "延续相邻镜头的企业团队", required: false, candidates: 1};
    const statePath = path.join(context.directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "ingested";
    await writeFile(statePath, JSON.stringify(state));
    await context.projectStore.savePlanning("demo-project", context.planning, context.planningHash);
    const propsPath = path.join(context.directory, "render-props.json");
    const props = JSON.parse(await readFile(propsPath, "utf8"));
    props.scenes[0].imageAsset = "images/beat-1.png";
    props.scenes[2].imageAsset = "images/beat-3.png";
    await writeFile(propsPath, JSON.stringify(props));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: modelId,
      apiKey: "test-key",
      requestImage: async () => ({buffer: await png("#0369a1"), mediaType: "image/png", width: 1920, height: 1080}),
    });
    const legacy = await service.loadDraft("demo-project", "beat-2");
    await service.saveDraft("demo-project", {
      ...legacy.draft,
      mode: "continuity",
      neighborPolicy: "both",
      referenceAssetIds: explicitAssets.map((asset) => asset.assetId),
    });

    const inspected = await service.inspectDraft("demo-project", "beat-2");

    expect(inspected.references.map((reference) => reference.assetId)).toEqual([
      "neighbor-beat-1",
      "neighbor-beat-3",
      "style-main",
      "style-2",
    ]);
    expect(inspected.resolvedRequests[0]!.referenceAssets.map((reference) => reference.assetId)).toEqual([
      "neighbor-beat-1",
      "neighbor-beat-3",
      "style-main",
      "style-2",
    ]);
  });

  it("validates the selected model before Run creation and routes that exact ID without fallback", async () => {
    const context = await setup();
    const requestImage = vi.fn(async (input: Parameters<ImageRequestAdapter>[0]) => {
      void input;
      return {buffer: await png("#0369a1"), mediaType: "image/png" as const, width: 1920, height: 1080};
    });
    const requireAvailable = vi.fn(async () => availableModel);
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      model: "legacy/fixed-model",
      modelCatalog: {requireAvailable},
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-selected",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");

    const operation = await service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    });
    await operation.completion;

    expect(requireAvailable).toHaveBeenCalledWith(modelId, {hasReferences: false});
    expect(requestImage).toHaveBeenCalledTimes(2);
    expect(requestImage.mock.calls.every(([input]) => input.model === modelId)).toBe(true);
    await expect(context.runStore.get("demo-project", "image-run-selected")).resolves.toMatchObject({model: modelId});
  });

  it("previews the selected model with the same prompts and request hashes used by start", async () => {
    const context = await setup();
    const alternateModelId = "test/alternate-image";
    const requestImage = vi.fn(async (input: Parameters<ImageRequestAdapter>[0]) => {
      void input;
      return {buffer: await png("#166534"), mediaType: "image/png" as const, width: 1920, height: 1080};
    });
    const requireAvailable = vi.fn(async (selectedModelId: string) => ({...availableModel, modelId: selectedModelId, label: selectedModelId}));
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      modelCatalog: {requireAvailable},
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-preview-model",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");

    const preview = await service.inspectDraft("demo-project", "beat-1", alternateModelId);
    const operation = await service.start("demo-project", {
      modelId: alternateModelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    });
    const result = await operation.completion;

    expect(preview.model).toBe(alternateModelId);
    expect(preview.resolvedRequests.every((request) => request.model === alternateModelId)).toBe(true);
    expect(result.candidates.map((candidate) => candidate.requestHash)).toEqual(preview.resolvedRequests.map((request) => request.requestHash));
    expect(requestImage.mock.calls.map(([input]) => input.prompt)).toEqual(preview.resolvedRequests.map((request) => request.resolvedPrompt));
    expect(requireAvailable).toHaveBeenCalledWith(alternateModelId, {hasReferences: false});
  });

  it("rejects an unknown model before creating a Run or invoking the provider", async () => {
    const context = await setup();
    const requestImage = vi.fn();
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      modelCatalog: {requireAvailable: async () => { throw Object.assign(new Error("目录状态未知"), {code: "IMAGE_MODEL_AVAILABILITY_UNKNOWN"}); }},
      apiKey: "test-key",
      requestImage,
      idFactory: () => "image-run-must-not-exist",
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");

    await expect(service.start("demo-project", {
      modelId,
      beatId: "beat-1",
      planningHash: context.planningHash,
      draftHash: loaded.draftHash,
      referenceHashes: [],
    })).rejects.toMatchObject({code: "IMAGE_MODEL_AVAILABILITY_UNKNOWN"});
    expect(requestImage).not.toHaveBeenCalled();
    await expect(context.runStore.get("demo-project", "image-run-must-not-exist")).rejects.toMatchObject({code: "ENOENT"});
  });

  it.each([
    [401, "IMAGE_PROVIDER_UNAUTHORIZED"],
    [403, "IMAGE_PROVIDER_FORBIDDEN"],
    [429, "IMAGE_PROVIDER_RATE_LIMITED"],
    [500, "IMAGE_PROVIDER_SERVER_ERROR"],
  ] as const)("classifies provider HTTP %i without trying another model", async (status, expectedCode) => {
    const context = await setup();
    const requestImage = vi.fn(async (input: Parameters<ImageRequestAdapter>[0]) => {
      void input;
      throw new Error(`Image HTTP ${status}: provider failure.`);
    });
    const service = new ImageGenerationService({
      root: context.root,
      projectStore: context.projectStore,
      referenceAssetService: context.referenceAssets,
      revisionService: context.revisionService,
      runStore: context.runStore,
      modelCatalog: {requireAvailable: async () => availableModel},
      apiKey: "test-key",
      requestImage,
      idFactory: () => `image-run-http-${status}`,
      clock: () => new Date("2026-07-23T08:00:00.000Z"),
    });
    const loaded = await service.loadDraft("demo-project", "beat-1");
    const operation = await service.start("demo-project", {modelId, beatId: "beat-1", planningHash: context.planningHash, draftHash: loaded.draftHash, referenceHashes: []});

    const result = await operation.completion;

    expect(result.warnings.every((warning) => warning.code === expectedCode)).toBe(true);
    expect(requestImage).toHaveBeenCalledTimes(2);
    expect(new Set(requestImage.mock.calls.map(([input]) => input.model))).toEqual(new Set([modelId]));
  });
});

const sha256ForTest = (value: Buffer) => createHash("sha256").update(value).digest("hex");
