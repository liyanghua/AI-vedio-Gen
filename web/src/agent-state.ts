import type {AgentMode, RunRecord} from "../../shared";
import {
  REQUIRED_WORKBENCH_CAPABILITIES,
  WORKBENCH_CONTRACT_VERSION,
  WORKBENCH_PROTOCOL_VERSION,
} from "../../shared/workbench-protocol";
import type {Health} from "./types";

export interface AgentAccepted {
  accepted: true;
  runId: string;
  mode: AgentMode;
}

export type AgentWaitingPhase = "connecting" | "http-connected" | "processing" | "slow";

export const agentModeFromEvent = (payload: Record<string, unknown>): AgentMode =>
  payload.mode === "design-tuning" ? "design-tuning" : "planning";

export const assertCompatibleHealth = (health: Health): Health => {
  if (
    health.protocolVersion !== WORKBENCH_PROTOCOL_VERSION ||
    health.contractVersion !== WORKBENCH_CONTRACT_VERSION ||
    REQUIRED_WORKBENCH_CAPABILITIES.some((capability) => !health.capabilities.includes(capability))
  ) {
    throw new Error("前后端版本不一致，需要重启 Workbench 服务后重试。");
  }
  return health;
};

export const assertAgentAccepted = (response: AgentAccepted, expectedMode: AgentMode): AgentAccepted => {
  if (response.mode !== expectedMode) {
    throw new Error("前后端版本不一致，需要重启 Workbench 服务后重试。");
  }
  return response;
};

export const reconcileAgentRun = (run: RunRecord): {status: "completed" | "aborted" | "error"; error?: string} | null => {
  if (run.status === "completed") return {status: "completed"};
  if (run.status === "aborted") return {status: "aborted"};
  if (run.status === "failed") return {status: "error", error: run.error?.message ?? "Agent 运行失败。"};
  if (run.status === "interrupted") return {status: "error", error: "Agent 运行被服务重启中断，可重新发送。"};
  return null;
};

export const waitingPhaseLabel = (
  mode: AgentMode,
  status: string | undefined,
  elapsedMs: number,
  phase?: AgentWaitingPhase,
): string | null => {
  if (mode !== "design-tuning" || status !== "waiting") return null;
  if (phase === "http-connected") return "HTTP 已连接，等待首个输出";
  if (phase === "processing") return "模型处理中（30 秒）";
  if (phase === "slow") return "上游响应较慢（90 秒）";
  if (phase === "connecting") return "正在连接模型并等待首个输出";
  if (elapsedMs >= 120_000) return "本次请求已超时，正在自动重试";
  if (elapsedMs >= 90_000) return "上游响应较慢，仍在等待模型";
  if (elapsedMs >= 30_000) return "模型处理中，已等待超过 30 秒";
  return "正在连接模型并等待首个输出";
};
