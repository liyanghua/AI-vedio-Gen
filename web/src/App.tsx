import {
  Bot,
  ChevronDown,
  CircleStop,
  Download,
  FileText,
  FolderUp,
  PanelRightOpen,
  RefreshCw,
  Save,
  Send,
  Server,
  Upload,
  X,
} from "lucide-react";
import {
  type DragEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AssetBuild, HumanReviewScores, PlanningBundle, PlanningBundleV2, PreviewReview, ReviewDraftDiff, ReviewWorkspace, RunRecord, WorkbenchAction } from "../../shared";
import { api, ApiError, apiErrorText, formatImageRegenerationError } from "./api";
import {
  BriefEditor,
  ClaimsEditor,
  NarrationEditor,
  StoryboardEditor,
  SubtitlesEditor,
} from "./components/PlanningEditors";
import {
  V2BriefEditor,
  V2ClaimsEditor,
  V2NarrationEditor,
  V2StoryboardEditor,
  V2SubtitlesEditor,
} from "./components/V2PlanningEditors";
import { AssetProgress } from "./components/AssetProgress";
import { FileWorkspace } from "./components/FileWorkspace";
import { RunWorkspace } from "./components/RunWorkspace";
import { QualityWorkspace } from "./components/QualityWorkspace";
import { useWorkbenchState } from "./state";
import { projectStatuses } from "./types";
import {agentModeFromEvent, assertAgentAccepted, reconcileAgentRun, waitingPhaseLabel, type AgentWaitingPhase} from "./agent-state";

const statusLabels: Record<string, string> = {
  created: "已创建",
  ingested: "已导入",
  planned: "已策划",
  awaiting_approval: "待批准",
  approved: "已批准",
  assets_ready: "素材就绪",
  preview_ready: "预览就绪",
  technical_qc_passed: "技术质检通过",
  awaiting_preview_approval: "待批准预览",
  qc_passed: "质检通过",
  final_ready: "成片就绪",
};

const actionLabels: Record<WorkbenchAction, string> = {
  "plan-ready": "提交策划",
  approve: "批准策划",
  "approve-preview": "批准预览",
  "regenerate-images": "重新生成图片",
  assets: "生成素材",
  preview: "生成预览",
  final: "渲染成片",
};

const retryLabels: Record<WorkbenchAction, string> = {
  "plan-ready": "重试提交策划",
  approve: "重试批准策划",
  "approve-preview": "重试批准预览",
  "regenerate-images": "重试生成图片",
  assets: "重试生成素材",
  preview: "重试生成预览",
  final: "重试渲染成片",
};

const protectedActions = new Set<WorkbenchAction>([
  "approve",
  "approve-preview",
  "regenerate-images",
  "assets",
  "final",
]);
const immutableStatuses = new Set([
  "approved",
  "assets_ready",
  "preview_ready",
  "technical_qc_passed",
  "awaiting_preview_approval",
  "qc_passed",
  "final_ready",
]);

type AgentRunStatus =
  | "waiting"
  | "running"
  | "stopping"
  | "completed"
  | "aborted"
  | "error";

interface AgentRunView {
  runId: string;
  status: AgentRunStatus;
  model: string;
  startedAt: string;
  activeTool?: string;
  requestAttempt?: number;
  waitingPhase?: AgentWaitingPhase;
  waitingStartedAt?: string;
  mode: "planning" | "design-tuning";
}

interface ActionRunView {
  action: WorkbenchAction;
  jobId: string | null;
  status: "running" | "completed" | "failed" | "aborted";
  error?: string;
}

const agentToolLabels: Record<string, string> = {
  inspect_source: "读取原文",
  read_artifact: "读取策划产物",
  save_planning_bundle: "保存策划",
  validate_plan: "校验策划",
  request_pipeline_action: "提交操作建议",
  create_revision: "创建修订",
  inspect_review_context: "读取审片上下文",
  draft_display_titles: "保存业务标题草稿",
  draft_visual_adjustments: "保存视觉调整草稿",
};

const terminalAgentStatuses = new Set<AgentRunStatus>([
  "completed",
  "aborted",
  "error",
]);

const durationLabel = (durationMs: number) =>
  durationMs < 1_000
    ? `${durationMs}ms`
    : `${(durationMs / 1_000).toFixed(durationMs < 10_000 ? 1 : 0)}s`;
const projectDurationSeconds = (detail: ReturnType<typeof useWorkbenchState>["detail"]) => {
  const timeline = detail?.planningBundle?.timeline;
  const endFrame = timeline?.entries.at(-1)?.endFrame;
  if (timeline && endFrame !== undefined) return Math.round(endFrame / timeline.fps);
  return null;
};
const artifactTabs = [
  "概览",
  "Brief",
  "Claims",
  "分镜",
  "旁白",
  "字幕",
  "素材",
  "质量",
  "过程",
  "文件",
  "QC",
  "预览",
] as const;
type ArtifactTab = (typeof artifactTabs)[number];

const sessionText = (message: {
  content?: string | Array<{ type?: string; text?: string }>;
} | undefined): string =>
  !message
    ? ""
    :
  typeof message.content === "string"
    ? message.content
    : (message.content ?? [])
        .filter((item) => item.type === "text" && typeof item.text === "string")
        .map((item) => item.text)
        .join("");

const synchronizeBundle = (bundle: PlanningBundle): PlanningBundle => {
  const next = structuredClone(bundle);
  const scenes = next.storyboard.scenes;
  next.narration.scenes = scenes.map((scene) => ({
    sceneId: scene.id,
    text: scene.narration,
  }));
  next.subtitles.scenes = scenes.map((scene) => ({
    sceneId: scene.id,
    segments: structuredClone(scene.subtitleSegments),
  }));
  next.imagePrompts.prompts = next.imagePrompts.prompts.filter((prompt) =>
    scenes.some((scene) => scene.id === prompt.sceneId),
  );
  let startFrame = 0;
  next.timeline.entries = scenes.map((scene) => {
    const endFrame =
      startFrame + Math.ceil(scene.plannedDurationSeconds * next.timeline.fps);
    const entry = { sceneId: scene.id, startFrame, endFrame };
    startFrame = endFrame;
    return entry;
  });
  return next;
};

export const App = () => {
  const state = useWorkbenchState();
  const measuredDurationSeconds = projectDurationSeconds(state.detail);
  const refreshCurrentDetail = state.refreshDetail;
  const [activeArtifact, setActiveArtifact] = useState<ArtifactTab>("概览");
  const [rawFile, setRawFile] = useState("source/normalized.md");
  const [artifactText, setArtifactText] = useState("");
  const [draft, setDraft] = useState<PlanningBundle | PlanningBundleV2 | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [operationError, setOperationError] = useState<string | null>(null);
  const [projectIdInput, setProjectIdInput] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [agentText, setAgentText] = useState("");
  const [agentMode, setAgentMode] = useState<"planning" | "design-tuning">("planning");
  const [selectedReviewBeatId, setSelectedReviewBeatId] = useState<string | null>(null);
  const [agentMessages, setAgentMessages] = useState<
    Array<{ role?: string; text: string }>
  >([]);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentRun, setAgentRun] = useState<AgentRunView | null>(null);
  const [agentClock, setAgentClock] = useState(Date.now());
  const [agentOpen, setAgentOpen] = useState(false);
  const [panel, setPanel] = useState<"document" | "pipeline" | "agent">(
    "pipeline",
  );
  const [pendingAction, setPendingAction] = useState<WorkbenchAction | null>(
    null,
  );
  const [pendingImageBeatIds, setPendingImageBeatIds] = useState<string[]>([]);
  const [runningAction, setRunningAction] = useState<WorkbenchAction | null>(
    null,
  );
  const [actionRun, setActionRun] = useState<ActionRunView | null>(null);
  const [assetBuild, setAssetBuild] = useState<AssetBuild | null>(null);
  const [assetBuildLoading, setAssetBuildLoading] = useState(false);
  const [qualityReport, setQualityReport] = useState<Record<string, unknown> | null>(null);
  const [assetLedger, setAssetLedger] = useState<Record<string, unknown> | null>(null);
  const [previewReview, setPreviewReview] = useState<PreviewReview | null>(null);
  const [reviewWorkspace, setReviewWorkspace] = useState<ReviewWorkspace | null>(null);
  const [reviewDraftDiff, setReviewDraftDiff] = useState<ReviewDraftDiff | null>(null);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const handledActionEventRef = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(
      state.detail?.planningSource ?? state.detail?.planningBundle
        ? structuredClone(state.detail.planningSource ?? state.detail?.planningBundle)
        : null,
    );
    setDirty(false);
    setOperationError(null);
  }, [
    state.detail?.summary.projectId,
    state.detail?.summary.bundleHash,
    state.detail?.planningBundle,
    state.detail?.planningSource,
  ]);

  useEffect(() => {
    setActionRun(null);
    setRunningAction(null);
    setOperationError(null);
    handledActionEventRef.current = null;
  }, [state.projectId]);

  useEffect(() => {
    setAssetBuild(null);
    setAssetBuildLoading(Boolean(state.projectId));
    if (!state.projectId) return;
    let cancelled = false;
    void api.assetStatus(state.projectId)
      .then((build) => !cancelled && setAssetBuild(build))
      .catch(() => undefined)
      .finally(() => !cancelled && setAssetBuildLoading(false));
    return () => { cancelled = true; };
  }, [state.projectId, state.detail?.summary.status]);

  useEffect(() => {
    setPreviewReview(null);
    if (!state.projectId || state.detail?.summary.status !== "awaiting_preview_approval") return;
    void api.previewReview(state.projectId).then(setPreviewReview).catch(() => undefined);
  }, [state.projectId, state.detail?.summary.status, state.detail?.summary.bundleHash]);

  useEffect(() => {
    setReviewWorkspace(null);
    setReviewDraftDiff(null);
    if (!state.projectId || state.detail?.planningSource?.schemaVersion !== 2) return;
    void api.reviewWorkspace(state.projectId).then(setReviewWorkspace).catch(() => undefined);
  }, [state.projectId, state.detail?.summary.status, state.detail?.summary.bundleHash, state.detail?.planningSource]);

  useEffect(() => {
    setQualityReport(null);
    setAssetLedger(null);
    if (!state.projectId) return;
    void api.artifact(state.projectId, "quality-report.json").then((value) => setQualityReport(JSON.parse(value) as Record<string, unknown>)).catch(() => undefined);
    void api.artifact(state.projectId, "assets.json").then((value) => setAssetLedger(JSON.parse(value) as Record<string, unknown>)).catch(() => undefined);
  }, [state.projectId, state.detail?.summary.status]);

  useEffect(() => {
    setRuns([]);
    setRunsLoading(Boolean(state.projectId));
    setSelectedRunId(null);
    if (!state.projectId) return;
    let cancelled = false;
    void api.runs(state.projectId).then((result) => {
      if (cancelled) return;
      setRuns(result.runs);
      setRunsLoading(false);
      setSelectedRunId((current) => current ?? result.runs[0]?.runId ?? null);
    }).catch(() => !cancelled && setRunsLoading(false));
    return () => { cancelled = true; };
  }, [state.projectId]);

  useEffect(() => {
    setAgentMessages([]);
    setAgentError(null);
    setAgentRun(null);
    if (!state.projectId || !state.health.piConfigured) return;
    let cancelled = false;
    void api
      .agentSession(state.projectId, agentMode)
      .then((session) => {
        if (cancelled) return;
        setAgentMessages(
          session.messages
            .map((message) => ({
              role: message.role,
              text: sessionText(message),
            }))
            .filter((message) => message.text),
        );
        setAgentRun((current) => session.run
          ? {
              runId: session.run.runId,
              status: session.run.status,
              model: session.run.model,
              startedAt: session.run.startedAt,
              activeTool: session.run.activeTool,
              mode: session.run.mode,
            }
          : current?.mode === agentMode ? current : null);
      })
      .catch((error) => !cancelled && setAgentError(apiErrorText(error)));
    return () => {
      cancelled = true;
    };
  }, [state.projectId, state.health.piConfigured, agentMode]);

  useEffect(() => {
    const event = [...state.events]
      .reverse()
      .find((item) => ["action.started", "action.completed", "action.failed", "job.interrupted"].includes(item.type));
    if (!event || event.projectId !== state.projectId) return;
    if (handledActionEventRef.current === event.seq) return;
    const action = (event.payload.action ?? actionRun?.action) as WorkbenchAction | undefined;
    if (!action) return;
    const jobId = typeof event.jobId === "string" ? event.jobId : null;
    handledActionEventRef.current = event.seq;
    if (event.type === "action.started") {
      setActionRun({ action, jobId, status: "running" });
      setRunningAction(action);
      if (action === "assets") setActiveArtifact("素材");
      if (action === "preview" || action === "final") setActiveArtifact("过程");
    } else if (event.type === "action.completed") {
      if (actionRun?.jobId && jobId && actionRun.jobId !== jobId) return;
      setActionRun({ action, jobId, status: "completed" });
      setRunningAction(null);
      void refreshCurrentDetail();
    } else if (event.type === "action.failed") {
      if (actionRun?.jobId && jobId && actionRun.jobId !== jobId) return;
      const error = typeof event.payload.error === "string" ? event.payload.error : "流水线阶段失败";
      setActionRun({ action, jobId, status: "failed", error });
      setRunningAction(null);
      setOperationError(error);
      void refreshCurrentDetail();
    } else if (event.type === "job.interrupted") {
      setActionRun({ action, jobId, status: "aborted", error: "任务被服务重启中断，可从当前阶段重试。" });
      setRunningAction(null);
      setOperationError("任务被服务重启中断，可从当前阶段重试。");
      void refreshCurrentDetail();
    }
  }, [state.events, state.projectId, refreshCurrentDetail, actionRun?.jobId, actionRun?.action]);

  useEffect(() => {
    const progressEvent = [...state.events].reverse().find((event) => event.type === "asset.progress");
    if (!progressEvent || !state.projectId) return;
    void api.assetStatus(state.projectId).then(setAssetBuild).catch(() => undefined);
  }, [state.events, state.projectId]);

  useEffect(() => {
    const runEvent = [...state.events].reverse().find((event) => event.type.startsWith("run."));
    if (!runEvent || !state.projectId) return;
    void api.runs(state.projectId).then((result) => {
      setRuns(result.runs);
      const runId = typeof runEvent.payload.runId === "string" ? runEvent.payload.runId : null;
      if (runId) setSelectedRunId(runId);
    }).catch(() => undefined);
  }, [state.events, state.projectId]);

  useEffect(() => {
    if (!actionRun || actionRun.status !== "running" || !state.projectId) return;
    const timer = window.setInterval(() => {
      void refreshCurrentDetail().catch(() => undefined);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [actionRun, state.projectId, refreshCurrentDetail]);

  useEffect(() => {
    if (!agentRun || terminalAgentStatuses.has(agentRun.status)) return;
    const timer = window.setInterval(() => setAgentClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [agentRun]);

  useEffect(() => {
    if (!state.projectId || !agentRun || terminalAgentStatuses.has(agentRun.status)) return;
    let cancelled = false;
    const reconcile = async () => {
      try {
        const session = await api.agentSession(state.projectId, agentRun.mode);
        if (cancelled || session.run?.runId === agentRun.runId) return;
        const persisted = await api.run(state.projectId, agentRun.runId);
        if (cancelled) return;
        const resolution = reconcileAgentRun(persisted);
        if (!resolution) return;
        setAgentRun((current) => current?.runId === agentRun.runId
          ? {...current, status: resolution.status, activeTool: undefined}
          : current);
        if (resolution.error) setAgentError(resolution.error);
        if (resolution.status === "completed") {
          const refreshed = await api.agentSession(state.projectId, agentRun.mode);
          if (!cancelled) setAgentMessages(refreshed.messages.map((message) => ({role: message.role, text: sessionText(message)})).filter((message) => message.text));
        }
      } catch {
        // SSE remains the primary path; polling is only a recovery fallback.
      }
    };
    const timer = window.setInterval(() => void reconcile(), 5_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [state.projectId, agentRun]);

  useEffect(() => {
    const event = [...state.events]
      .reverse()
      .find((item) => item.type.startsWith("agent.") && agentModeFromEvent(item.payload) === agentMode);
    if (!event) return;
    const runId = typeof event.payload.runId === "string" ? event.payload.runId : null;
    if (!runId) return;
    if (event.type === "agent.started") {
      setAgentRun({
        runId,
        status: "running",
        model: String(event.payload.model ?? state.health.model ?? "Agent"),
        startedAt: String(event.payload.startedAt ?? event.timestamp),
        mode: agentModeFromEvent(event.payload),
      });
    } else if (event.type === "agent.request") {
      setAgentRun((current) => current?.runId === runId
        ? {
            ...current,
            status: "waiting",
            activeTool: undefined,
            requestAttempt: Number(event.payload.attempt ?? 0) || undefined,
            waitingPhase: "connecting",
            waitingStartedAt: typeof event.payload.messageCount === "number" ? event.timestamp : current.waitingStartedAt,
          }
        : current);
    } else if (event.type === "agent.waiting") {
      const phase = ["connecting", "http-connected", "processing", "slow"].includes(String(event.payload.phase))
        ? event.payload.phase as AgentWaitingPhase
        : "connecting";
      setAgentRun((current) => current?.runId === runId
        ? {...current, status: "waiting", activeTool: undefined, waitingPhase: phase}
        : {
            runId,
            status: "waiting",
            model: String(event.payload.model ?? state.health.model ?? "Agent"),
            startedAt: event.timestamp,
            waitingStartedAt: event.timestamp,
            waitingPhase: phase,
            mode: agentModeFromEvent(event.payload),
          });
    } else if (event.type === "agent.retry") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "waiting", activeTool: undefined, waitingPhase: "connecting", waitingStartedAt: event.timestamp }
        : current);
    } else if (event.type === "agent.tool.started") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "running", activeTool: String(event.payload.toolName ?? ""), waitingPhase: undefined }
        : current);
    } else if (event.type === "agent.tool.completed") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "running", activeTool: undefined }
        : current);
    } else if (event.type === "agent.completed") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "completed", activeTool: undefined }
        : current);
      const text = sessionText(event.payload.message as Parameters<typeof sessionText>[0]);
      if (text) {
        setAgentMessages((current) => current.at(-1)?.text === text
          ? current
          : [...current, { role: "assistant", text }]);
      }
    } else if (event.type === "agent.aborted") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "aborted", activeTool: undefined }
        : current);
    } else if (event.type === "agent.error") {
      setAgentRun((current) => current?.runId === runId
        ? { ...current, status: "error", activeTool: undefined }
        : current);
      const requestId = typeof event.payload.requestId === "string" ? ` request ID: ${event.payload.requestId}` : "";
      setAgentError(`模型请求失败：${String(event.payload.error ?? "Agent 运行失败")}。已保留已完成的原文读取，可重试。${requestId}`);
    }
  }, [state.events, state.health.model, agentMode]);

  const currentIndex = state.detail
    ? projectStatuses.indexOf(state.detail.summary.status)
    : -1;
  // All summary counters must come from the same detail payload as the status.
  // This prevents a late artifact/detail response from making the UI look like
  // it belongs to a different project after switching the selector.
  const planningStats = state.detail?.planningBundle
    ? {
        briefQuestions: state.detail.planningBundle.brief.questions.length,
        claims: state.detail.planningBundle.claims.length,
        scenes: state.detail.planningBundle.storyboard.scenes.length,
      }
    : null;
  const agentDeltas = useMemo(
    () =>
      state.events
        .filter(
          (event) =>
            event.type === "agent.delta" &&
            agentModeFromEvent(event.payload) === agentMode &&
            (!agentRun || event.payload.runId === agentRun.runId),
        )
        .map((event) => String(event.payload.delta ?? ""))
        .join(""),
    [state.events, agentRun, agentMode],
  );
  const agentTools = useMemo(() => {
    const tools = new Map<string, {
      key: string;
      toolName: string;
      status: "running" | "completed" | "error";
      durationMs?: number;
      seq: number;
    }>();
    for (const event of state.events) {
      if (!event.type.startsWith("agent.tool.")) continue;
      if (agentModeFromEvent(event.payload) !== agentMode) continue;
      if (agentRun && event.payload.runId && event.payload.runId !== agentRun.runId) continue;
      const key = String(event.payload.toolCallId ?? `event-${event.seq}`);
      const existing = tools.get(key);
      const toolName = String(event.payload.toolName ?? existing?.toolName ?? "tool");
      tools.set(key, {
        key,
        toolName,
        status: event.type.endsWith("completed")
          ? event.payload.isError ? "error" : "completed"
          : "running",
        durationMs: typeof event.payload.durationMs === "number"
          ? event.payload.durationMs
          : existing?.durationMs,
        seq: event.seq,
      });
    }
    return [...tools.values()].sort((a, b) => a.seq - b.seq).slice(-6);
  }, [state.events, agentRun, agentMode]);
  const agentRequest = useMemo(() => {
    const requestEvents = [...state.events]
      .filter((item) => item.type === "agent.request" && agentModeFromEvent(item.payload) === agentMode && (!agentRun || item.payload.runId === agentRun.runId));
    const event = [...requestEvents].reverse().find((item) => typeof item.payload.messageCount === "number");
    if (!event) return null;
    const response = [...requestEvents].reverse().find((item) => typeof item.payload.providerStatus === "number");
    return {
      attempt: Number(event.payload.attempt ?? 0),
      messageCount: Number(event.payload.messageCount ?? 0),
      inputChars: Number(event.payload.inputChars ?? 0),
      providerStatus: typeof response?.payload.providerStatus === "number" ? response.payload.providerStatus : null,
    };
  }, [state.events, agentRun, agentMode]);
  const agentRetries = useMemo(
    () => state.events
      .filter((event) => event.type === "agent.retry" && agentModeFromEvent(event.payload) === agentMode && (!agentRun || event.payload.runId === agentRun.runId))
      .slice(-3),
    [state.events, agentRun, agentMode],
  );
  const elapsedMs = agentRun
    ? Math.max(0, agentClock - Date.parse(agentRun.startedAt))
    : 0;
  const waitingElapsedMs = agentRun?.waitingStartedAt
    ? Math.max(0, agentClock - Date.parse(agentRun.waitingStartedAt))
    : elapsedMs;
  const agentStatusLabel = agentRun?.status === "waiting"
    ? waitingPhaseLabel(agentRun.mode, agentRun.status, waitingElapsedMs, agentRun.waitingPhase) ?? "等待模型"
    : agentRun?.status === "stopping"
      ? "停止中"
      : agentRun?.status === "aborted"
        ? "已停止"
        : agentRun?.status === "completed"
          ? "已完成"
          : agentRun?.status === "error"
            ? "失败"
            : agentRun?.activeTool
              ? agentToolLabels[agentRun.activeTool] ?? "执行工具"
              : agentDeltas
                ? "生成回复"
                : agentRun
                  ? "分析请求"
                  : "空闲";
  const agentActive = Boolean(
    agentRun && ["waiting", "running"].includes(agentRun.status),
  );
  const editable = Boolean(
    state.detail && !immutableStatuses.has(state.detail.summary.status),
  );
  const previewReviewComplete = state.detail?.planningSource?.schemaVersion === 2 &&
    state.detail.planningSource.beats.length > 0 &&
    state.detail.planningSource.beats.every((beat) =>
      previewReview?.beats.some((review) => review.beatId === beat.id && review.status === "passed"),
    );

  const updateDraft = (bundle: PlanningBundle | PlanningBundleV2) => {
    setDraft(bundle.schemaVersion === 1 ? synchronizeBundle(bundle) : bundle);
    setDirty(true);
  };

  const loadArtifact = async (file: string) => {
    if (!state.projectId) return;
    try {
      setArtifactText(await api.artifact(state.projectId, file));
    } catch (error) {
      if (error instanceof ApiError && error.code === "NOT_FOUND" && state.detail?.summary.status === "ingested") {
        setArtifactText("策划包尚未生成\n当前阶段：文档已导入\n操作：在右侧 Agent 中发送“请读取原文并生成完整策划包”，等待 validate_plan 和 save_planning_bundle 完成。");
      } else {
        setArtifactText(apiErrorText(error));
      }
    }
  };

  const chooseArtifact = async (tab: ArtifactTab) => {
    setActiveArtifact(tab);
    if (tab === "文件") await loadArtifact(rawFile);
    else if (tab === "QC") await loadArtifact("outputs/qc.md");
    else setArtifactText("");
  };

  const submitUpload = async () => {
    if (!uploadFile || !projectIdInput.trim()) return;
    setUploading(true);
    setOperationError(null);
    try {
      const response = await api.upload(projectIdInput.trim(), uploadFile);
      await state.refreshProjects();
      state.setProjectId(response.project.summary.projectId);
    } catch (error) {
      setOperationError(apiErrorText(error));
    } finally {
      setUploading(false);
    }
  };

  const savePlanning = async () => {
    if (!state.projectId || !draft) return;
    setSaving(true);
    setOperationError(null);
    try {
      await api.savePlanning(
        state.projectId,
        draft.schemaVersion === 1 ? synchronizeBundle(draft) : draft,
        state.detail?.summary.bundleHash ?? null,
      );
      setDirty(false);
      await state.refreshDetail();
    } catch (error) {
      setOperationError(
        error instanceof ApiError && error.status === 409
          ? `${error.code}: 策划已更新，请刷新后重试。${error.message}`
          : apiErrorText(error),
      );
    } finally {
      setSaving(false);
    }
  };

  const createRevision = async () => {
    const hash = state.detail?.summary.bundleHash;
    if (!state.projectId || !hash) return;
    setOperationError(null);
    try {
      const response = await api.revision(state.projectId, hash);
      await state.refreshProjects();
      state.setProjectId(response.revision.projectId);
    } catch (error) {
      setOperationError(apiErrorText(error));
    }
  };

  const executeAction = async (action: WorkbenchAction) => {
    const hash = state.detail?.summary.bundleHash;
    if (!state.projectId || !hash) return;
    setOperationError(null);
    let imageRegenerationStage: "确认请求" | "新修订 / 图片生成" = "确认请求";
    try {
      let confirmationToken: string | undefined;
      if (protectedActions.has(action)) {
        const confirmation = await api.confirmation(
          state.projectId,
          action,
          hash,
          action === "regenerate-images" ? pendingImageBeatIds : undefined,
        );
        confirmationToken = confirmation.token;
      }
      if (action === "regenerate-images") imageRegenerationStage = "新修订 / 图片生成";
      const response = await api.action(state.projectId, {
        action,
        expectedHash: hash,
        ...(confirmationToken ? { confirmationToken } : {}),
        ...(action === "regenerate-images" ? {beatIds: pendingImageBeatIds} : {}),
      });
      if (action === "regenerate-images" && response.revision?.projectId) {
        await state.refreshProjects();
        state.setProjectId(response.revision.projectId);
        setActiveArtifact("过程");
      }
      setRunningAction(action);
      setActionRun({
        action,
        jobId: response.job.id ?? null,
        status: "running",
      });
      if (action === "preview" || action === "final") setActiveArtifact("过程");
      setPendingAction(null);
      setPendingImageBeatIds([]);
    } catch (error) {
      setOperationError(action === "regenerate-images"
        ? formatImageRegenerationError(imageRegenerationStage, pendingImageBeatIds, error)
        : apiErrorText(error));
    }
  };

  const requestAction = (action: WorkbenchAction) => {
    if (protectedActions.has(action)) setPendingAction(action);
    else void executeAction(action);
  };

  const requestImageRegeneration = (beatIds: string[]) => {
    if (beatIds.length === 0) return;
    setPendingImageBeatIds(beatIds);
    setPendingAction("regenerate-images");
  };

  const acceptDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setUploadFile(event.dataTransfer.files[0] ?? null);
  };

  const sendAgent = async (event: FormEvent) => {
    event.preventDefault();
    if (!state.projectId || !agentText.trim()) return;
    const text = agentText.trim();
    setAgentText("");
    setAgentMessages((current) => [...current, { role: "user", text }]);
    setAgentError(null);
    try {
      const accepted = assertAgentAccepted(await api.sendAgentMessage(
        state.projectId,
        text,
        agentMode,
        agentMode === "design-tuning" ? {
          ...(selectedReviewBeatId ? {selectedBeatId: selectedReviewBeatId} : {}),
          reviewScope: selectedReviewBeatId ? "current" : "failing",
        } : undefined,
      ), agentMode);
      setAgentRun({
        runId: accepted.runId,
        status: "waiting",
        model: state.health.model ?? "Agent",
        startedAt: new Date().toISOString(),
        mode: agentMode,
      });
      setAgentClock(Date.now());
    } catch (error) {
      setAgentError(apiErrorText(error));
    }
  };

  const stopAgent = async () => {
    if (!state.projectId || !agentActive || !agentRun) return;
    const previous = agentRun;
    setAgentRun({ ...agentRun, status: "stopping" });
    setAgentError(null);
    try {
      const result = await api.abortAgent(state.projectId);
      if (!result.aborted) setAgentRun(null);
    } catch (error) {
      setAgentRun(previous);
      setAgentError(apiErrorText(error));
    }
  };

  const renderEditor = () => {
    if (!draft) {
      return (
        <div className="planning-empty">
          <Bot size={24} />
          <p>当前项目还没有策划包，请先让 Agent 完成策划。</p>
        </div>
      );
    }
    if (draft.schemaVersion === 2) {
      const props = {bundle: draft, disabled: !editable, onChange: updateDraft};
      if (activeArtifact === "Brief") return <V2BriefEditor {...props}/>;
      if (activeArtifact === "Claims") return <V2ClaimsEditor {...props}/>;
      if (activeArtifact === "分镜") return <V2StoryboardEditor {...props}/>;
      if (activeArtifact === "旁白") return <V2NarrationEditor {...props}/>;
      if (activeArtifact === "字幕") return <V2SubtitlesEditor {...props}/>;
      return null;
    }
    const props = { bundle: draft, disabled: !editable, onChange: updateDraft };
    if (activeArtifact === "Brief") return <BriefEditor {...props} />;
    if (activeArtifact === "Claims") return <ClaimsEditor {...props} />;
    if (activeArtifact === "分镜") return <StoryboardEditor {...props} />;
    if (activeArtifact === "旁白") return <NarrationEditor {...props} />;
    if (activeArtifact === "字幕") return <SubtitlesEditor {...props} />;
    return null;
  };

  const editorTab = ["Brief", "Claims", "分镜", "旁白", "字幕"].includes(
    activeArtifact,
  );
  const planningDraftLoading = Boolean((state.detail?.planningSource ?? state.detail?.planningBundle) && !draft);
  const proposedEvents = state.events.filter(
    (event) => agentMode === "planning" && event.type === "planning.proposed",
  );
  const handoffEvents = state.events.filter(
    (event) => event.type === "agent.completed" && agentModeFromEvent(event.payload) === agentMode && typeof event.payload.handoff === "string",
  ).slice(-3);

  return (
    <div className="workbench-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">RV</span>
          <strong>Research Video Workbench</strong>
        </div>
        <label className="project-select-label">
          <span className="sr-only">当前项目</span>
          <select
            aria-label="当前项目"
            value={state.projectId}
            onChange={(event) => state.setProjectId(event.target.value)}
          >
            {!state.projects.length && <option value="">暂无项目</option>}
            {state.projects.map((project) => (
              <option key={project.projectId} value={project.projectId}>
                {project.projectId} · {project.title}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden />
        </label>
        <div className="topbar-status">
          {state.detail && (
            <span
              className={`status-badge status-${state.detail.summary.status}`}
            >
              {statusLabels[state.detail.summary.status]}
            </span>
          )}
          <span
            className={`service-indicator ${state.health.piConfigured ? "online" : "offline"}`}
          >
            <Server size={15} />
            {state.health.model ?? "Agent 未配置"}
          </span>
          <button
            className="icon-button agent-toggle"
            title="打开 Agent"
            onClick={() => setAgentOpen(true)}
          >
            <PanelRightOpen size={18} />
          </button>
        </div>
      </header>

      <div className="mobile-panel-tabs" role="tablist" aria-label="工作区面板">
        {[
          ["document", "文档"],
          ["pipeline", "流程"],
          ["agent", "Agent"],
        ].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={panel === id}
            onClick={() => setPanel(id as typeof panel)}
          >
            {label}
          </button>
        ))}
      </div>
      {(state.error || operationError) && (
        <div className="error-banner">{operationError ?? state.error}</div>
      )}

      <main className={`workspace active-${panel}`}>
        <aside className="document-panel panel">
          <div className="panel-heading">
            <FileText size={17} />
            <h2>研究文档</h2>
          </div>
          <div
            className="upload-zone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={acceptDrop}
          >
            <FolderUp size={24} />
            <input
              value={projectIdInput}
              onChange={(event) => setProjectIdInput(event.target.value)}
              placeholder="project-id"
              aria-label="项目 ID"
            />
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.docx,.md,.markdown,.txt"
              hidden
              onChange={(event) =>
                setUploadFile(event.target.files?.[0] ?? null)
              }
            />
            <button
              className="secondary-button"
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={16} />
              选择文件
            </button>
            {uploadFile && <span className="file-name">{uploadFile.name}</span>}
            <button
              className="primary-button"
              disabled={!uploadFile || !projectIdInput || uploading}
              onClick={() => void submitUpload()}
            >
              {uploading ? (
                <RefreshCw className="spin" size={16} />
              ) : (
                <Upload size={16} />
              )}
              导入
            </button>
          </div>
          <section className="source-section">
            <h3>Source 摘要</h3>
            {state.source ? (
              <pre>{state.source.slice(0, 1600)}</pre>
            ) : (
              <p className="muted">暂无可读源文本</p>
            )}
          </section>
          <section className="parameter-list">
            <h3>视频参数</h3>
            <dl>
              <div>
                <dt>画布</dt>
                <dd>
                  {state.detail?.project.output?.width ?? 1920} ×{" "}
                  {state.detail?.project.output?.height ?? 1080}
                </dd>
              </div>
              <div>
                <dt>帧率</dt>
                <dd>{state.detail?.project.output?.fps ?? 30} fps</dd>
              </div>
              <div>
                <dt>时长</dt>
                <dd>
                  {measuredDurationSeconds ?? state.detail?.project.output?.targetDurationSeconds?.join(
                    "–",
                  ) ?? "180–360"}{" "}
                  秒
                </dd>
              </div>
            </dl>
          </section>
        </aside>

        <section className="pipeline-panel panel">
          {!state.loading && !state.projects.length ? (
            <div className="empty-state">
              <FileText size={28} />
              <h2>暂无项目</h2>
              <p>导入研究文档后，制作阶段与策划产物会显示在这里。</p>
            </div>
          ) : state.projectId && !state.detail ? (
            <div className="empty-state" aria-live="polite">
              <RefreshCw className="spin" size={28} />
              <h2>正在加载项目详情</h2>
              <p>策划、运行记录和文件准备完成后会显示在这里。</p>
            </div>
          ) : (
            <>
              <div className="pipeline-heading">
                <div>
                  <span className="eyebrow">当前阶段</span>
                  <h1>
                    {state.detail
                      ? statusLabels[state.detail.summary.status]
                      : "加载中"}
                  </h1>
                </div>
                <span
                  className={
                    state.connected ? "connection online" : "connection offline"
                  }
                >
                  {state.connected ? "事件已连接" : "等待事件"}
                </span>
              </div>
              <ol className="stage-rail" aria-label="视频制作阶段">
                {projectStatuses.map((status, index) => (
                  <li
                    key={status}
                    className={
                      index < currentIndex
                        ? "complete"
                        : index === currentIndex
                          ? "current"
                          : "pending"
                    }
                  >
                    <span>{index + 1}</span>
                    <strong>{statusLabels[status]}</strong>
                  </li>
                ))}
              </ol>
              <div
                className="artifact-tabs"
                role="tablist"
                aria-label="项目产物"
              >
                {artifactTabs.map((tab) => (
                  <button
                    role="tab"
                    aria-selected={activeArtifact === tab}
                    key={tab}
                    onClick={() => void chooseArtifact(tab)}
                  >
                    {tab === "Brief" && planningStats
                      ? `Brief (${planningStats.briefQuestions})`
                      : tab === "Claims" && planningStats
                        ? `Claims (${planningStats.claims})`
                        : tab === "分镜" && planningStats
                          ? `分镜 (${planningStats.scenes})`
                          : tab}
                  </button>
                ))}
              </div>
              <div
                className={`artifact-viewer ${editorTab ? "editor-viewer" : ""} ${activeArtifact === "质量" ? "quality-viewer" : ""}`}
              >
                {activeArtifact === "概览" && (
                  <div className="overview-grid">
                    <div>
                      <span>项目</span>
                      <strong>{state.detail?.summary.title ?? "—"}</strong>
                    </div>
                    <div>
                      <span>状态</span>
                      <strong>
                        {state.detail
                          ? statusLabels[state.detail.summary.status]
                          : "—"}
                      </strong>
                    </div>
                    <div>
                      <span>策划哈希</span>
                      <code>
                        {state.detail?.summary.bundleHash?.slice(0, 12) ?? "—"}
                      </code>
                    </div>
                    <div>
                      <span>Brief 问题</span>
                      <strong>{planningStats?.briefQuestions ?? "—"} 条</strong>
                    </div>
                    <div>
                      <span>Claims</span>
                      <strong>{planningStats?.claims ?? "—"} 条</strong>
                    </div>
                    <div>
                      <span>分镜</span>
                      <strong>{planningStats?.scenes ?? "—"} 个</strong>
                    </div>
                  </div>
                )}
                {editorTab && planningDraftLoading && (
                  <div className="planning-empty" aria-live="polite">
                    <RefreshCw className="spin" size={22} />
                    <p>正在同步策划表单</p>
                  </div>
                )}
                {editorTab && !planningDraftLoading && (
                  <>
                    {renderEditor()}
                    <div className="editor-actions">
                      {editable ? (
                        <button
                          className="primary-button"
                          disabled={!dirty || saving}
                          onClick={() => void savePlanning()}
                        >
                          <Save size={15} />
                          {saving ? "保存中" : "保存策划"}
                        </button>
                      ) : draft ? (
                        <button
                          className="secondary-button"
                          disabled={!state.detail?.summary.bundleHash}
                          onClick={() => void createRevision()}
                        >
                          <RefreshCw size={15} />
                          创建修订以编辑
                        </button>
                      ) : null}
                      {dirty && <span>有未保存变更</span>}
                    </div>
                  </>
                )}
                {activeArtifact === "过程" && state.projectId && (runsLoading ? <div className="planning-empty" aria-live="polite"><RefreshCw className="spin" size={22}/><p>正在读取运行记录</p></div> : <RunWorkspace projectId={state.projectId} runs={runs} selectedRunId={selectedRunId} onSelect={setSelectedRunId} onRetry={requestAction}/>)} 
                {activeArtifact === "文件" && state.projectId && <FileWorkspace projectId={state.projectId} source={state.detail?.project.source} selectedFile={rawFile} text={artifactText} onSelect={(file) => {setRawFile(file); void loadArtifact(file);}}/>}
                {activeArtifact === "QC" && (
                  <pre>{artifactText || "暂无 QC 报告"}</pre>
                )}
                {activeArtifact === "素材" && state.projectId && assetBuildLoading && (
                  <div className="planning-empty" aria-live="polite"><RefreshCw className="spin" size={22}/><p>正在读取素材状态</p></div>
                )}
                {activeArtifact === "素材" && state.projectId && !assetBuildLoading && (
                  <AssetProgress
                    build={assetBuild}
                    projectId={state.projectId}
                    counts={{
                      questions: draft?.brief.questions.length ?? 0,
                      claims: draft?.claims.length ?? 0,
                      scenes: draft ? (draft.schemaVersion === 2 ? draft.beats.length : draft.storyboard.scenes.length) : 0,
                      narration: draft ? (draft.schemaVersion === 2 ? draft.beats.length : draft.narration.scenes.length) : 0,
                      subtitles: draft ? (draft.schemaVersion === 2 ? draft.beats.length : draft.subtitles.scenes.length) : 0,
                    }}
                  />
                )}
                {activeArtifact === "质量" && state.projectId && (
                  <QualityWorkspace
                    projectId={state.projectId}
                    status={state.detail?.summary.status ?? "ingested"}
                    source={state.detail?.planningSource?.schemaVersion === 2 ? state.detail.planningSource : null}
                    quality={qualityReport as Parameters<typeof QualityWorkspace>[0]["quality"]}
                    assets={assetLedger as Parameters<typeof QualityWorkspace>[0]["assets"]}
                    review={Object.fromEntries((previewReview?.beats ?? []).map((beat) => [beat.beatId, beat.status]))}
                    onSelectCandidate={(candidateId) => {
                      void api.selectImageCandidate(state.projectId, candidateId)
                        .then(async () => { await state.refreshDetail(); setActiveArtifact("质量"); })
                        .catch((error) => setOperationError(apiErrorText(error)));
                    }}
                    workspace={reviewWorkspace}
                    onSelectedBeatChange={setSelectedReviewBeatId}
                    draftDiff={reviewDraftDiff}
                    onReviewBeat={(beatId, reviewStatus, scores?: HumanReviewScores, note?: string) => {
                      const hash = state.detail?.summary.bundleHash;
                      const source = state.detail?.planningSource;
                      if (!hash || source?.schemaVersion !== 2) return;
                      const current = new Map((previewReview?.beats ?? []).map((beat) => [beat.beatId, beat]));
                      current.set(beatId, {beatId, status: reviewStatus, ...(scores ? {scores} : {}), ...(note ? {note} : {})});
                      const beats = source.beats.map((beat) => current.get(beat.id) ?? ({beatId: beat.id, status: "pending" as const}));
                      void api.savePreviewReview(state.projectId, hash, beats).then(setPreviewReview).catch((error) => setOperationError(apiErrorText(error)));
                    }}
                    onSaveDraft={(reviewDraft) => {
                      void api.saveReviewDraft(state.projectId, reviewDraft).then((result) => {setReviewWorkspace((current) => current ? {...current, reviewDraft: result.draft} : current); setReviewDraftDiff(result.diff);}).catch((error) => setOperationError(apiErrorText(error)));
                    }}
                    onValidateDraft={(reviewDraft) => {
                      void api.validateReviewDraft(state.projectId, reviewDraft).then((result) => setReviewDraftDiff(result.diff)).catch((error) => setOperationError(apiErrorText(error)));
                    }}
                    onApplyDraft={() => {
                      void api.applyReviewDraft(state.projectId).then(async (result) => {
                        await state.refreshProjects();
                        state.setProjectId(result.projectId);
                        setActiveArtifact("质量");
                      }).catch((error) => setOperationError(apiErrorText(error)));
                    }}
                    onRegenerateImages={requestImageRegeneration}
                    imageRegenerationDisabledReason={state.healthCompatible ? null : "前后端版本不一致，需要重启 Workbench 服务后重试。"}
                    onImageRevisionApplied={(projectId) => {
                      void state.refreshProjects().then(() => {
                        state.setProjectId(projectId);
                        setActiveArtifact("质量");
                      });
                    }}
                    onApprovePreview={() => requestAction("approve-preview")}
                  />
                )}
                {activeArtifact === "预览" && state.projectId && (
                  <div className="preview-pane">
                    <video
                      controls
                      src={api.mediaUrl(state.projectId, "outputs/preview.mp4")}
                    >
                      <track kind="captions" />
                    </video>
                    <img
                      src={api.mediaUrl(
                        state.projectId,
                        "outputs/contact-sheet.jpg",
                      )}
                      alt="预览接触表"
                    />
                    {state.detail?.summary.status === "final_ready" && (
                      <a
                        className="secondary-button"
                        href={api.mediaUrl(
                          state.projectId,
                          "outputs/final-1080p.mp4",
                        )}
                        download
                      >
                        <Download size={15} />
                        下载成片
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="action-bar" aria-label="项目动作">
                <div>
                  <strong>
                    {runningAction
                      ? `${actionLabels[runningAction]}运行中`
                      : actionRun?.status === "failed"
                        ? `${actionLabels[actionRun.action]}失败`
                        : actionRun?.status === "completed"
                          ? "阶段已完成"
                          : "下一步"}
                  </strong>
                  <span>
                    {actionRun?.status === "failed"
                      ? actionRun.error
                      : state.detail?.summary.bundleHash
                      ? `Hash ${state.detail.summary.bundleHash.slice(0, 12)}`
                      : "缺少策划 Hash"}
                  </span>
                </div>
                <div>
                  {runningAction && (
                    <button
                      className="secondary-button"
                      onClick={() => {
                        if (!state.projectId) return;
                        void api
                          .abortPipeline(state.projectId)
                          .catch((error) =>
                            setOperationError(apiErrorText(error)),
                          )
                          .finally(() => setRunningAction(null));
                      }}
                    >
                      <CircleStop size={15} />
                      停止
                    </button>
                  )}
                  {!runningAction && actionRun?.status === "failed" && (
                    <button
                      className="primary-button"
                      disabled={!state.detail?.summary.bundleHash}
                      onClick={() => requestAction(actionRun.action)}
                    >
                      {retryLabels[actionRun.action]}
                    </button>
                  )}
                  {!runningAction && actionRun?.status !== "failed" &&
                    state.detail?.summary.availableActions.map((action) => (
                      <button
                        className="primary-button"
                        key={action}
                        disabled={!state.detail?.summary.bundleHash || (action === "approve-preview" && !previewReviewComplete)}
                        onClick={() => requestAction(action as WorkbenchAction)}
                      >
                        {actionLabels[action as WorkbenchAction]}
                      </button>
                    ))}
                </div>
              </div>
              <details className="event-log">
                <summary className="section-title">
                  <strong>技术日志</strong>
                  <span>{state.events.length}</span>
                </summary>
                <div className="event-lines">
                  {state.events.length ? (
                    state.events.slice(-12).map((event) => (
                      <div key={event.seq}>
                        <time>
                          {new Date(event.timestamp).toLocaleTimeString()}
                        </time>
                        <strong>{event.type}</strong>
                        <span>
                          {String(
                            event.payload.line ?? event.payload.action ?? "",
                          )}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="muted">暂无事件</p>
                  )}
                </div>
              </details>
            </>
          )}
        </section>

        <aside
          className={`agent-panel panel ${agentOpen ? "drawer-open" : ""}`}
        >
          <div className="panel-heading">
            <Bot size={18} />
            <h2>{agentMode === "planning" ? "策划 Agent" : "设计调优 Agent"}</h2>
            <span
              className={`dot ${state.health.piConfigured ? "online" : "offline"}`}
            />
          </div>
          <div className="agent-mode-tabs" role="tablist" aria-label="Agent 模式">
            <button role="tab" aria-selected={agentMode === "planning"} disabled={agentActive} onClick={() => setAgentMode("planning")}>策划 Agent</button>
            <button role="tab" aria-selected={agentMode === "design-tuning"} disabled={agentActive || state.detail?.planningSource?.schemaVersion !== 2} onClick={() => setAgentMode("design-tuning")}>设计调优 Agent</button>
          </div>
          <div className={`agent-run-status status-${agentRun?.status ?? "idle"}`}>
            <div>
              <strong>{agentStatusLabel}</strong>
                <span>{agentRun?.model ?? state.health.model ?? "Agent 未配置"}</span>
                {agentRequest && agentRequest.attempt > 0 && (
                  <small>
                    请求 #{agentRequest.attempt} · 上下文 {agentRequest.messageCount} 条 / {agentRequest.inputChars.toLocaleString()} 字符
                    {agentRequest.providerStatus ? ` · HTTP ${agentRequest.providerStatus}` : ""}
                  </small>
                )}
            </div>
            {agentRun && (
              <time>{durationLabel(elapsedMs)}</time>
            )}
          </div>
          <div className="agent-thread">
            {agentMessages.map((message, index) => (
              <div
                className={`agent-message role-${message.role ?? "unknown"}`}
                key={`${message.role}-${index}`}
              >
                {message.text}
              </div>
            ))}
            {agentDeltas && (
              <div className="agent-message role-assistant">{agentDeltas}</div>
            )}
            {agentTools.map((tool) => (
                <div className={`tool-call status-${tool.status}`} key={tool.key}>
                  <div>
                    <strong>{agentToolLabels[tool.toolName] ?? "执行工具"}</strong>
                    <code>{tool.toolName}</code>
                  </div>
                  <span>
                    {tool.status === "completed" ? "完成" : tool.status === "error" ? "失败" : "运行中"}
                    {tool.durationMs !== undefined ? ` · ${durationLabel(tool.durationMs)}` : ""}
                  </span>
                </div>
              ))}
            {agentRetries.map((event) => (
              <div className="proposal-line" key={event.seq}>
                上游请求失败，正在自动重试第 {String(event.payload.attempt ?? "")} 次
                {event.payload.requestId ? ` · ${String(event.payload.requestId)}` : ""}
              </div>
            ))}
            {handoffEvents.map((event) => (
              <div className="workbench-handoff" key={event.seq}>
                {String(event.payload.handoff)}
              </div>
            ))}
            {proposedEvents.map((event) => (
              <div className="proposal-line" key={event.seq}>
                Agent 提议：
                {actionLabels[
                  String(event.payload.action) as WorkbenchAction
                ] ?? String(event.payload.action)}
              </div>
            ))}
            {!agentMessages.length && !agentDeltas && (
              <p className="muted">Agent 会话尚未开始</p>
            )}
            {agentError && <p className="inline-error">{agentError}</p>}
          </div>
          <form
            className="agent-composer"
            onSubmit={(event) => void sendAgent(event)}
          >
            <textarea
              aria-label="Agent 消息"
              value={agentText}
              maxLength={4000}
              onChange={(event) => setAgentText(event.target.value)}
              placeholder={agentMode === "planning" ? "提出策划问题" : "描述需要修复的可读性、对比度或排版问题"}
            />
            <div>
              <button
                type="button"
                className="icon-button"
                title="停止 Agent"
                disabled={!agentActive}
                onClick={() => void stopAgent()}
              >
                <CircleStop size={18} />
              </button>
              <button
                className="primary-button"
                disabled={!agentText.trim() || !state.health.piConfigured || Boolean(agentRun && !terminalAgentStatuses.has(agentRun.status))}
              >
                <Send size={16} />
                发送
              </button>
            </div>
          </form>
        </aside>
        {agentOpen && (
          <button
            className="drawer-scrim"
            aria-label="关闭 Agent"
            onClick={() => setAgentOpen(false)}
          />
        )}
      </main>

      {pendingAction && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="confirmation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <div className="modal-heading">
              <h2 id="confirm-title">确认{actionLabels[pendingAction]}</h2>
              <button
                className="icon-button"
                title="关闭"
                onClick={() => setPendingAction(null)}
              >
                <X size={17} />
              </button>
            </div>
            <dl>
              <div>
                <dt>动作</dt>
                <dd>{pendingAction}</dd>
              </div>
              <div>
                <dt>当前 Hash</dt>
                <dd>
                  <code>{state.detail?.summary.bundleHash ?? "缺失"}</code>
                </dd>
              </div>
            </dl>
            {pendingAction === "assets" && (
              <p className="cost-warning">
                此操作会调用付费 TTS 与素材生成服务。
              </p>
            )}
            {pendingAction === "regenerate-images" && (
              <p className="cost-warning">
                将为 {pendingImageBeatIds.join("、")} 创建新修订并调用 Gemini 图片模型；配音、字幕、音乐与其他图片保持不变。
              </p>
            )}
            <div className="modal-actions">
              <button
                className="secondary-button"
                onClick={() => setPendingAction(null)}
              >
                取消
              </button>
              <button
                className="primary-button"
                disabled={!state.detail?.summary.bundleHash}
                onClick={() => void executeAction(pendingAction)}
              >
                确认并继续
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
