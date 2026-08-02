import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {createCanvas} from "@napi-rs/canvas";
import { createWorkbenchApp, type ProjectCreator } from "./app";
import { ConfirmationTokenStore } from "./core/confirmation";
import type { JobRecord } from "./services/job-manager";
import type { RevisionResult } from "./services/revision-service";
import { PiAgentError } from "./services/pi-agent";
import { cleanupRoots, makeBundle, makeBundleV2, makeProject, makeRoot } from "./test-fixtures";
import { ProjectStore } from "./services/project-store";
import { RunStore } from "./services/run-store";
import { createDefaultDirectorSpec } from "../src/ResearchVideo/director";
import {createDirectorSpecV2} from "../src/ResearchVideo/director-v2";
import { hashPlanningBundle } from "./core";
import {ReferenceAssetService} from "./services/reference-asset-service";
import {ImageGenerationService, ImageGenerationServiceError} from "./services/image-generation-service";
import {RevisionService} from "./services/revision-service";
import {OpenRouterImageModelCatalog} from "./services/openrouter-image-model-catalog";

const apps: Array<ReturnType<typeof createWorkbenchApp>> = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  await cleanupRoots();
});

const multipartBody = (
  fields: Record<string, string>,
  files: Array<{ name?: string; filename: string; type: string; contents: string | Buffer }>,
) => {
  const boundary = "----workbench-test-boundary";
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const file of files) {
    chunks.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name ?? "file"}"; filename="${file.filename}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ));
    chunks.push(typeof file.contents === "string" ? Buffer.from(file.contents) : file.contents);
    chunks.push(Buffer.from("\r\n"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
};

describe("workbench Fastify app", () => {
  it.each([
    ["IMAGE_PROVIDER_UNAUTHORIZED", 401],
    ["IMAGE_PROVIDER_FORBIDDEN", 403],
    ["IMAGE_PROVIDER_RATE_LIMITED", 429],
    ["IMAGE_PROVIDER_SERVER_ERROR", 502],
  ] as const)("maps %s to HTTP %i", async (code, statusCode) => {
    const root = await makeRoot();
    const imageGenerationService = {
      inspectDraft: async () => { throw new ImageGenerationServiceError(code, "provider failure"); },
    } as unknown as ImageGenerationService;
    const app = createWorkbenchApp({root, imageGenerationService});
    apps.push(app);

    const response = await app.inject({method: "GET", url: "/api/projects/demo-project/image-generation-drafts/beat-1"});

    expect(response.statusCode).toBe(statusCode);
    expect(response.json()).toMatchObject({error: {code}});
  });

  it("stages reference-driven image candidates and creates a revision only after confirmed application", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "demo-project", "ingested");
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats[0]!.visualStrategy = "generated-image";
    planning.beats[0]!.assetRequest = {prompt: "企业团队协作", negativePrompt: "水印", required: false, candidates: 2};
    await projects.savePlanning("demo-project", planning, null);
    const planningHash = hashPlanningBundle(planning);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    await writeFile(path.join(directory, "assets.json"), JSON.stringify({schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []}));
    const runs = new RunStore({root});
    const references = new ReferenceAssetService({root, projectStore: projects, idFactory: () => "style-main"});
    const revisions = new RevisionService({root, projectStore: projects});
    const generated = createCanvas(1920, 1080);
    generated.getContext("2d").fillRect(0, 0, 1920, 1080);
    const generatedPng = Buffer.from(await generated.encode("png"));
    const defaultModelId = "google/gemini-3.1-flash-lite-image";
    const modelId = "test/alternate-image";
    const fetchCatalog = vi.fn(async () => ({data: [{
      id: defaultModelId,
      name: "Gemini 3.1 Flash Lite Image",
      architecture: {input_modalities: ["text", "image"], output_modalities: ["text", "image"]},
    }, {
      id: modelId,
      name: "Alternate Image",
      architecture: {input_modalities: ["text", "image"], output_modalities: ["image"]},
    }]}));
    const imageModelCatalog = new OpenRouterImageModelCatalog({
      configuredModelIds: [defaultModelId, modelId, "openai/gpt-image-2"],
      fetchCatalog,
      clock: () => new Date("2026-07-24T00:00:00.000Z"),
    });
    const images = new ImageGenerationService({
      root,
      projectStore: projects,
      referenceAssetService: references,
      revisionService: revisions,
      runStore: runs,
      modelCatalog: imageModelCatalog,
      apiKey: "test-key",
      idFactory: () => "image-run-api",
      requestImage: async () => ({buffer: generatedPng, mediaType: "image/png", width: 1920, height: 1080}),
    });
    const app = createWorkbenchApp({root, projectStore: projects, runStore: runs, revisionService: revisions, referenceAssetService: references, imageGenerationService: images, imageModelCatalog});
    apps.push(app);

    const modelCatalog = await app.inject({method: "GET", url: "/api/image-models"});
    expect(modelCatalog.statusCode).toBe(200);
    expect(modelCatalog.json().models).toEqual([
      expect.objectContaining({modelId: defaultModelId, availability: "available", supportsTextInput: true, supportsImageReferences: true, supportsImageOutput: true}),
      expect.objectContaining({modelId, availability: "available", supportsTextInput: true, supportsImageReferences: true, supportsImageOutput: true}),
      expect.objectContaining({modelId: "openai/gpt-image-2", availability: "unavailable", unavailableReason: "OpenRouter 当前未提供"}),
    ]);
    await app.inject({method: "GET", url: "/api/image-models"});
    expect(fetchCatalog).toHaveBeenCalledTimes(1);

    const referenceCanvas = createCanvas(1280, 720);
    referenceCanvas.getContext("2d").fillRect(0, 0, 1280, 720);
    const upload = multipartBody(
      {label: "风格参考", kind: "style", provenance: "用户上传"},
      [{filename: "style.png", type: "image/png", contents: Buffer.from(await referenceCanvas.encode("png"))}],
    );
    const added = await app.inject({method: "POST", url: "/api/projects/demo-project/reference-assets", ...upload});
    expect(added.statusCode, added.body).toBe(201);
    expect(added.json()).toMatchObject({assetId: "style-main", label: "风格参考"});
    const listed = await app.inject({method: "GET", url: "/api/projects/demo-project/reference-assets"});
    expect(listed.json().assets).toHaveLength(1);

    const initialDraft = await app.inject({method: "GET", url: "/api/projects/demo-project/image-generation-drafts/beat-1"});
    expect(initialDraft.statusCode).toBe(200);
    const draft = {...initialDraft.json().draft, referenceAssetIds: ["style-main"], negativePrompt: "水印、可读文字"};
    const savedDraft = await app.inject({method: "PUT", url: "/api/projects/demo-project/image-generation-drafts/beat-1", payload: draft});
    expect(savedDraft.statusCode).toBe(200);
    const selectedPreview = await app.inject({method: "GET", url: `/api/projects/demo-project/image-generation-drafts/beat-1?modelId=${encodeURIComponent(modelId)}`});
    expect(selectedPreview.statusCode).toBe(200);
    expect(selectedPreview.json()).toMatchObject({model: modelId, resolvedRequests: expect.arrayContaining([expect.objectContaining({model: modelId})])});

    const referenceHashes = [{assetId: "style-main", sha256: added.json().sha256}];
    const generationConfirmation = await app.inject({method: "POST", url: "/api/projects/demo-project/image-generation-confirmations", payload: {
      action: "generate-image-candidates", modelId, beatId: "beat-1", planningHash, draftHash: savedDraft.json().draftHash, referenceHashes,
    }});
    expect(generationConfirmation.statusCode).toBe(201);
    const wrongModel = await app.inject({method: "POST", url: "/api/projects/demo-project/image-generation-runs", payload: {
      modelId: "openai/gpt-image-2", beatId: "beat-1", planningHash, draftHash: savedDraft.json().draftHash, referenceHashes, confirmationToken: generationConfirmation.json().token,
    }});
    expect(wrongModel.statusCode).toBe(400);
    expect(wrongModel.json()).toMatchObject({error: {code: "CONFIRMATION_INVALID"}});
    const started = await app.inject({method: "POST", url: "/api/projects/demo-project/image-generation-runs", payload: {
      modelId, beatId: "beat-1", planningHash, draftHash: savedDraft.json().draftHash, referenceHashes, confirmationToken: generationConfirmation.json().token,
    }});
    expect(started.statusCode).toBe(202);
    expect(started.json()).toMatchObject({accepted: true, runId: "image-run-api"});
    await vi.waitFor(async () => expect((await runs.get("demo-project", "image-run-api")).status).toBe("completed"));
    await expect(readFile(path.join(root, "video-projects/demo-project-r2/project.json"))).rejects.toMatchObject({code: "ENOENT"});
    const result = await images.result("demo-project", "image-run-api");
    expect(result.candidates.map((candidate) => candidate.requestHash)).toEqual(selectedPreview.json().resolvedRequests.map((request: {requestHash: string}) => request.requestHash));

    const applyConfirmation = await app.inject({method: "POST", url: "/api/projects/demo-project/image-generation-confirmations", payload: {
      action: "apply-image-candidate", runId: "image-run-api", planningHash, draftHash: savedDraft.json().draftHash, candidateId: result.candidates[0]!.candidateId,
    }});
    expect(applyConfirmation.statusCode).toBe(201);
    const applied = await app.inject({method: "POST", url: "/api/projects/demo-project/image-generation-runs/image-run-api/apply", payload: {
      planningHash, draftHash: savedDraft.json().draftHash, candidateId: result.candidates[0]!.candidateId, confirmationToken: applyConfirmation.json().token,
    }});
    expect(applied.statusCode).toBe(201);
    expect(applied.json()).toMatchObject({projectId: "demo-project-r2", fallback: false});
  });
  it("returns compatible explainable shot recipe candidates for one Beat", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"},{title:"C",body:"c"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await projects.savePlanning("demo-project", planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await projects.saveDirector("demo-project", director, planningHash);
    const app = createWorkbenchApp({root, projectStore: projects});
    apps.push(app);
    const response = await app.inject({method: "GET", url: "/api/projects/demo-project/shot-recipes?beatId=beat-2"});
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({beatId: "beat-2", registryVersion: director.registryVersion, currentRecipeId: director.beats[1].recipe.recipeId});
    expect(response.json().candidates).toHaveLength(2);
    expect(new Set(response.json().candidates.map((candidate: {family: string}) => candidate.family)).size).toBe(2);
    const beatPreview = await app.inject({method: "POST", url: "/api/projects/demo-project/review-draft/preview-beat", payload: {beatId: "beat-2", basePlanningHash: planningHash, baseDirectorHash: hashPlanningBundle(director)}});
    expect(beatPreview.statusCode).toBe(200);
    expect(beatPreview.json()).toMatchObject({
      schemaVersion: 1,
      projectId: "demo-project",
      beatId: "beat-2",
      status: "ready",
      mediaPath: "outputs/preview.mp4",
      fixtureId: expect.stringMatching(/-v1$/u),
      frameRange: {startFrame: expect.any(Number), endFrame: expect.any(Number), fps: 30},
      cacheKey: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    const missing = await app.inject({method: "GET", url: "/api/projects/demo-project/shot-recipes?beatId=missing"});
    expect(missing.statusCode).toBe(400);
  });
  it("serves DirectorSpec and applies a validated review draft through a new revision", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    await projects.savePlanning("demo-project", planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDefaultDirectorSpec(planning, planningHash);
    await projects.saveDirector("demo-project", director, planningHash);
    const directorHash = hashPlanningBundle(director);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    await writeFile(path.join(directory, "assets.json"), JSON.stringify({schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []}));
    const app = createWorkbenchApp({root, projectStore: projects});
    apps.push(app);

    const directorResponse = await app.inject({method: "GET", url: "/api/projects/demo-project/director"});
    expect(directorResponse.statusCode).toBe(200);
    expect(directorResponse.json()).toMatchObject({projectId: "demo-project", planningHash});
    const workspace = await app.inject({method: "GET", url: "/api/projects/demo-project/review-workspace"});
    expect(workspace.statusCode).toBe(200);
    expect(workspace.json()).toMatchObject({projectId: "demo-project", planningHash, directorHash, continuityPlan: null, continuityHash: null});

    const changedDirector = structuredClone(director);
    changedDirector.beats[0].motionCues[1].intensity = 0.95;
    const draft = {
      schemaVersion: 1,
      projectId: "demo-project",
      basePlanningHash: planningHash,
      baseDirectorHash: directorHash,
      createdAt: "2026-07-21T00:00:00.000Z",
      updatedAt: "2026-07-21T00:00:01.000Z",
      planningBundle: planning,
      directorSpec: changedDirector,
    };
    const saved = await app.inject({method: "PUT", url: "/api/projects/demo-project/review-draft", payload: draft});
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({diff: {changeKind: "director-only", targetStatus: "assets_ready"}});
    const validated = await app.inject({method: "POST", url: "/api/projects/demo-project/review-draft/validate", payload: draft});
    expect(validated.statusCode).toBe(200);
    const applied = await app.inject({method: "POST", url: "/api/projects/demo-project/review-draft/apply"});
    expect(applied.statusCode).toBe(201);
    expect(applied.json()).toMatchObject({projectId: "demo-project-r2", diff: {changeKind: "director-only"}});
  });
  it("serves the production SPA without masking unknown API routes", async () => {
    const root = await makeRoot();
    const spaDirectory = path.join(root, "dist/workbench");
    await mkdir(path.join(spaDirectory, "assets"), { recursive: true });
    await writeFile(path.join(spaDirectory, "index.html"), '<div id="root">workbench</div>');
    await writeFile(path.join(spaDirectory, "assets/app.js"), "window.workbench = true;");
    const app = createWorkbenchApp({
      root,
      spaDirectory,
    });
    apps.push(app);

    const index = await app.inject({ method: "GET", url: "/" });
    expect(index.statusCode).toBe(200);
    expect(index.headers["content-type"]).toContain("text/html");
    expect(index.headers["cache-control"]).toBe("no-store");
    expect(index.body).toContain("workbench");
    const asset = await app.inject({ method: "GET", url: "/assets/app.js" });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect(asset.body).toContain("window.workbench");
    const fallback = await app.inject({ method: "GET", url: "/projects/demo-project" });
    expect(fallback.statusCode).toBe(200);
    expect(fallback.body).toContain("workbench");
    const missingApi = await app.inject({ method: "GET", url: "/api/not-found" });
    expect(missingApi.statusCode).toBe(404);
    expect(missingApi.headers["content-type"]).toContain("application/json");
  });

  it("selects an allowlisted image candidate and invalidates the previous preview", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "demo-project", "awaiting_preview_approval");
    await mkdir(path.join(directory, "public/images/candidates"), {recursive: true});
    await writeFile(path.join(directory, "public/images/candidates/beat-1-c2.png"), "candidate-two");
    await writeFile(path.join(directory, "public/images/beat-1.png"), "candidate-one");
    await writeFile(path.join(directory, "assets.json"), JSON.stringify({schemaVersion: 1, projectId: "demo-project", imageGeneration: {candidates: [
      {candidateId: "beat-1-c1", beatId: "beat-1", file: "images/candidates/beat-1-c1.png", selected: true},
      {candidateId: "beat-1-c2", beatId: "beat-1", file: "images/candidates/beat-1-c2.png", selected: false},
    ]}, assets: [], disclosure: []}));
    await writeFile(path.join(directory, "outputs/qc.md"), "old-qc");
    const app = createWorkbenchApp({root});
    apps.push(app);

    const response = await app.inject({method: "POST", url: "/api/projects/demo-project/image-candidates/beat-1-c2/select"});

    expect(response.statusCode).toBe(200);
    await expect(readFile(path.join(directory, "public/images/beat-1.png"), "utf8")).resolves.toBe("candidate-two");
    await expect(readFile(path.join(directory, "state.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({status: "assets_ready"});
    await expect(readFile(path.join(directory, "outputs/preview.mp4"))).rejects.toMatchObject({code: "ENOENT"});
  });
  it("lists traceable runs and serves immutable run artifacts", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const runs = new RunStore({ root });
    await runs.create({ runId: "run-1", projectId: "demo-project", kind: "preview", inputHash: "a".repeat(64), recoveryAction: "preview" });
    await runs.snapshotArtifact("demo-project", "run-1", { artifactId: "preview", label: "预览", kind: "video", sourcePath: path.join(directory, "outputs/preview.mp4"), fileName: "preview.mp4" });
    const app = createWorkbenchApp({ root, runStore: runs });
    apps.push(app);

    const list = await app.inject({ method: "GET", url: "/api/projects/demo-project/runs?limit=20" });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ runs: [{ runId: "run-1", kind: "preview" }] });
    const detail = await app.inject({ method: "GET", url: "/api/projects/demo-project/runs/run-1" });
    expect(detail.json()).toMatchObject({ runId: "run-1" });
    const media = await app.inject({ method: "GET", url: "/api/projects/demo-project/runs/run-1/artifacts/preview" });
    expect(media.statusCode).toBe(200);
    expect(media.headers["content-type"]).toBe("video/mp4");
    expect(media.body).toBe("video");
    const traversal = await app.inject({ method: "GET", url: "/api/projects/demo-project/runs/%2E%2E/artifacts/preview" });
    expect(traversal.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("serves only the recorded original PDF inline and as a download", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    await mkdir(path.join(directory, "source"), { recursive: true });
    await writeFile(path.join(directory, "source/original.pdf"), "%PDF-1.7 original");
    const projectPath = path.join(directory, "project.json");
    const project = JSON.parse(await readFile(projectPath, "utf8"));
    project.source = { file: "source/original.pdf", format: "pdf", sha256: "a".repeat(64) };
    await writeFile(projectPath, JSON.stringify(project));
    const app = createWorkbenchApp({ root });
    apps.push(app);

    const inline = await app.inject({ method: "GET", url: "/api/projects/demo-project/source/original" });
    expect(inline.statusCode).toBe(200);
    expect(inline.headers["content-type"]).toBe("application/pdf");
    expect(inline.headers["content-disposition"]).toMatch(/^inline;/u);
    const head = await app.inject({ method: "HEAD", url: "/api/projects/demo-project/source/original" });
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe("");
    const download = await app.inject({ method: "GET", url: "/api/projects/demo-project/source/original?download=1" });
    expect(download.headers["content-disposition"]).toMatch(/^attachment;/u);
  });

  it("reports safe health data and lists and loads projects", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const injectedHealth = {
      piConfigured: true,
      model: "test-model",
      apiKey: "must-not-leak",
      nested: { token: "also-secret" },
    };
    const app = createWorkbenchApp({
      root,
      health: injectedHealth,
    });
    apps.push(app);

    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.json()).toMatchObject({
      piConfigured: true,
      model: "test-model",
      protocolVersion: 3,
      contractVersion: "2026-07-23.reference-image-workbench-v1",
      buildVersion: "motionkit-local-1.0.0",
      serverInstanceId: expect.stringMatching(/^[a-f0-9-]{36}$/u),
      startedAt: expect.stringMatching(/^2026-|^20/u),
      capabilities: expect.arrayContaining(["design-tuning", "agent-run-recovery"]),
    });
    expect(JSON.stringify(health.json())).not.toMatch(/key|token|secret/i);

    const list = await app.inject({ method: "GET", url: "/api/projects" });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual([
      expect.objectContaining({ projectId: "demo-project", status: "ingested" }),
    ]);

    const detail = await app.inject({ method: "GET", url: "/api/projects/demo-project" });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      summary: { projectId: "demo-project" },
      state: { status: "ingested" },
    });
  });

  it("serves allowlisted artifacts and media and blocks traversal", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const app = createWorkbenchApp({ root });
    apps.push(app);

    const artifact = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/artifacts/brief.json",
    });
    expect(artifact.statusCode).toBe(200);
    expect(artifact.headers["content-type"]).toMatch(/application\/json/);
    expect(artifact.body).toBe("{}");

    const media = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/media/public/images/scene-1.webp",
    });
    expect(media.statusCode).toBe(200);
    expect(media.headers["content-type"]).toBe("image/webp");
    expect(media.rawPayload).toEqual(Buffer.from("image"));

    const traversal = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/media/public/images/%2E%2E/%2E%2E/state.json",
    });
    expect(traversal.statusCode).toBe(400);

    const missingArtifact = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/artifacts/claims.json",
    });
    expect(missingArtifact.statusCode).toBe(404);
    const missingMedia = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/media/public/images/missing.webp",
    });
    expect(missingMedia.statusCode).toBe(404);
  });

  it("serves media byte ranges for browser video playback", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    await writeFile(path.join(directory, "outputs/preview.mp4"), Buffer.from("0123456789"));
    const app = createWorkbenchApp({ root });
    apps.push(app);

    const range = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/media/outputs/preview.mp4",
      headers: { range: "bytes=2-5" },
    });
    expect(range.statusCode).toBe(206);
    expect(range.headers["accept-ranges"]).toBe("bytes");
    expect(range.headers["content-range"]).toBe("bytes 2-5/10");
    expect(range.headers["content-length"]).toBe("4");
    expect(range.rawPayload).toEqual(Buffer.from("2345"));
    const head = await app.inject({
      method: "HEAD",
      url: "/api/projects/demo-project/media/outputs/preview.mp4",
    });
    expect(head.statusCode).toBe(200);
    expect(head.headers["content-length"]).toBe("10");
    expect(head.body).toBe("");

    const invalid = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/media/outputs/preview.mp4",
      headers: { range: "bytes=12-20" },
    });
    expect(invalid.statusCode).toBe(416);
    expect(invalid.headers["content-range"]).toBe("bytes */10");
  });

  it("returns persistent asset build progress for a project", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const app = createWorkbenchApp({ root });
    apps.push(app);
    const build = {
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "a".repeat(64),
      model: "tts-model",
      voice: "Ara",
      stage: "narration",
      status: "running",
      startedAt: "2026-07-19T00:00:00.000Z",
      updatedAt: "2026-07-19T00:00:01.000Z",
      scenes: [{
        sceneId: "scene-1", index: 0, total: 1, title: "Scene 1",
        status: "running", narrationChars: 20, subtitleCount: 1,
        sourceClaimIds: ["claim-1"], attempts: 1,
      }],
      imageFallbacks: [],
    };
    await writeFile(
      path.join(root, "video-projects/demo-project/asset-build.json"),
      JSON.stringify(build),
    );
    const response = await app.inject({
      method: "GET",
      url: "/api/projects/demo-project/assets/status",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(build);
  });

  it("allows URL-validated loopback origins and rejects unsafe origins", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const app = createWorkbenchApp({ root });
    apps.push(app);

    for (const origin of [
      "http://127.0.0.1:9000",
      "https://localhost:12345",
      "http://[::1]:5173",
    ]) {
      const allowed = await app.inject({
        method: "POST",
        url: "/api/projects",
        headers: { origin },
      });
      expect(allowed.statusCode, origin).not.toBe(403);
    }
    for (const origin of [
      "https://attacker.example",
      "ftp://localhost:4178",
      "http://user:password@localhost:4178",
      "not a url",
    ]) {
      const forbidden = await app.inject({
        method: "POST",
        url: "/api/projects",
        headers: { origin },
      });
      expect(forbidden.statusCode, origin).toBe(403);
    }
  });

  it("creates a project from one supported multipart file", async () => {
    const root = await makeRoot();
    const creator = vi.fn<ProjectCreator>(async ({ projectId, inputPath }) => {
      expect(await readFile(inputPath, "utf8")).toBe("A sufficiently detailed research document.");
      const directory = await makeProject(root, projectId);
      return { directory, project: { id: projectId }, state: { status: "ingested" } };
    });
    const app = createWorkbenchApp({ root, projectCreator: creator });
    apps.push(app);
    const upload = multipartBody(
      { projectId: "uploaded-project" },
      [
        {
          filename: "research.md",
          type: "text/markdown",
          contents: "A sufficiently detailed research document.",
        },
      ],
    );

    const response = await app.inject({ method: "POST", url: "/api/projects", ...upload });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      project: { summary: { projectId: "uploaded-project" } },
      event: { type: "project.created", seq: 1 },
    });
    expect(creator).toHaveBeenCalledOnce();
  });

  it("rejects unsupported, oversized, and multiple uploads", async () => {
    const root = await makeRoot();
    const creator = vi.fn<ProjectCreator>();
    const app = createWorkbenchApp({
      root,
      projectCreator: creator,
      uploadLimitBytes: 8,
    });
    apps.push(app);

    const unsupported = await app.inject({
      method: "POST",
      url: "/api/projects",
      ...multipartBody(
        { projectId: "bad-format" },
        [{ filename: "notes.html", type: "text/html", contents: "hello" }],
      ),
    });
    expect(unsupported.statusCode).toBe(415);

    const oversized = await app.inject({
      method: "POST",
      url: "/api/projects",
      ...multipartBody(
        { projectId: "too-large" },
        [{ filename: "notes.txt", type: "text/plain", contents: "123456789" }],
      ),
    });
    expect(oversized.statusCode).toBe(413);

    const multiple = await app.inject({
      method: "POST",
      url: "/api/projects",
      ...multipartBody(
        { projectId: "too-many" },
        [
          { filename: "one.md", type: "text/markdown", contents: "one" },
          { filename: "two.md", type: "text/markdown", contents: "two" },
        ],
      ),
    });
    expect(multiple.statusCode).toBe(413);
    expect(creator).not.toHaveBeenCalled();
  });

  it("validates projectId before invoking the upload creator", async () => {
    const root = await makeRoot();
    const creator = vi.fn<ProjectCreator>();
    const app = createWorkbenchApp({ root, projectCreator: creator });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/api/projects",
      ...multipartBody(
        { projectId: "../escape" },
        [{ filename: "notes.md", type: "text/markdown", contents: "safe content" }],
      ),
    });

    expect(response.statusCode).toBe(400);
    expect(creator).not.toHaveBeenCalled();
  });

  it("writes planning mirrors, emits an event, and maps stale hashes to 409", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const app = createWorkbenchApp({ root });
    apps.push(app);

    const saved = await app.inject({
      method: "PUT",
      url: "/api/projects/demo-project/planning",
      payload: { bundle: makeBundle(), expectedHash: null },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      project: { projectId: "demo-project" },
      event: { type: "bundle.updated", seq: 1 },
    });

    const stale = await app.inject({
      method: "PUT",
      url: "/api/projects/demo-project/planning",
      payload: { bundle: makeBundle(), expectedHash: "0".repeat(64) },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: { code: "HASH_CONFLICT" } });
    const ledger = await readFile(
      path.join(root, "video-projects/demo-project/events.jsonl"),
      "utf8",
    );
    expect(ledger.trim().split("\n")).toHaveLength(1);
  });

  it("binds confirmation tokens to hash/action and consumes them once", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "awaiting_approval");
    const projectStore = new ProjectStore({ root });
    const bundle = makeBundle();
    await projectStore.savePlanning("demo-project", bundle, null);
    const expectedHash = (await projectStore.get("demo-project")).summary.bundleHash!;
    const job: JobRecord = {
      schemaVersion: 1,
      jobId: "job-api-1",
      projectId: "demo-project",
      action: "approve",
      status: "running",
      startedAt: "2026-07-19T05:00:00.000Z",
    };
    const start = vi.fn(async () => job);
    const app = createWorkbenchApp({
      root,
      projectStore,
      confirmationStore: new ConfirmationTokenStore({ clock: () => 0 }),
      jobManager: { start, abort: vi.fn() },
    });
    apps.push(app);

    const confirmation = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/confirmations",
      payload: { action: "approve", expectedHash },
    });
    expect(confirmation.statusCode).toBe(201);
    const { token } = confirmation.json();
    expect(token).toEqual(expect.any(String));
    expect(confirmation.json()).not.toHaveProperty("apiKey");

    const action = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "approve", expectedHash, confirmationToken: token },
    });
    expect(action.statusCode).toBe(202);
    expect(action.json()).toMatchObject({ job });
    expect(start).toHaveBeenCalledWith("demo-project", "approve");

    const reused = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "approve", expectedHash, confirmationToken: token },
    });
    expect(reused.statusCode).toBe(400);
    expect(reused.json()).toMatchObject({ error: { code: "CONFIRMATION_USED" } });
  });

  it("creates a new revision and starts protected image regeneration for selected Beats", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "image-source", "ingested");
    const projectStore = new ProjectStore({root});
    const bundle = makeBundleV2("image-source");
    bundle.beats[0]!.visualStrategy = "generated-image";
    bundle.beats[0]!.assetRequest = {prompt: "真实企业团队，无文字", required: false, candidates: 2};
    bundle.imagePrompts.prompts = [{sceneId: bundle.beats[0]!.id, prompt: bundle.beats[0]!.assetRequest.prompt}];
    await projectStore.savePlanning("image-source", bundle, null);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const expectedHash = hashPlanningBundle(bundle);
    const start = vi.fn(async (projectId: string, action: "regenerate-images"): Promise<JobRecord> => ({
      schemaVersion: 1, jobId: "job-images", projectId, action, status: "running", startedAt: "2026-07-22T00:00:00.000Z",
    }));
    const app = createWorkbenchApp({
      root,
      projectStore,
      confirmationStore: new ConfirmationTokenStore({clock: () => 0}),
      jobManager: {start, abort: vi.fn()},
    });
    apps.push(app);
    const beatIds = [bundle.beats[0]!.id];

    const confirmation = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/confirmations",
      payload: {action: "regenerate-images", expectedHash, beatIds},
    });
    expect(confirmation.statusCode).toBe(201);
    const action = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/actions",
      payload: {action: "regenerate-images", expectedHash, beatIds, confirmationToken: confirmation.json().token},
    });

    expect(action.statusCode).toBe(202);
    expect(action.json()).toMatchObject({revision: {projectId: "image-source-r2", beatIds}, job: {projectId: "image-source-r2", action: "regenerate-images"}});
    expect(start).toHaveBeenCalledWith("image-source-r2", "regenerate-images");
  });

  it("reports stable field errors for invalid image regeneration scopes", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "image-source", "ingested");
    const projectStore = new ProjectStore({root});
    const bundle = makeBundleV2("image-source");
    bundle.beats[0]!.visualStrategy = "generated-image";
    bundle.beats[0]!.assetRequest = {prompt: "scene", required: false, candidates: 2};
    await projectStore.savePlanning("image-source", bundle, null);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const app = createWorkbenchApp({root, projectStore});
    apps.push(app);
    const expectedHash = hashPlanningBundle(bundle);

    const empty = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/confirmations",
      payload: {action: "regenerate-images", expectedHash, beatIds: []},
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toMatchObject({error: {code: "INVALID_BEAT_IDS", message: expect.stringContaining("beatIds")}});

    const emptyAction = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/actions",
      payload: {action: "regenerate-images", expectedHash, beatIds: [], confirmationToken: "opaque-confirmation-token"},
    });
    expect(emptyAction.statusCode).toBe(400);
    expect(emptyAction.json()).toMatchObject({error: {code: "INVALID_BEAT_IDS", message: expect.stringContaining("beatIds")}});

    const unknown = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/confirmations",
      payload: {action: "regenerate-images", expectedHash, beatIds: ["unknown-beat"]},
    });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toMatchObject({error: {code: "UNKNOWN_BEAT", message: expect.stringContaining("unknown-beat")}});

    const noRequest = await app.inject({
      method: "POST",
      url: "/api/projects/image-source/confirmations",
      payload: {action: "regenerate-images", expectedHash, beatIds: [bundle.beats[1]!.id]},
    });
    expect(noRequest.statusCode).toBe(400);
    expect(noRequest.json()).toMatchObject({error: {code: "IMAGE_REQUEST_MISSING", message: expect.stringContaining(bundle.beats[1]!.id)}});
  });

  it("rejects action hash/state/protection errors and aborts only the project job", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "awaiting_approval");
    const projectStore = new ProjectStore({ root });
    const bundle = makeBundle();
    await projectStore.savePlanning("demo-project", bundle, null);
    const expectedHash = (await projectStore.get("demo-project")).summary.bundleHash!;
    const abort = vi.fn(async () => ({ status: "aborted" }));
    const app = createWorkbenchApp({
      root,
      projectStore,
      confirmationStore: new ConfirmationTokenStore({ clock: () => 0 }),
      jobManager: { start: vi.fn(), abort },
    });
    apps.push(app);

    const missingToken = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "approve", expectedHash },
    });
    expect(missingToken.statusCode).toBe(400);
    expect(missingToken.json()).toMatchObject({ error: { code: "CONFIRMATION_REQUIRED" } });

    const stale = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "plan-ready", expectedHash: "0".repeat(64) },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: { code: "HASH_CONFLICT" } });

    const invalidState = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "plan-ready", expectedHash },
    });
    expect(invalidState.statusCode).toBe(409);
    expect(invalidState.json()).toMatchObject({ error: { code: "INVALID_ACTION_STATE" } });

    const aborted = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions/abort",
    });
    expect(aborted.statusCode).toBe(200);
    expect(abort).toHaveBeenCalledWith("demo-project");
  });

  it("protects preview approval and starts the approve-preview action", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "ingested");
    const projectStore = new ProjectStore({ root });
    const bundle = makeBundle();
    await projectStore.savePlanning("demo-project", bundle, null);
    const statePath = path.join(root, "video-projects/demo-project/state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const expectedHash = (await projectStore.get("demo-project")).summary.bundleHash!;
    const job: JobRecord = {
      schemaVersion: 1,
      jobId: "job-preview-approval",
      projectId: "demo-project",
      action: "approve-preview",
      status: "running",
      startedAt: "2026-07-19T05:00:00.000Z",
    };
    const start = vi.fn(async () => job);
    const app = createWorkbenchApp({
      root,
      projectStore,
      confirmationStore: new ConfirmationTokenStore({ clock: () => 0 }),
      jobManager: { start, abort: vi.fn() },
    });
    apps.push(app);

    const missing = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "approve-preview", expectedHash },
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json()).toMatchObject({ error: { code: "PREVIEW_REVIEW_REQUIRED" } });

    const confirmation = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/confirmations",
      payload: { action: "approve-preview", expectedHash },
    });
    expect(confirmation.statusCode).toBe(409);
    expect(confirmation.json()).toMatchObject({error: {code: "PREVIEW_REVIEW_REQUIRED"}});
    const review = await app.inject({
      method: "PUT",
      url: "/api/projects/demo-project/preview-review",
      payload: {
        inputHash: expectedHash,
        beats: bundle.storyboard.scenes.map((scene) => ({beatId: scene.id, status: "passed"})),
      },
    });
    expect(review.statusCode).toBe(200);
    const confirmed = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/confirmations",
      payload: { action: "approve-preview", expectedHash },
    });
    expect(confirmed.statusCode).toBe(201);
    const action = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/actions",
      payload: { action: "approve-preview", expectedHash, confirmationToken: confirmed.json().token },
    });
    expect(action.statusCode).toBe(202);
    expect(start).toHaveBeenCalledWith("demo-project", "approve-preview");
  });

  it("creates revisions through the API and emits a project.revised event", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "awaiting_approval");
    const projectStore = new ProjectStore({ root });
    const bundle = makeBundle();
    await projectStore.savePlanning("demo-project", bundle, null);
    const statePath = path.join(root, "video-projects/demo-project/state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "approved";
    await writeFile(statePath, JSON.stringify(state));
    const expectedHash = (await projectStore.get("demo-project")).summary.bundleHash!;
    const revision: RevisionResult = {
      projectId: "demo-project-r2",
      revision: 2,
      revisionOf: "demo-project",
    };
    const create = vi.fn(async () => revision);
    const app = createWorkbenchApp({
      root,
      projectStore,
      revisionService: { create },
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/revisions",
      payload: { expectedHash },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      revision,
      event: { type: "project.revised" },
    });
    expect(create).toHaveBeenCalledWith("demo-project", expectedHash);
  });

  it("serves agent health/session and accepts bounded message and abort endpoints", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const send = vi.fn(() => ({ runId: "run-1", completion: Promise.resolve() }));
    const abort = vi.fn(async () => ({ aborted: true, runId: "run-1" }));
    const agentManager = {
      health: () => ({ piConfigured: true, model: "test-model" }),
      send,
      abort,
      getSession: async () => ({ messages: [{ role: "user", content: "safe" }], run: null }),
    };
    const app = createWorkbenchApp({ root, agentManager });
    apps.push(app);

    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.json()).toMatchObject({
      piConfigured: true,
      model: "test-model",
      protocolVersion: 3,
      contractVersion: "2026-07-23.reference-image-workbench-v1",
      buildVersion: "motionkit-local-1.0.0",
      capabilities: expect.arrayContaining(["design-tuning", "agent-run-recovery"]),
    });
    const message = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/agent/messages",
      payload: { text: "Analyze audience and core questions first." },
    });
    expect(message.statusCode).toBe(202);
    expect(message.json()).toEqual({ accepted: true, runId: "run-1", mode: "planning" });
    expect(send).toHaveBeenCalledWith("demo-project", "Analyze audience and core questions first.", "planning");
    const designMessage = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/agent/messages",
      payload: { text: "Improve title contrast.", mode: "design-tuning", context: {selectedBeatId: "beat-2", reviewScope: "current"} },
    });
    expect(designMessage.statusCode).toBe(202);
    expect(designMessage.json()).toEqual({ accepted: true, runId: "run-1", mode: "design-tuning" });
    expect(send).toHaveBeenLastCalledWith("demo-project", "Improve title contrast.", "design-tuning", {selectedBeatId: "beat-2", reviewScope: "current"});
    const tooLong = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/agent/messages",
      payload: { text: "x".repeat(4_001) },
    });
    expect(tooLong.statusCode).toBe(400);
    const session = await app.inject({ method: "GET", url: "/api/projects/demo-project/agent/session" });
    expect(session.statusCode).toBe(200);
    expect(session.json()).toEqual({ messages: [{ role: "user", content: "safe" }], run: null });
    const aborted = await app.inject({ method: "POST", url: "/api/projects/demo-project/agent/abort" });
    expect(aborted.statusCode).toBe(200);
    expect(aborted.json()).toEqual({ aborted: true, runId: "run-1" });
    expect(abort).toHaveBeenCalledWith("demo-project");
  });

  it("returns 409 when the project Agent already has an active prompt", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const app = createWorkbenchApp({
      root,
      agentManager: {
        health: () => ({ piConfigured: true, model: "test-model" }),
        send: () => {
          throw new PiAgentError("PI_BUSY", "Pi Agent already has an active prompt.");
        },
        abort: async () => ({ aborted: false, runId: null }),
        getSession: async () => ({ messages: [], run: null }),
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/agent/messages",
      payload: { text: "another message" },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: { code: "PI_BUSY" } });
  });

  it("maps missing Pi configuration to 503 without leaking credentials", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const missing = {
      health: () => ({ piConfigured: false, model: null }),
      send: () => { throw Object.assign(new Error("not configured"), { code: "PI_NOT_CONFIGURED", statusCode: 503 }); },
      abort: async () => ({ aborted: false, runId: null }),
      getSession: async () => ({ messages: [], run: null }),
    };
    const app = createWorkbenchApp({ root, agentManager: missing });
    apps.push(app);
    const response = await app.inject({
      method: "POST",
      url: "/api/projects/demo-project/agent/messages",
      payload: { text: "hello" },
    });
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain("OPENROUTER");
    for (const [method, url] of [
      ["GET", "/api/projects/demo-project/agent/session"],
      ["POST", "/api/projects/demo-project/agent/abort"],
    ] as const) {
      const unavailable = await app.inject({ method, url });
      expect(unavailable.statusCode).toBe(503);
    }
  });

});
