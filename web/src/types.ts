import type { PlanningBundle, PlanningBundleV2, RunRecord } from "../../shared";
export type { RunRecord };

export const projectStatuses = [
  "created",
  "ingested",
  "planned",
  "awaiting_approval",
  "approved",
  "assets_ready",
  "preview_ready",
  "technical_qc_passed",
  "awaiting_preview_approval",
  "qc_passed",
  "final_ready",
] as const;

export type ProjectStatus = (typeof projectStatuses)[number];

export interface ProjectSummary {
  schemaVersion: 1;
  projectId: string;
  title: string;
  status: ProjectStatus;
  bundleHash: string | null;
  revision: number | null;
  baseProjectId: string | null;
  updatedAt: string;
  availableActions: string[];
}

export interface ProjectDetail {
  summary: ProjectSummary;
  project: {
    id: string;
    title: string;
    source?: { file?: string; format?: string; sha256?: string };
    output?: {
      width?: number;
      height?: number;
      fps?: number;
      targetDurationSeconds?: number[];
    };
  };
  state: {
    status: ProjectStatus;
    history?: Array<{ status: string; at: string }>;
    lastError?: {
      stage: string;
      message: string;
      at: string;
    };
  };
  planningBundle: PlanningBundle | null;
  planningSource?: PlanningBundle | PlanningBundleV2 | null;
}

export interface WorkbenchEvent {
  seq: number;
  timestamp: string;
  projectId: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
  stage?: string | null;
  jobId?: string | null;
}

export interface Health {
  piConfigured: boolean;
  model: string | null;
  protocolVersion: number;
  contractVersion: string;
  buildVersion: string;
  serverInstanceId: string;
  startedAt: string;
  capabilities: string[];
}

export interface AgentSession {
  messages: Array<{
    role?: string;
    content?: string | Array<{ type?: string; text?: string }>;
    [key: string]: unknown;
  }>;
  run: {
    runId: string;
    status: "running" | "stopping";
    model: string;
    startedAt: string;
    activeTool?: string;
    mode: "planning" | "design-tuning";
  } | null;
}

export interface UploadResponse {
  project: ProjectDetail;
  event: WorkbenchEvent;
}
