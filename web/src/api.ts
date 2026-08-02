import type {
  AssetBuild,
  ImageGenerationApplyRequest,
  ImageGenerationConfirmationRequest,
  ImageGenerationDraft,
  ImageGenerationResult,
  ImageGenerationStartRequest,
  ImageModelCandidate,
  PlanningBundle,
  PlanningBundleV2,
  PreviewReview,
  ReferenceAsset,
  ReferenceAssetLedger,
  ResolvedImageRequest,
  ReviewDraft,
  ReviewDraftDiff,
  ReviewWorkspace,
  RunRecord,
  WorkbenchAction,
} from "../../shared";
import type {DirectorSpec} from "../../src/ResearchVideo/director";
import type {DirectorSpecV2} from "../../src/ResearchVideo/director-v2";
import type {RecipeRecommendation, ShotRecipeDefinition} from "../../src/ResearchVideo/recipes/contracts";
import type {RecipeParameterControl} from "../../src/ResearchVideo/recipes/registry";
import type {
  AgentSession,
  Health,
  ProjectDetail,
  ProjectSummary,
  UploadResponse,
  WorkbenchEvent,
} from "./types";
import type {AgentAccepted} from "./agent-state";
import {assertCompatibleHealth} from "./agent-state";

export class ApiError extends Error {
  public constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const apiErrorText = (error: unknown): string => {
  if (error instanceof ApiError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : "请求失败";
};

export const formatImageRegenerationError = (
  stage: "确认请求" | "新修订 / 图片生成",
  beatIds: string[],
  error: unknown,
): string => `图片重生失败。失败发生在：${stage}；Beat：${beatIds.join("、") || "未指定"}。${apiErrorText(error)}`;

const projectPath = (projectId: string) =>
  `/api/projects/${encodeURIComponent(projectId)}`;

const request = async <T>(url: string, init: RequestInit = {}): Promise<T> => {
  const hasBody = init.body !== undefined && init.body !== null;
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(hasBody && !(init.body instanceof FormData)
        ? { "content-type": "application/json" }
        : {}),
      ...init.headers,
    },
  });
  const isJson = response.headers
    .get("content-type")
    ?.includes("application/json");
  const body = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    const error =
      typeof body === "object" && body && "error" in body
        ? (body as { error: { code?: string; message?: string } }).error
        : {};
    throw new ApiError(
      response.status,
      error.code ?? "REQUEST_FAILED",
      error.message ?? `Request failed (${response.status}).`,
    );
  }
  return body as T;
};

const pathUrl = (
  projectId: string,
  category: "artifacts" | "media",
  file: string,
) => `${projectPath(projectId)}/${category}/${encodeURIComponent(file)}`;

export const eventTypes = [
  "project.created",
  "bundle.updated",
  "planning.proposed",
  "agent.started",
  "agent.request",
  "agent.retry",
  "agent.delta",
  "agent.completed",
  "agent.aborted",
  "agent.error",
  "agent.tool.started",
  "agent.tool.completed",
  "asset.progress",
  "run.started",
  "run.stage",
  "run.progress",
  "run.artifact",
  "run.completed",
  "run.failed",
  "run.aborted",
  "run.interrupted",
  "job.log",
  "job.interrupted",
  "action.started",
  "action.completed",
  "action.failed",
  "project.revised",
];

export interface ShotRecipeResponse {
  schemaVersion: 1;
  projectId: string;
  beatId: string;
  registryVersion: string;
  currentRecipeId: string | null;
  candidates: RecipeRecommendation[];
  recipes: Array<Pick<ShotRecipeDefinition,
    "id" | "displayName" | "version" | "family" | "purpose" | "compatibleSceneKinds" |
    "durationRangeSeconds" | "energyRange" | "anchorSlots" |
    "defaultParameters" | "fixtureId" | "qaFrameRatios" | "phases"
  > & {parameterControls: Record<string, RecipeParameterControl>}>;
}

export interface BeatPreviewDescriptor {
  schemaVersion: 1;
  projectId: string;
  beatId: string;
  status: "ready" | "render-required";
  mediaPath?: "outputs/preview.mp4";
  fixtureId: string | null;
  frameRange: {startFrame: number; endFrame: number; fps: number};
  cacheKey: string;
}

export interface ImageGenerationInspection {
  draft: ImageGenerationDraft;
  draftHash: string;
  saved: boolean;
  model: string;
  references: ReferenceAsset[];
  resolvedRequests: ResolvedImageRequest[];
}

export const api = {
  health: () => request<Health>("/api/health").then(assertCompatibleHealth),
  imageModels: () => request<{models: ImageModelCandidate[]}>("/api/image-models"),
  projects: () => request<ProjectSummary[]>("/api/projects"),
  project: (projectId: string) =>
    request<ProjectDetail>(projectPath(projectId)),
  assetStatus: (projectId: string) =>
    request<AssetBuild>(`${projectPath(projectId)}/assets/status`),
  runs: (projectId: string, cursor?: string) =>
    request<{ runs: RunRecord[]; nextCursor: string | null }>(
      `${projectPath(projectId)}/runs?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  run: (projectId: string, runId: string) =>
    request<RunRecord>(`${projectPath(projectId)}/runs/${encodeURIComponent(runId)}`),
  runArtifactUrl: (projectId: string, runId: string, artifactId: string) =>
    `${projectPath(projectId)}/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}`,
  originalSourceUrl: (projectId: string, download = false) =>
    `${projectPath(projectId)}/source/original${download ? "?download=1" : ""}`,
  artifact: (projectId: string, file: string) =>
    request<string>(pathUrl(projectId, "artifacts", file)),
  artifactUrl: (projectId: string, file: string) =>
    pathUrl(projectId, "artifacts", file),
  mediaUrl: (projectId: string, file: string) =>
    pathUrl(projectId, "media", file),
  previewReview: (projectId: string) =>
    request<PreviewReview>(`${projectPath(projectId)}/preview-review`),
  savePreviewReview: (projectId: string, inputHash: string, beats: PreviewReview["beats"]) =>
    request<PreviewReview>(`${projectPath(projectId)}/preview-review`, {
      method: "PUT",
      body: JSON.stringify({inputHash, beats}),
    }),
  director: (projectId: string) =>
    request<{schemaVersion: 1; projectId: string; planningHash: string; director: DirectorSpec | DirectorSpecV2}>(`${projectPath(projectId)}/director`),
  shotRecipes: (projectId: string, beatId: string) =>
    request<ShotRecipeResponse>(`${projectPath(projectId)}/shot-recipes?beatId=${encodeURIComponent(beatId)}`),
  previewBeat: (projectId: string, input: {beatId: string; basePlanningHash: string; baseDirectorHash: string}) =>
    request<BeatPreviewDescriptor>(`${projectPath(projectId)}/review-draft/preview-beat`, {method: "POST", body: JSON.stringify(input)}),
  reviewWorkspace: (projectId: string) =>
    request<ReviewWorkspace>(`${projectPath(projectId)}/review-workspace`),
  saveReviewDraft: (projectId: string, draft: ReviewDraft) =>
    request<{draft: ReviewDraft; diff: ReviewDraftDiff}>(`${projectPath(projectId)}/review-draft`, {method: "PUT", body: JSON.stringify(draft)}),
  validateReviewDraft: (projectId: string, draft: ReviewDraft) =>
    request<{draft: ReviewDraft; diff: ReviewDraftDiff}>(`${projectPath(projectId)}/review-draft/validate`, {method: "POST", body: JSON.stringify(draft)}),
  applyReviewDraft: (projectId: string) =>
    request<{projectId: string; revisionOf: string; diff: ReviewDraftDiff}>(`${projectPath(projectId)}/review-draft/apply`, {method: "POST"}),
  upload: (projectId: string, file: File) => {
    const body = new FormData();
    body.append("projectId", projectId);
    body.append("file", file);
    return request<UploadResponse>("/api/projects", { method: "POST", body });
  },
  savePlanning: (
    projectId: string,
    bundle: PlanningBundle | PlanningBundleV2,
    expectedHash: string | null,
  ) =>
    request<{ project: ProjectSummary; event: WorkbenchEvent }>(
      `${projectPath(projectId)}/planning`,
      {
        method: "PUT",
        body: JSON.stringify({ bundle, expectedHash }),
      },
    ),
  confirmation: (
    projectId: string,
    action: WorkbenchAction,
    expectedHash: string,
    beatIds?: string[],
  ) =>
    request<{ token: string; expiresAt?: string }>(
      `${projectPath(projectId)}/confirmations`,
      {
        method: "POST",
        body: JSON.stringify({ action, expectedHash, ...(beatIds ? {beatIds} : {}) }),
      },
    ),
  action: (
    projectId: string,
    payload: {
      action: WorkbenchAction;
      expectedHash: string;
      confirmationToken?: string;
      beatIds?: string[];
    },
  ) =>
    request<{ job: { status?: string; id?: string; jobId?: string }; revision?: {projectId: string} }>(
      `${projectPath(projectId)}/actions`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  abortPipeline: (projectId: string) =>
    request(`${projectPath(projectId)}/actions/abort`, { method: "POST" }),
  selectImageCandidate: (projectId: string, candidateId: string) =>
    request(`${projectPath(projectId)}/image-candidates/${encodeURIComponent(candidateId)}/select`, {method: "POST"}),
  referenceAssets: (projectId: string) =>
    request<ReferenceAssetLedger>(`${projectPath(projectId)}/reference-assets`),
  uploadReferenceAsset: (projectId: string, input: {label: string; kind: ReferenceAsset["kind"]; provenance: string; file: File}) => {
    const body = new FormData();
    body.append("label", input.label);
    body.append("kind", input.kind);
    body.append("provenance", input.provenance);
    body.append("file", input.file);
    return request<ReferenceAsset>(`${projectPath(projectId)}/reference-assets`, {method: "POST", body});
  },
  imageGenerationDraft: (projectId: string, beatId: string, modelId?: string) =>
    request<ImageGenerationInspection>(`${projectPath(projectId)}/image-generation-drafts/${encodeURIComponent(beatId)}${modelId ? `?modelId=${encodeURIComponent(modelId)}` : ""}`),
  saveImageGenerationDraft: (projectId: string, beatId: string, draft: ImageGenerationDraft, modelId?: string) =>
    request<ImageGenerationInspection>(`${projectPath(projectId)}/image-generation-drafts/${encodeURIComponent(beatId)}${modelId ? `?modelId=${encodeURIComponent(modelId)}` : ""}`, {method: "PUT", body: JSON.stringify(draft)}),
  imageGenerationConfirmation: (projectId: string, input: ImageGenerationConfirmationRequest) =>
    request<{token: string; expiresAt?: string}>(`${projectPath(projectId)}/image-generation-confirmations`, {method: "POST", body: JSON.stringify(input)}),
  startImageGeneration: (projectId: string, input: ImageGenerationStartRequest) =>
    request<{accepted: true; runId: string}>(`${projectPath(projectId)}/image-generation-runs`, {method: "POST", body: JSON.stringify(input)}),
  imageGenerationResult: (projectId: string, runId: string) =>
    request<ImageGenerationResult>(`${projectPath(projectId)}/image-generation-runs/${encodeURIComponent(runId)}`),
  applyImageGeneration: (projectId: string, runId: string, input: ImageGenerationApplyRequest) =>
    request<{projectId: string; revisionOf: string; beatId: string; fallback: boolean; candidateId: string | null}>(`${projectPath(projectId)}/image-generation-runs/${encodeURIComponent(runId)}/apply`, {method: "POST", body: JSON.stringify(input)}),
  revision: (projectId: string, expectedHash: string) =>
    request<{ revision: { projectId: string } }>(
      `${projectPath(projectId)}/revisions`,
      { method: "POST", body: JSON.stringify({ expectedHash }) },
    ),
  agentSession: (projectId: string, mode: "planning" | "design-tuning" = "planning") =>
    request<AgentSession>(`${projectPath(projectId)}/agent/session?mode=${encodeURIComponent(mode)}`),
  sendAgentMessage: (projectId: string, text: string, mode: "planning" | "design-tuning" = "planning", context?: {selectedBeatId?: string; reviewScope?: "current" | "failing" | "selected"}) =>
    request<AgentAccepted>(`${projectPath(projectId)}/agent/messages`, {
      method: "POST",
      body: JSON.stringify({ text, mode, ...(context ? {context} : {}) }),
    }),
  abortAgent: (projectId: string) =>
    request<{ aborted: boolean; runId: string | null }>(
      `${projectPath(projectId)}/agent/abort`,
      { method: "POST" },
    ),
  openEvents: (
    projectId: string,
    onEvent: (event: WorkbenchEvent) => void,
    onConnection: (connected: boolean) => void,
  ) => {
    const source = new EventSource(`${projectPath(projectId)}/events`);
    const receive = (message: MessageEvent<string>) => {
      try {
        onEvent(JSON.parse(message.data) as WorkbenchEvent);
      } catch {
        /* Ignore malformed frames. */
      }
    };
    eventTypes.forEach((type) =>
      source.addEventListener(type, receive as EventListener),
    );
    source.onopen = () => onConnection(true);
    source.onerror = () => onConnection(false);
    return () => source.close();
  },
};
