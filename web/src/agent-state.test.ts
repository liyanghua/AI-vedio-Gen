import {describe, expect, it} from "vitest";
import type {RunRecord} from "../../shared";
import {agentModeFromEvent, assertAgentAccepted, assertCompatibleHealth, reconcileAgentRun, waitingPhaseLabel} from "./agent-state";

const run = (status: RunRecord["status"]): RunRecord => ({
  schemaVersion: 1,
  runId: "run-1",
  projectId: "demo-project",
  kind: "agent-design-tuning",
  status,
  startedAt: "2026-07-22T00:00:00.000Z",
  updatedAt: "2026-07-22T00:00:01.000Z",
  inputHash: "a".repeat(64),
  model: "aicodemirror/gpt-5.6-sol",
  stages: [],
  artifacts: [],
  retries: 0,
});

describe("Agent protocol state", () => {
  it("treats legacy events without a mode as planning only", () => {
    expect(agentModeFromEvent({})).toBe("planning");
    expect(agentModeFromEvent({mode: "design-tuning"})).toBe("design-tuning");
  });

  it("rejects a legacy or mismatched accepted response before waiting", () => {
    expect(() => assertAgentAccepted({accepted: true, runId: "run-1"} as never, "design-tuning"))
      .toThrow(/前后端版本不一致/);
    expect(() => assertAgentAccepted({accepted: true, runId: "run-1", mode: "planning"}, "design-tuning"))
      .toThrow(/前后端版本不一致/);
  });

  it("rejects a legacy health response before enabling the Agent", () => {
    expect(() => assertCompatibleHealth({piConfigured: true, model: "old"} as never)).toThrow(/前后端版本不一致/);
    expect(assertCompatibleHealth({
      piConfigured: true,
      model: "new",
      protocolVersion: 3,
      contractVersion: "2026-07-23.reference-image-workbench-v1",
      buildVersion: "test-build",
      serverInstanceId: "server",
      startedAt: "now",
      capabilities: ["design-tuning", "design-tuning-tools-v2", "image-regeneration-v1", "reference-image-workbench-v1"],
    }).protocolVersion).toBe(3);
  });

  it("rejects a backend that cannot execute the current image-regeneration contract", () => {
    expect(() => assertCompatibleHealth({
      piConfigured: true,
      model: "old",
      protocolVersion: 2,
      contractVersion: "legacy",
      buildVersion: "old-build",
      serverInstanceId: "server",
      startedAt: "now",
      capabilities: ["design-tuning"],
    })).toThrow("前后端版本不一致，需要重启 Workbench 服务后重试。");
  });

  it("recovers terminal UI state from a persisted run record", () => {
    expect(reconcileAgentRun(run("completed"))).toEqual({status: "completed"});
    expect(reconcileAgentRun({...run("failed"), error: {code: "AGENT_FAILED", message: "upstream timeout", at: "2026-07-22T00:00:01.000Z"}}))
      .toEqual({status: "error", error: "upstream timeout"});
    expect(reconcileAgentRun(run("aborted"))).toEqual({status: "aborted"});
    expect(reconcileAgentRun(run("interrupted"))).toEqual({status: "error", error: "Agent 运行被服务重启中断，可重新发送。"});
  });

  it("shows bounded design-agent waiting phases", () => {
    expect(waitingPhaseLabel("design-tuning", "waiting", 10_000)).toContain("首个输出");
    expect(waitingPhaseLabel("design-tuning", "waiting", 30_000)).toContain("30 秒");
    expect(waitingPhaseLabel("design-tuning", "waiting", 90_000)).toContain("较慢");
    expect(waitingPhaseLabel("design-tuning", "waiting", 120_000)).toContain("自动重试");
    expect(waitingPhaseLabel("planning", "waiting", 120_000)).toBeNull();
    expect(waitingPhaseLabel("design-tuning", "waiting", 0, "http-connected")).toBe("HTTP 已连接，等待首个输出");
    expect(waitingPhaseLabel("design-tuning", "waiting", 0, "processing")).toBe("模型处理中（30 秒）");
    expect(waitingPhaseLabel("design-tuning", "waiting", 0, "slow")).toBe("上游响应较慢（90 秒）");
  });
});
