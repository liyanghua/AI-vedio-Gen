import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import {createReadStream} from "node:fs";
import {createHash, randomUUID} from "node:crypto";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ZodError } from "zod";
import { readFile, stat } from "node:fs/promises";
import {
  assetBuildSchema,
  actionRequestBodySchema,
  agentMessageContextSchema,
  agentModeSchema,
  confirmationRequestSchema,
  confirmationProtectedActions,
  imageGenerationApplyRequestSchema,
  imageGenerationConfirmationRequestSchema,
  imageGenerationStartRequestSchema,
  imageGenerationDraftSchema,
  previewReviewSchema,
  type WorkbenchEvent,
  type WorkbenchAction,
} from "../shared";
import {
  applyActionTransition,
  hashPlanningBundle,
  redactSecrets,
  validateProjectId,
  WorkbenchCoreError,
} from "./core";
import { ConfirmationTokenStore } from "./core/confirmation";
import { EventStore } from "./services/event-store";
import { JobManager, JobManagerError } from "./services/job-manager";
import { ProjectStore, ProjectStoreError } from "./services/project-store";
import { RevisionService, RevisionServiceError } from "./services/revision-service";
import { PiAgentError, PiSessionManager } from "./services/pi-agent";
import { RunStore } from "./services/run-store";
import { ImageCandidateService } from "./services/image-candidate-service";
import { ReviewDraftService } from "./services/review-draft-service";
import {ReferenceAssetService, ReferenceAssetServiceError} from "./services/reference-asset-service";
import {ImageGenerationService, ImageGenerationServiceError} from "./services/image-generation-service";
import {ImageModelCatalogError} from "./services/openrouter-image-model-catalog";
import type {ImageModelCatalog} from "./services/configured-image-model-catalog";
import {loadImageProviderRuntime} from "./services/image-provider-runtime";
import {recommendRecipes} from "../src/ResearchVideo/recipes/selection";
import {getRecipe, getRecipeParameterControls, getRegistryVersion, listRecipes} from "../src/ResearchVideo/recipes/registry";
import {
  WORKBENCH_BUILD_VERSION,
  WORKBENCH_CAPABILITIES,
  WORKBENCH_CONTRACT_VERSION,
  WORKBENCH_PROTOCOL_VERSION,
} from "../shared/workbench-protocol";

const DEFAULT_UPLOAD_LIMIT = 50 * 1024 * 1024;
const supportedExtensions = new Set([".pdf", ".docx", ".md", ".markdown", ".txt"]);
const mutatingMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

const isAllowedOrigin = (origin: string): boolean => {
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.username === "" &&
      parsed.password === "" &&
      parsed.pathname === "/" &&
      parsed.search === "" &&
      parsed.hash === "" &&
      loopbackHosts.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
};

export interface ProjectCreatorInput {
  root: string;
  inputPath: string;
  projectId: string;
}

export type ProjectCreator = (
  input: ProjectCreatorInput,
) => Promise<{ directory: string; project: unknown; state: unknown }>;

export interface WorkbenchAppOptions {
  root: string;
  projectCreator?: ProjectCreator;
  projectStore?: ProjectStore;
  eventStore?: EventStore;
  runStore?: RunStore;
  uploadLimitBytes?: number;
  health?: { piConfigured: boolean; model: string | null };
  confirmationStore?: ConfirmationTokenStore;
  jobManager?: {
    start: JobManager["start"];
    abort: (projectId: string) => Promise<unknown>;
  };
  revisionService?: Pick<RevisionService, "create"> & Partial<Pick<RevisionService, "createImageRegeneration">>;
  reviewDraftService?: Pick<ReviewDraftService, "load" | "save" | "validate" | "apply" | "workspace">;
  referenceAssetService?: ReferenceAssetService;
  imageGenerationService?: ImageGenerationService;
  imageModelCatalog?: ImageModelCatalog;
  agentManager?: Pick<PiSessionManager, "health" | "send" | "abort" | "getSession">;
  spaDirectory?: string;
}

interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    currentHash?: string | null;
  };
}

const defaultProjectCreator: ProjectCreator = async (input) => {
  const moduleUrl = new URL("../scripts/lib/research-video-project.mjs", import.meta.url);
  const projectModule = (await import(moduleUrl.href)) as {
    createResearchVideoProject: ProjectCreator;
  };
  return projectModule.createResearchVideoProject(input);
};

const errorEnvelope = (
  code: string,
  message: string,
  currentHash?: string | null,
): ErrorEnvelope =>
  redactSecrets({
    error: {
      code,
      message,
      ...(currentHash === undefined ? {} : { currentHash }),
    },
  }) as ErrorEnvelope;

const sendError = (
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  currentHash?: string | null,
) => reply.code(statusCode).send(errorEnvelope(code, message, currentHash));

const contentTypeFor = (filePath: string): string => {
  const extension = path.extname(filePath).toLowerCase();
  return (
    {
      ".json": "application/json; charset=utf-8",
      ".txt": "text/plain; charset=utf-8",
      ".csv": "text/csv; charset=utf-8",
      ".md": "text/markdown; charset=utf-8",
      ".pdf": "application/pdf",
      ".avif": "image/avif",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".mp4": "video/mp4",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".aac": "audio/aac",
      ".ogg": "audio/ogg",
      ".wav": "audio/wav",
      ".otf": "font/otf",
      ".ttf": "font/ttf",
      ".woff": "font/woff",
      ".woff2": "font/woff2",
    } as Record<string, string>
  )[extension] ?? "application/octet-stream";
};

const parseByteRange = (header: string, size: number): { start: number; end: number } | null => {
  const match = /^bytes=(\d+)-(\d*)$/u.exec(header.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const requestedEnd = match[2] === "" ? size - 1 : Number(match[2]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start >= size || requestedEnd < start) {
    return null;
  }
  return { start, end: Math.min(requestedEnd, size - 1) };
};

const sendFileWithRange = async (
  request: FastifyRequest,
  reply: FastifyReply,
  filePath: string,
  contentType: string,
) => {
  const size = (await stat(filePath)).size;
  reply.header("accept-ranges", "bytes").type(contentType);
  const rangeHeader = request.headers.range;
  if (rangeHeader !== undefined) {
    const range = parseByteRange(rangeHeader, size);
    if (!range) return reply.code(416).header("content-range", `bytes */${size}`).send();
    const length = range.end - range.start + 1;
    reply.code(206)
      .header("content-range", `bytes ${range.start}-${range.end}/${size}`)
      .header("content-length", String(length));
    return reply.send(createReadStream(filePath, range));
  }
  reply.header("content-length", String(size));
  return reply.send(createReadStream(filePath));
};

const sseFrame = (event: WorkbenchEvent): string =>
  `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

const projectParam = (request: FastifyRequest): string =>
  (request.params as { projectId: string }).projectId;

const wildcardParam = (request: FastifyRequest): string =>
  (request.params as { "*": string })["*"];

export const createWorkbenchApp = (options: WorkbenchAppOptions): FastifyInstance => {
  const serverInstanceId = randomUUID();
  const startedAt = new Date().toISOString();
  const app = Fastify({ logger: false, bodyLimit: options.uploadLimitBytes ?? DEFAULT_UPLOAD_LIMIT });
  const projects = options.projectStore ?? new ProjectStore({ root: options.root });
  const events = options.eventStore ?? new EventStore({ root: options.root });
  const runs = options.runStore ?? new RunStore({ root: options.root });
  const runRecovery = runs.recover();
  const confirmationStore = options.confirmationStore ?? new ConfirmationTokenStore();
  const jobManager =
    options.jobManager ??
    new JobManager({ root: options.root, eventStore: events, projectStore: projects, runStore: runs });
  const revisionService =
    options.revisionService ??
    new RevisionService({ root: options.root, projectStore: projects });
  const reviewDrafts =
    options.reviewDraftService ??
    new ReviewDraftService({ root: options.root, projectStore: projects, revisionService });
  const referenceAssets = options.referenceAssetService ?? new ReferenceAssetService({root: options.root, projectStore: projects});
  const imageRuntime = loadImageProviderRuntime({root: options.root});
  const imageModels = options.imageModelCatalog ?? imageRuntime.modelCatalog;
  const imageGenerations = options.imageGenerationService ?? new ImageGenerationService({
    root: options.root,
    projectStore: projects,
    referenceAssetService: referenceAssets,
    revisionService,
    runStore: runs,
    modelCatalog: imageModels,
    model: imageRuntime.model,
    apiKey: imageRuntime.apiKey,
    requestImage: imageRuntime.requestImage,
    supportsReferences: imageRuntime.supportsReferences,
  });
  const agentManager =
    options.agentManager ??
    new PiSessionManager({ root: options.root, projectStore: projects, eventStore: events, revisionService, reviewDraftService: reviewDrafts, runStore: runs });
  const creator = options.projectCreator ?? defaultProjectCreator;
  const uploadLimit = options.uploadLimitBytes ?? DEFAULT_UPLOAD_LIMIT;
  const activeStreams = new Set<() => void>();
  const imageCandidates = new ImageCandidateService(options.root);

  void app.register(multipart, {
    limits: { fileSize: uploadLimit, files: 1, fields: 4, parts: 5 },
    throwFileSizeLimit: true,
  });
  if (options.spaDirectory) {
    void app.register(fastifyStatic, {
      root: path.join(options.spaDirectory, "assets"),
      prefix: "/assets/",
      cacheControl: true,
      maxAge: "1y",
      immutable: true,
    });
  }

  app.addHook("onRequest", async (request, reply) => {
    if (!mutatingMethods.has(request.method)) return;
    const origin = request.headers.origin;
    if (origin !== undefined && !isAllowedOrigin(origin)) {
      return sendError(reply, 403, "ORIGIN_FORBIDDEN", "Origin is not allowed.");
    }
  });

  app.addHook("onClose", async () => {
    for (const close of [...activeStreams]) close();
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof WorkbenchCoreError) {
      const statusCode =
        error.code === "HASH_CONFLICT" || error.code === "INVALID_ACTION_STATE" || error.code === "PREVIEW_REVIEW_REQUIRED" ? 409 : 400;
      const currentHash = /current ([a-f0-9]{64}|none)/u.exec(error.message)?.[1];
      return sendError(
        reply,
        statusCode,
        error.code,
        error.message,
        currentHash === undefined ? undefined : currentHash === "none" ? null : currentHash,
      );
    }
    if (error instanceof ProjectStoreError) {
      const statusCode =
        error.code === "NOT_FOUND" ? 404 : error.code === "REVISION_REQUIRED" ? 409 : 400;
      return sendError(reply, statusCode, error.code, error.message);
    }
    if (error instanceof JobManagerError) {
      return sendError(reply, error.code === "JOB_BUSY" ? 409 : 404, error.code, error.message);
    }
    if (error instanceof RevisionServiceError) {
      return sendError(reply, error.code === "REVISION_EXISTS" ? 409 : 400, error.code, error.message);
    }
    if (error instanceof PiAgentError) {
      return sendError(reply, error.statusCode, error.code, error.message);
    }
    if (error instanceof ReferenceAssetServiceError) {
      return sendError(reply, error.code === "REFERENCE_ASSET_EXISTS" ? 409 : error.code === "REFERENCE_IMAGE_TOO_LARGE" ? 413 : 400, error.code, error.message);
    }
    if (error instanceof ImageGenerationServiceError) {
      const conflictCodes = new Set(["DRAFT_HASH_CONFLICT", "REFERENCE_HASH_CONFLICT", "IMAGE_GENERATION_ALREADY_APPLIED"]);
      const notFoundCodes = new Set(["IMAGE_GENERATION_NOT_FOUND", "IMAGE_CANDIDATE_NOT_FOUND", "REFERENCE_ASSET_NOT_FOUND", "UNKNOWN_BEAT"]);
      const providerStatuses: Partial<Record<ImageGenerationServiceError["code"], number>> = {
        IMAGE_PROVIDER_UNAUTHORIZED: 401,
        IMAGE_PROVIDER_FORBIDDEN: 403,
        IMAGE_PROVIDER_RATE_LIMITED: 429,
        IMAGE_PROVIDER_SERVER_ERROR: 502,
        IMAGE_PROVIDER_UNAVAILABLE: 503,
      };
      const providerStatus = providerStatuses[error.code];
      return sendError(reply, conflictCodes.has(error.code) ? 409 : notFoundCodes.has(error.code) ? 404 : providerStatus ?? 400, error.code, error.message);
    }
    if (error instanceof ImageModelCatalogError) {
      return sendError(reply, error.code === "IMAGE_MODEL_AVAILABILITY_UNKNOWN" ? 503 : 400, error.code, error.message);
    }
    if (error instanceof ZodError) {
      return sendError(reply, 400, "INVALID_REQUEST", "Request validation failed.");
    }
    if (error instanceof TypeError) {
      return sendError(reply, 400, "INVALID_REQUEST", error.message);
    }
    const fastifyError = error as Error & { code?: string; statusCode?: number };
    if (fastifyError.code === "ENOENT") {
      return sendError(reply, 404, "NOT_FOUND", "Requested project file was not found.");
    }
    if (fastifyError.code?.startsWith("FST_") || fastifyError.statusCode) {
      const statusCode = fastifyError.statusCode ?? 400;
      return sendError(
        reply,
        statusCode,
        statusCode === 413 ? "UPLOAD_TOO_LARGE" : "INVALID_REQUEST",
        statusCode === 413 ? "Upload exceeds the configured limit." : "Invalid request.",
      );
    }
    return sendError(reply, 500, "INTERNAL_ERROR", "Internal server error.");
  });

  app.get("/api/health", async () => {
    const health = options.health ?? agentManager.health();
    return {
      piConfigured: Boolean(health.piConfigured),
      model: typeof health.model === "string" ? health.model : null,
      protocolVersion: WORKBENCH_PROTOCOL_VERSION,
      contractVersion: WORKBENCH_CONTRACT_VERSION,
      buildVersion: WORKBENCH_BUILD_VERSION,
      serverInstanceId,
      startedAt,
      capabilities: [...WORKBENCH_CAPABILITIES],
    };
  });

  app.get("/api/projects", async () => projects.list());

  app.get("/api/image-models", async () => ({models: await imageModels.list()}));

  app.get("/api/projects/:projectId", async (request) =>
    projects.get(projectParam(request)),
  );

  const imageConfirmationHash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

  app.get("/api/projects/:projectId/reference-assets", async (request) =>
    referenceAssets.list(validateProjectId(projectParam(request))),
  );

  app.post("/api/projects/:projectId/reference-assets", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const fields: Record<string, string> = {};
    let contents: Buffer | null = null;
    for await (const part of request.parts()) {
      if (part.type === "field") {
        if (!["label", "kind", "provenance"].includes(part.fieldname) || typeof part.value !== "string" || fields[part.fieldname] !== undefined) {
          throw new TypeError(`Invalid reference asset field: ${part.fieldname}.`);
        }
        fields[part.fieldname] = part.value;
      } else {
        if (part.fieldname !== "file" || contents) {
          await part.toBuffer();
          throw new TypeError("Reference upload requires exactly one file field.");
        }
        contents = await part.toBuffer();
      }
    }
    if (!contents || !fields.label || !fields.kind || !fields.provenance) throw new TypeError("Reference upload requires label, kind, provenance, and one file.");
    if (!(["style", "character", "location", "prop", "source", "candidate"] as const).includes(fields.kind as never)) throw new TypeError("Reference kind is invalid.");
    return reply.code(201).send(await referenceAssets.add(projectId, {
      label: fields.label,
      kind: fields.kind as "style" | "character" | "location" | "prop" | "source" | "candidate",
      provenance: fields.provenance,
      contents,
    }));
  });

  app.get("/api/projects/:projectId/image-generation-drafts/:beatId", async (request) => {
    const {beatId} = request.params as {beatId: string};
    const {modelId} = request.query as {modelId?: unknown};
    if (modelId !== undefined && typeof modelId !== "string") throw new TypeError("modelId must be a string.");
    return imageGenerations.inspectDraft(validateProjectId(projectParam(request)), beatId, modelId);
  });

  app.put("/api/projects/:projectId/image-generation-drafts/:beatId", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    const {beatId} = request.params as {beatId: string};
    const {modelId} = request.query as {modelId?: unknown};
    if (modelId !== undefined && typeof modelId !== "string") throw new TypeError("modelId must be a string.");
    const draft = imageGenerationDraftSchema.parse(request.body);
    if (draft.beatId !== beatId) throw new TypeError("Draft Beat ID does not match the route.");
    await imageGenerations.saveDraft(projectId, draft);
    return imageGenerations.inspectDraft(projectId, beatId, modelId);
  });

  app.post("/api/projects/:projectId/image-generation-confirmations", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const body = imageGenerationConfirmationRequestSchema.parse(request.body);
    if (body.action === "generate-image-candidates") {
      const inspected = await imageGenerations.inspectDraft(projectId, body.beatId);
      if (inspected.draft.planningHash !== body.planningHash || inspected.draftHash !== body.draftHash) throw new WorkbenchCoreError("HASH_CONFLICT", "图片生成草稿已变化，请重新确认。 ");
      const actual = inspected.references.map((reference) => ({assetId: reference.assetId, sha256: reference.sha256}));
      const byAssetId = (left: {assetId: string}, right: {assetId: string}) => left.assetId.localeCompare(right.assetId);
      if (JSON.stringify([...actual].sort(byAssetId)) !== JSON.stringify([...body.referenceHashes].sort(byAssetId))) throw new ImageGenerationServiceError("REFERENCE_HASH_CONFLICT", "参考素材 Hash 已变化，请重新确认。 ");
      await imageModels.requireAvailable(body.modelId, {hasReferences: actual.length > 0});
      const inputHash = imageConfirmationHash({projectId, ...body});
      return reply.code(201).send(confirmationStore.issue({projectId, action: body.action, inputHash, scope: body.beatId}));
    }
    const result = await imageGenerations.result(projectId, body.runId);
    if (result.draftHash !== body.draftHash) throw new ImageGenerationServiceError("DRAFT_HASH_CONFLICT", "图片运行与草稿 Hash 不匹配。 ");
    if (body.candidateId && !result.candidates.some((candidate) => candidate.candidateId === body.candidateId)) throw new ImageGenerationServiceError("IMAGE_CANDIDATE_NOT_FOUND", `未找到图片候选：${body.candidateId}。`);
    if (body.acceptFallback && !result.fallbackRequired) throw new ImageGenerationServiceError("FALLBACK_NOT_AVAILABLE", "当前运行已有候选，不能接受无图回退。 ");
    const project = await projects.get(projectId);
    if (project.summary.bundleHash !== body.planningHash) throw new WorkbenchCoreError("HASH_CONFLICT", "项目策划版本已变化，请重新确认。 ");
    const inputHash = imageConfirmationHash({projectId, ...body});
    return reply.code(201).send(confirmationStore.issue({projectId, action: body.action, inputHash, scope: body.runId}));
  });

  app.post("/api/projects/:projectId/image-generation-runs", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const body = imageGenerationStartRequestSchema.parse(request.body);
    const bindingValue = {action: "generate-image-candidates" as const, modelId: body.modelId, beatId: body.beatId, planningHash: body.planningHash, draftHash: body.draftHash, referenceHashes: body.referenceHashes};
    confirmationStore.consume(body.confirmationToken, {projectId, action: bindingValue.action, inputHash: imageConfirmationHash({projectId, ...bindingValue}), scope: body.beatId});
    const operation = await imageGenerations.start(projectId, body);
    void operation.completion.catch(() => undefined);
    return reply.code(202).send({accepted: true, runId: operation.runId});
  });

  app.get("/api/projects/:projectId/image-generation-runs/:runId", async (request) => {
    const {runId} = request.params as {runId: string};
    return imageGenerations.result(validateProjectId(projectParam(request)), runId);
  });

  app.post("/api/projects/:projectId/image-generation-runs/:runId/apply", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const {runId} = request.params as {runId: string};
    const body = imageGenerationApplyRequestSchema.parse(request.body);
    const bindingValue = {
      action: "apply-image-candidate" as const,
      runId,
      planningHash: body.planningHash,
      draftHash: body.draftHash,
      ...(body.candidateId ? {candidateId: body.candidateId} : {}),
      ...(body.acceptFallback ? {acceptFallback: true, fallbackReason: body.fallbackReason} : {}),
    };
    confirmationStore.consume(body.confirmationToken, {projectId, action: bindingValue.action, inputHash: imageConfirmationHash({projectId, ...bindingValue}), scope: runId});
    return reply.code(201).send(await imageGenerations.apply(projectId, runId, body));
  });

  app.get("/api/projects/:projectId/director", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    const director = await projects.ensureDirector(projectId);
    return {schemaVersion: 1, projectId, planningHash: director.planningHash, director};
  });

  app.get("/api/projects/:projectId/shot-recipes", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    const query = request.query as {beatId?: unknown};
    if (typeof query.beatId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u.test(query.beatId)) throw new TypeError("beatId is required and must be a safe identifier.");
    const planning = await projects.loadPlanningSource(projectId);
    if (planning?.schemaVersion !== 2) throw new TypeError("Shot recipes require PlanningBundle V2.");
    const beatIndex = planning.beats.findIndex((beat) => beat.id === query.beatId);
    if (beatIndex < 0) throw new TypeError(`Unknown Beat ${query.beatId}.`);
    const director = await projects.loadDirector(projectId);
    const current = director?.schemaVersion === 2 ? director.beats[beatIndex] : null;
    const previousDefinition = director?.schemaVersion === 2 && beatIndex > 0 ? getRecipe(director.beats[beatIndex - 1]!.recipe.recipeId) : null;
    const usage = director?.schemaVersion === 2 ? Object.fromEntries(listRecipes().map((recipe) => [recipe.id, director.beats.filter((entry) => entry.recipe.recipeId === recipe.id).length])) : {};
    const candidates = recommendRecipes({planning, beatIndex, previousFamily: previousDefinition?.family === "transition" ? null : previousDefinition?.family ?? null, usage, modelAvailable: false});
    return {
      schemaVersion: 1,
      projectId,
      beatId: query.beatId,
      registryVersion: getRegistryVersion(),
      currentRecipeId: current?.recipe.recipeId ?? null,
      candidates,
      recipes: listRecipes().filter((recipe) => recipe.kind === "beat").map(({id, displayName, version, family, purpose, compatibleSceneKinds, durationRangeSeconds, energyRange, anchorSlots, defaultParameters, fixtureId, qaFrameRatios, phases}) => ({id, displayName, version, family, purpose, compatibleSceneKinds, durationRangeSeconds, energyRange, anchorSlots, defaultParameters, fixtureId, qaFrameRatios, phases, parameterControls: getRecipeParameterControls(id)})),
    };
  });

  app.get("/api/projects/:projectId/review-workspace", async (request) =>
    reviewDrafts.workspace(validateProjectId(projectParam(request))),
  );

  app.put("/api/projects/:projectId/review-draft", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    return reviewDrafts.save(projectId, request.body);
  });

  app.post("/api/projects/:projectId/review-draft/validate", async (request) =>
    reviewDrafts.validate(request.body),
  );

  app.post("/api/projects/:projectId/review-draft/apply", async (request, reply) =>
    reply.code(201).send(await reviewDrafts.apply(validateProjectId(projectParam(request)))),
  );

  app.post("/api/projects/:projectId/review-draft/preview-beat", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    const input = request.body as {beatId?: unknown; basePlanningHash?: unknown; baseDirectorHash?: unknown};
    if (typeof input?.beatId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u.test(input.beatId)) throw new TypeError("beatId must be a safe identifier.");
    if (typeof input.basePlanningHash !== "string" || !/^[a-f0-9]{64}$/u.test(input.basePlanningHash) || typeof input.baseDirectorHash !== "string" || !/^[a-f0-9]{64}$/u.test(input.baseDirectorHash)) throw new TypeError("Beat preview requires valid planning and director Hashes.");
    const workspace = await reviewDrafts.workspace(projectId);
    if (workspace.planningHash !== input.basePlanningHash || workspace.directorHash !== input.baseDirectorHash) {
      throw new WorkbenchCoreError("HASH_CONFLICT", `Beat preview is stale; current ${workspace.directorHash}.`);
    }
    const beatIndex = workspace.planningBundle.beats.findIndex((beat) => beat.id === input.beatId);
    if (beatIndex < 0) throw new TypeError(`Unknown Beat ${input.beatId}.`);
    const compiled = workspace.motionProgram?.beats.find((beat) => beat.beatId === input.beatId);
    const timeline = workspace.compiledTimeline?.entries.find((beat) => beat.beatId === input.beatId);
    const startFrame = compiled?.startFrame ?? timeline?.startFrame ?? Math.round(workspace.planningBundle.beats.slice(0, beatIndex).reduce((sum, beat) => sum + beat.plannedDurationSeconds, 0) * 30);
    const endFrame = compiled?.endFrame ?? timeline?.endFrame ?? startFrame + Math.round(workspace.planningBundle.beats[beatIndex]!.plannedDurationSeconds * 30);
    const direction = workspace.directorSpec.beats[beatIndex];
    const recipeId = direction && "recipe" in direction ? direction.recipe.recipeId : null;
    const definition = recipeId ? getRecipe(recipeId) : null;
    const previewPath = path.join(options.root, "video-projects", projectId, "outputs/preview.mp4");
    const previewAvailable = await stat(previewPath).then((value) => value.isFile() && value.size > 0).catch(() => false);
    const cacheKey = hashPlanningBundle({
      planningHash: workspace.planningHash,
      directorHash: workspace.directorHash,
      beatId: input.beatId,
      registryVersion: workspace.directorSpec.schemaVersion === 2 ? workspace.directorSpec.registryVersion : "director-v1",
    });
    return {
      schemaVersion: 1,
      projectId,
      beatId: input.beatId,
      status: previewAvailable ? "ready" : "render-required",
      ...(previewAvailable ? {mediaPath: "outputs/preview.mp4"} : {}),
      fixtureId: definition?.fixtureId ?? null,
      frameRange: {startFrame, endFrame, fps: workspace.motionProgram?.fps ?? workspace.compiledTimeline?.fps ?? 30},
      cacheKey,
    };
  });

  app.get("/api/projects/:projectId/runs", async (request, reply) => {
    await runRecovery;
    const query = request.query as { limit?: string; cursor?: string };
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return sendError(reply, 400, "INVALID_REQUEST", "Run list limit must be between 1 and 100.");
    }
    return runs.list(projectParam(request), { limit, ...(query.cursor ? { cursor: query.cursor } : {}) });
  });

  app.get("/api/projects/:projectId/runs/:runId", async (request) => {
    await runRecovery;
    const { runId } = request.params as { runId: string };
    return runs.get(projectParam(request), runId);
  });

  app.get("/api/projects/:projectId/runs/:runId/artifacts/:artifactId", async (request, reply) => {
    await runRecovery;
    const { runId, artifactId } = request.params as { runId: string; artifactId: string };
    const resolved = await runs.resolveArtifact(projectParam(request), runId, artifactId);
    const contentType = contentTypeFor(resolved.artifact.file ?? "");
    return contentType.startsWith("video/") || contentType.startsWith("audio/")
      ? sendFileWithRange(request, reply, resolved.filePath, contentType)
      : reply.type(contentType).send(await readFile(resolved.filePath));
  });

  app.get("/api/projects/:projectId/source/original", async (request, reply) => {
    const detail = await projects.get(projectParam(request));
    const source = detail.project.source as { file?: unknown; format?: unknown } | undefined;
    if (typeof source?.file !== "string" || !/^source\/original\.[A-Za-z0-9]{1,12}$/u.test(source.file)) {
      throw new ProjectStoreError("INVALID_PROJECT", "Project source file is invalid.");
    }
    const extension = path.extname(source.file).toLowerCase();
    const filePath = path.join(options.root, "video-projects", detail.summary.projectId, source.file);
    const query = request.query as { download?: string };
    const disposition = query.download === "1" ? "attachment" : "inline";
    reply.header("Content-Disposition", `${disposition}; filename="original${extension}"`);
    return reply.type(contentTypeFor(source.file)).send(await readFile(filePath));
  });

  app.get("/api/projects/:projectId/assets/status", async (request) => {
    const projectId = validateProjectId(projectParam(request));
    await projects.get(projectId);
    const contents = await readFile(
      path.join(options.root, "video-projects", projectId, "asset-build.json"),
      "utf8",
    );
    return assetBuildSchema.parse(JSON.parse(contents));
  });

  app.post("/api/projects", async (request, reply) => {
    let projectId: string | null = null;
    let upload: { filename: string; contents: Buffer } | null = null;
    for await (const part of request.parts()) {
      if (part.type === "field") {
        if (part.fieldname === "projectId" && typeof part.value === "string") {
          if (projectId !== null) {
            return sendError(reply, 400, "INVALID_REQUEST", "projectId must occur once.");
          }
          projectId = part.value;
        }
        continue;
      }
      if (part.fieldname !== "file") {
        await part.toBuffer();
        return sendError(reply, 400, "INVALID_REQUEST", "Upload field must be named file.");
      }
      if (upload !== null) {
        await part.toBuffer();
        return sendError(reply, 413, "UPLOAD_TOO_MANY_FILES", "Upload exactly one file.");
      }
      const extension = path.extname(part.filename).toLowerCase();
      if (!supportedExtensions.has(extension)) {
        await part.toBuffer();
        return sendError(
          reply,
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Supported input formats are PDF, DOCX, Markdown, and TXT.",
        );
      }
      upload = { filename: part.filename, contents: await part.toBuffer() };
    }
    if (!projectId || !upload) {
      return sendError(
        reply,
        400,
        "INVALID_REQUEST",
        "Multipart upload requires projectId and one file.",
      );
    }
    const safeProjectId = validateProjectId(projectId);

    const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), "workbench-upload-"));
    try {
      const inputPath = path.join(
        temporaryDirectory,
        `input${path.extname(upload.filename).toLowerCase()}`,
      );
      await writeFile(inputPath, upload.contents);
      await creator({ root: options.root, inputPath, projectId: safeProjectId });
      const project = await projects.get(safeProjectId);
      const event = await events.append(safeProjectId, {
        source: "api",
        type: "project.created",
        stage: project.summary.status,
        jobId: null,
        payload: {},
      });
      if (agentManager.health().piConfigured) {
        const operation = agentManager.send(
          safeProjectId,
          "分析受众与核心问题，先提议，不生成完整策划。",
        );
        void operation.completion.catch(() => undefined);
      }
      return reply.code(201).send({ project, event });
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  });

  app.get("/api/projects/:projectId/artifacts/*", async (request, reply) => {
    const artifactPath = wildcardParam(request);
    const contents = await projects.readArtifact(projectParam(request), artifactPath);
    return reply.type(contentTypeFor(artifactPath)).send(contents);
  });

  app.get("/api/projects/:projectId/media/*", async (request, reply) => {
    const mediaPath = wildcardParam(request);
    return sendFileWithRange(
      request,
      reply,
      await projects.resolveMedia(projectParam(request), mediaPath),
      contentTypeFor(mediaPath),
    );
  });

  app.put("/api/projects/:projectId/planning", async (request, reply) => {
    const body = request.body as { bundle?: unknown; expectedHash?: unknown } | null;
    if (
      !body ||
      !(body.expectedHash === null ||
        (typeof body.expectedHash === "string" && /^[a-f0-9]{64}$/u.test(body.expectedHash)))
    ) {
      return sendError(reply, 400, "INVALID_REQUEST", "expectedHash must be null or SHA-256.");
    }
    const projectId = projectParam(request);
    const project = await projects.savePlanning(projectId, body.bundle, body.expectedHash);
    const event = await events.append(projectId, {
      source: "api",
      type: "bundle.updated",
      stage: project.status,
      jobId: null,
      payload: { bundleHash: project.bundleHash },
    });
    return { project, event };
  });

  const throwActionValidationError = (error: ZodError): never => {
    const issue = error.issues[0];
    const field = String(issue?.path[0] ?? "request");
    if (field === "beatIds") throw new WorkbenchCoreError("INVALID_BEAT_IDS", `beatIds: ${issue?.message ?? "Invalid Beat IDs."}`);
    if (field === "expectedHash") throw new WorkbenchCoreError("HASH_CONFLICT", `expectedHash: ${issue?.message ?? "Expected a SHA-256 digest."}`);
    if (field === "confirmationToken") {
      const missing = issue?.message.includes("requires a confirmation token") ?? false;
      throw new WorkbenchCoreError(missing ? "CONFIRMATION_REQUIRED" : "CONFIRMATION_INVALID", `confirmationToken: ${issue?.message ?? "Invalid confirmation token."}`);
    }
    throw new WorkbenchCoreError("INVALID_ACTION_STATE", `${field}: ${issue?.message ?? "Invalid workbench action request."}`);
  };

  const parseActionRequest = (request: FastifyRequest) => {
    const result = actionRequestBodySchema.safeParse(request.body);
    if (!result.success) throwActionValidationError(result.error);
    const data = result.data;
    if (!data) throw new WorkbenchCoreError("INVALID_ACTION_STATE", "Request body is required.");
    return {
      ...data,
      beatIds: data.beatIds ?? [],
    };
  };

  const assertCurrentAction = async (
    projectId: string,
    action: WorkbenchAction,
    expectedHash: string,
    beatIds: readonly string[] = [],
  ) => {
    const project = await projects.get(projectId);
    if (project.summary.bundleHash !== expectedHash) {
      throw new WorkbenchCoreError(
        "HASH_CONFLICT",
        `Planning bundle hash conflict: expected ${expectedHash}, current ${project.summary.bundleHash ?? "none"}.`,
      );
    }
    if (action === "regenerate-images") {
      if (!["assets_ready", "preview_ready", "technical_qc_passed", "awaiting_preview_approval", "qc_passed", "final_ready"].includes(project.summary.status)) {
        throw new WorkbenchCoreError("INVALID_ACTION_STATE", `Action ${action} is not allowed from state ${project.summary.status}.`);
      }
      const source = project.planningSource;
      if (source?.schemaVersion !== 2) throw new WorkbenchCoreError("INVALID_ACTION_STATE", "Image regeneration requires PlanningBundle V2.");
      if (beatIds.length === 0) throw new WorkbenchCoreError("INVALID_BEAT_IDS", "beatIds must contain at least one Beat ID.");
      const byId = new Map(source.beats.map((beat) => [beat.id, beat]));
      const unknown = beatIds.find((beatId) => !byId.has(beatId));
      if (unknown) throw new WorkbenchCoreError("UNKNOWN_BEAT", `Unknown Beat: ${unknown}.`);
      const missingRequest = beatIds.find((beatId) => !byId.get(beatId)?.assetRequest);
      if (missingRequest) throw new WorkbenchCoreError("IMAGE_REQUEST_MISSING", `Beat ${missingRequest} does not request an image.`);
    } else {
      applyActionTransition(project.summary.status, action);
    }
    if (action === "approve-preview") {
      const directory = path.join(options.root, "video-projects", projectId);
      const review = await readFile(path.join(directory, "preview-review.json"), "utf8")
        .then((value) => previewReviewSchema.parse(JSON.parse(value)))
        .catch(() => null);
      const source = project.planningSource;
      const expectedBeatIds = source?.schemaVersion === 2
        ? source.beats.map((beat) => beat.id)
        : project.planningBundle?.storyboard.scenes.map((scene) => scene.id) ?? [];
      const passed = new Set(review?.beats.filter((beat) => beat.status === "passed").map((beat) => beat.beatId) ?? []);
      const quality = await readFile(path.join(directory, "quality-report.json"), "utf8")
        .then((value) => JSON.parse(value) as {issues?: Array<{severity?: unknown}>})
        .catch(() => null);
      const hasBlocker = quality?.issues?.some((issue) => issue.severity === "blocker") ?? false;
      if (review?.inputHash !== expectedHash || expectedBeatIds.length === 0 || expectedBeatIds.some((id) => !passed.has(id)) || hasBlocker) {
        throw new WorkbenchCoreError(
          "PREVIEW_REVIEW_REQUIRED",
          hasBlocker ? "Preview quality blockers must be resolved before approval." : "Every visual beat must be reviewed and passed before approval.",
        );
      }
    }
    return project;
  };

  app.get("/api/projects/:projectId/preview-review", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const project = await projects.get(projectId);
    const filePath = path.join(options.root, "video-projects", projectId, "preview-review.json");
    const review = await readFile(filePath, "utf8")
      .then((value) => previewReviewSchema.parse(JSON.parse(value)))
      .catch(() => null);
    if (!review || review.inputHash !== project.summary.bundleHash) {
      return reply.send({
        schemaVersion: 1,
        projectId,
        inputHash: project.summary.bundleHash,
        updatedAt: new Date(0).toISOString(),
        beats: [],
      });
    }
    return reply.send(review);
  });

  app.put("/api/projects/:projectId/preview-review", async (request, reply) => {
    const projectId = validateProjectId(projectParam(request));
    const project = await projects.get(projectId);
    const body = request.body as {inputHash?: unknown; beats?: unknown} | null;
    if (body?.inputHash !== project.summary.bundleHash) {
      throw new WorkbenchCoreError("HASH_CONFLICT", "Preview review hash does not match the current planning bundle.");
    }
    const source = project.planningSource;
    const expectedIds = source?.schemaVersion === 2
      ? source.beats.map((beat) => beat.id)
      : project.planningBundle?.storyboard.scenes.map((scene) => scene.id) ?? [];
    const review = previewReviewSchema.parse({
      schemaVersion: 1,
      projectId,
      inputHash: body.inputHash,
      updatedAt: new Date().toISOString(),
      beats: body.beats,
    });
    if (review.beats.length !== expectedIds.length || expectedIds.some((id) => !review.beats.some((beat) => beat.beatId === id))) {
      return sendError(reply, 400, "INVALID_REQUEST", "Preview review must include every visual beat exactly once.");
    }
    const filePath = path.join(options.root, "video-projects", projectId, "preview-review.json");
    const temporaryPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(temporaryPath, `${JSON.stringify(review, null, 2)}\n`);
    await rename(temporaryPath, filePath);
    return reply.send(review);
  });

  app.post("/api/projects/:projectId/confirmations", async (request, reply) => {
    const parsed = confirmationRequestSchema.safeParse(request.body);
    if (!parsed.success) throwActionValidationError(parsed.error);
    const body = parsed.data;
    if (!body) throw new WorkbenchCoreError("CONFIRMATION_INVALID", "Confirmation request body is required.");
    const projectId = projectParam(request);
    const beatIds = body.beatIds ?? [];
    await assertCurrentAction(projectId, body.action, body.expectedHash, beatIds);
    const issued = confirmationStore.issue({
      projectId,
      action: body.action,
      inputHash: body.expectedHash,
      ...(body.action === "regenerate-images" ? {scope: [...beatIds].sort().join(",")} : {}),
    });
    return reply.code(201).send(issued);
  });

  app.post("/api/projects/:projectId/actions", async (request, reply) => {
    const projectId = projectParam(request);
    const { action, expectedHash, confirmationToken, beatIds } = parseActionRequest(request);
    await assertCurrentAction(projectId, action, expectedHash, beatIds);
    if (confirmationProtectedActions.some((candidate) => candidate === action)) {
      if (!confirmationToken) {
        throw new WorkbenchCoreError(
          "CONFIRMATION_REQUIRED",
          `Action ${action} requires a confirmation token.`,
        );
      }
      confirmationStore.consume(confirmationToken, {
        projectId,
        action,
        inputHash: expectedHash,
        ...(action === "regenerate-images" ? {scope: [...beatIds].sort().join(",")} : {}),
      });
    } else if (confirmationToken !== undefined) {
      throw new WorkbenchCoreError(
        "CONFIRMATION_INVALID",
        `Action ${action} does not accept a confirmation token.`,
      );
    }
    if (action === "regenerate-images") {
      if (!revisionService.createImageRegeneration) throw new WorkbenchCoreError("INVALID_ACTION_STATE", "Image regeneration service is unavailable.");
      const revision = await revisionService.createImageRegeneration(projectId, expectedHash, beatIds);
      const job = await jobManager.start(revision.projectId, action);
      await events.append(projectId, {
        source: "api", type: "project.revised", stage: "approved", jobId: job.jobId,
        payload: {revisionOf: projectId, projectId: revision.projectId, action, beatIds},
      });
      return reply.code(202).send({job, revision});
    }
    const job = await jobManager.start(projectId, action);
    return reply.code(202).send({ job });
  });

  app.post("/api/projects/:projectId/actions/abort", async (request, reply) => {
    const job = await jobManager.abort(projectParam(request));
    return reply.send({ job });
  });

  app.post("/api/projects/:projectId/image-candidates/:candidateId/select", async (request, reply) => {
    const {candidateId} = request.params as {candidateId: string};
    const result = await imageCandidates.select(projectParam(request), candidateId);
    return reply.send(result);
  });

  app.post("/api/projects/:projectId/revisions", async (request, reply) => {
    const body = request.body as { expectedHash?: unknown } | null;
    if (typeof body?.expectedHash !== "string" || !/^[a-f0-9]{64}$/u.test(body.expectedHash)) {
      return sendError(reply, 400, "INVALID_REQUEST", "expectedHash must be a SHA-256 digest.");
    }
    const revision = await revisionService.create(projectParam(request), body.expectedHash);
    const event = await events.append(projectParam(request), {
      source: "api",
      type: "project.revised",
      stage: "awaiting_approval",
      jobId: null,
      payload: { revisionOf: revision.revisionOf, projectId: revision.projectId },
    });
    return reply.code(201).send({ revision, event });
  });

  app.post("/api/projects/:projectId/agent/messages", async (request, reply) => {
    const body = request.body as { text?: unknown; mode?: unknown; context?: unknown } | null;
    if (typeof body?.text !== "string" || body.text.trim().length === 0 || body.text.length > 4_000) {
      return sendError(reply, 400, "INVALID_REQUEST", "Agent text must be 1-4000 characters.");
    }
    if (!agentManager.health().piConfigured) {
      throw new PiAgentError("PI_NOT_CONFIGURED", "Pi Agent is not configured.");
    }
    const projectId = validateProjectId(projectParam(request));
    await projects.get(projectId);
    const mode = agentModeSchema.parse(body.mode ?? "planning");
    const context = body.context === undefined ? undefined : agentMessageContextSchema.parse(body.context);
    const operation = context
      ? agentManager.send(projectId, body.text, mode, context)
      : agentManager.send(projectId, body.text, mode);
    void operation.completion.catch(() => undefined);
    return reply.code(202).send({ accepted: true, runId: operation.runId, mode });
  });

  app.post("/api/projects/:projectId/agent/abort", async (request, reply) => {
    if (!agentManager.health().piConfigured) {
      throw new PiAgentError("PI_NOT_CONFIGURED", "Pi Agent is not configured.");
    }
    const projectId = validateProjectId(projectParam(request));
    await projects.get(projectId);
    return reply.send(await agentManager.abort(projectId));
  });

  app.get("/api/projects/:projectId/agent/session", async (request) => {
    if (!agentManager.health().piConfigured) {
      throw new PiAgentError("PI_NOT_CONFIGURED", "Pi Agent is not configured.");
    }
    const projectId = validateProjectId(projectParam(request));
    await projects.get(projectId);
    const query = request.query as {mode?: unknown};
    return agentManager.getSession(projectId, agentModeSchema.parse(query.mode ?? "planning"));
  });

  app.get("/api/projects/:projectId/events", async (request, reply) => {
    const projectId = projectParam(request);
    await projects.get(projectId);
    const header = request.headers["last-event-id"];
    const lastEventId = header === undefined ? 0 : Number(header);
    if (!Number.isSafeInteger(lastEventId) || lastEventId < 0) {
      return sendError(reply, 400, "INVALID_REQUEST", "Last-Event-ID must be a non-negative integer.");
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    let replaying = true;
    let closed = false;
    const pending: WorkbenchEvent[] = [];
    const writeEvent = (event: WorkbenchEvent) => {
      if (!closed) reply.raw.write(sseFrame(event));
    };
    const unsubscribe = events.subscribe(projectId, (event) => {
      if (replaying) pending.push(event);
      else writeEvent(event);
    });
    const replay = await events.replay(projectId, lastEventId);
    replay.forEach(writeEvent);
    const replayedThrough = replay.at(-1)?.seq ?? lastEventId;
    replaying = false;
    pending.filter((event) => event.seq > replayedThrough).forEach(writeEvent);
    const heartbeat = setInterval(() => {
      if (!closed) reply.raw.write(": heartbeat\n\n");
    }, 15_000);
    heartbeat.unref();
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
      activeStreams.delete(close);
      if (!reply.raw.destroyed) reply.raw.end();
    };
    activeStreams.add(close);
    request.raw.once("close", close);
    request.raw.once("aborted", close);
  });

  if (options.spaDirectory) {
    const indexPath = path.join(options.spaDirectory, "index.html");
    const sendIndex = async (_request: FastifyRequest, reply: FastifyReply) =>
      reply.header("cache-control", "no-store").type("text/html; charset=utf-8").send(await readFile(indexPath));
    app.get("/", sendIndex);
    app.setNotFoundHandler(async (request, reply) => {
      if (request.method === "GET" && !request.url.startsWith("/api/")) {
        return sendIndex(request, reply);
      }
      return sendError(reply, 404, "NOT_FOUND", "Requested route was not found.");
    });
  }

  return app;
};
