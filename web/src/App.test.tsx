// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { api } from "./api";
import type { PlanningBundle, PlanningBundleV2 } from "../../shared";
import type { Health, ProjectDetail, ProjectSummary, WorkbenchEvent } from "./types";

vi.mock("./api", () => ({
  apiErrorText: (error: unknown) => error instanceof Error ? error.message : "请求失败",
  api: {
    health: vi.fn(),
    projects: vi.fn(),
    project: vi.fn(),
    artifact: vi.fn(),
    artifactUrl: vi.fn(
      (projectId: string, file: string) => `/artifact/${projectId}/${file}`,
    ),
    mediaUrl: vi.fn(
      (projectId: string, file: string) => `/media/${projectId}/${file}`,
    ),
    previewReview: vi.fn(),
    savePreviewReview: vi.fn(),
    reviewWorkspace: vi.fn(),
    shotRecipes: vi.fn(),
    previewBeat: vi.fn(),
    selectImageCandidate: vi.fn(),
    saveReviewDraft: vi.fn(),
    validateReviewDraft: vi.fn(),
    applyReviewDraft: vi.fn(),
    upload: vi.fn(),
    savePlanning: vi.fn(),
    confirmation: vi.fn(),
    action: vi.fn(),
    revision: vi.fn(),
    sendAgentMessage: vi.fn(),
    abortAgent: vi.fn(),
    abortPipeline: vi.fn(),
    runs: vi.fn(),
    run: vi.fn(),
    runArtifactUrl: vi.fn((projectId: string, runId: string, artifactId: string) => `/runs/${projectId}/${runId}/${artifactId}`),
    originalSourceUrl: vi.fn((projectId: string, download = false) => `/source/${projectId}${download ? "?download=1" : ""}`),
    assetStatus: vi.fn(),
    agentSession: vi.fn(),
    openEvents: vi.fn(() => () => undefined),
  },
}));

const summary = (projectId: string, title: string): ProjectSummary => ({
  schemaVersion: 1,
  projectId,
  title,
  status: "awaiting_approval",
  bundleHash: "a".repeat(64),
  revision: null,
  baseProjectId: null,
  updatedAt: "2026-07-19T00:00:00.000Z",
  availableActions: ["approve"],
});

const health = (piConfigured = true, model: string | null = "test-model"): Health => ({
  piConfigured,
  model,
  protocolVersion: 3,
  contractVersion: "2026-07-23.reference-image-workbench-v1",
  buildVersion: "motionkit-local-1.0.0",
  serverInstanceId: "test-server",
  startedAt: "2026-07-22T00:00:00.000Z",
  capabilities: ["design-tuning", "design-tuning-tools-v2", "image-regeneration-v1", "reference-image-workbench-v1", "agent-run-recovery", "workbench-issue-handoff"],
});

const detail = (projectId: string, title: string): ProjectDetail => ({
  summary: summary(projectId, title),
  project: {
    id: projectId,
    title,
    output: {
      width: 1920,
      height: 1080,
      fps: 30,
      targetDurationSeconds: [180, 360],
    },
  },
  state: { status: "awaiting_approval", history: [] },
  planningBundle: null,
});

const planningBundle = (projectId = "demo-project"): PlanningBundle => {
  const scenes: PlanningBundle["storyboard"]["scenes"] = Array.from(
    { length: 6 },
    (_, index) => ({
      id: `scene-${index + 1}`,
      kind: "statement" as const,
      title: `Scene ${index + 1}`,
      narration: `Narration ${index + 1}`,
      subtitleSegments: [
        { text: `Subtitle ${index + 1}`, startSeconds: 0, endSeconds: 1 },
      ],
      plannedDurationSeconds: 2,
      sourceClaimIds: ["claim-1"],
      data: { body: `Body ${index + 1}` },
    }),
  );
  return {
    schemaVersion: 1,
    brief: {
      schemaVersion: 1,
      status: "complete",
      projectId,
      title: "Demo",
      audience: ["Operators"],
      questions: ["What changed?"],
      coreMessage: "Evidence first",
      terminology: ["ROI"],
      cta: null,
    },
    claims: [
      {
        id: "claim-1",
        claimType: "fact",
        statement: "Fact",
        sourceQuote: "Quote",
        sourceLocator: "Page 1",
      },
    ],
    storyboard: { schemaVersion: 1, projectId, scenes },
    narration: {
      schemaVersion: 1,
      projectId,
      scenes: scenes.map((scene) => ({
        sceneId: scene.id,
        text: scene.narration,
      })),
    },
    imagePrompts: { schemaVersion: 1, projectId, prompts: [] },
    subtitles: {
      schemaVersion: 1,
      projectId,
      scenes: scenes.map((scene) => ({
        sceneId: scene.id,
        segments: scene.subtitleSegments,
      })),
    },
    timeline: {
      fps: 30,
      width: 1920,
      height: 1080,
      entries: scenes.map((scene, index) => ({
        sceneId: scene.id,
        startFrame: index * 60,
        endFrame: (index + 1) * 60,
      })),
    },
  };
};

const planningBundleV2 = (projectId = "demo-project"): PlanningBundleV2 => {
  const v1 = planningBundle(projectId);
  return {
    schemaVersion: 2,
    brief: v1.brief,
    claims: v1.claims,
    chapters: Array.from({length: 6}, (_, index) => ({
      id: `chapter-${index + 1}`,
      title: `Chapter ${index + 1}`,
      purpose: `Question ${index + 1}`,
    })),
    beats: Array.from({length: 12}, (_, index) => ({
      id: `beat-${index + 1}`,
      chapterId: `chapter-${index % 6 + 1}`,
      purpose: `Purpose ${index + 1}`,
      message: `Message ${index + 1}`,
      narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}段解释`, captionText: `第${index + 1}段`}],
      sourceClaimIds: ["claim-1"],
      plannedDurationSeconds: 5,
      visualStrategy: "infographic",
      visualData: {kind: "statement", body: `Message ${index + 1}`},
      assetRequest: null,
    })),
    imagePrompts: {schemaVersion: 1, projectId, prompts: []},
  };
};

const detailWithPlanning = (
  status: ProjectSummary["status"] = "awaiting_approval",
): ProjectDetail => ({
  ...detail("demo-project", "Demo"),
  summary: {
    ...summary("demo-project", "Demo"),
    status,
    availableActions:
      status === "awaiting_approval"
        ? ["approve"]
        : status === "approved"
          ? ["assets"]
          : [],
  },
  state: { status, history: [] },
  planningBundle: planningBundle(),
});

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  });
  vi.mocked(api.agentSession).mockResolvedValue({ messages: [], run: null });
  vi.mocked(api.assetStatus).mockRejectedValue(new Error("ASSET_STATUS_NOT_FOUND"));
  vi.mocked(api.runs).mockResolvedValue({ runs: [], nextCursor: null });
  vi.mocked(api.previewReview).mockResolvedValue({schemaVersion: 1, projectId: "demo-project", inputHash: "a".repeat(64), updatedAt: "2026-07-20T00:00:00.000Z", beats: []});
  vi.mocked(api.reviewWorkspace).mockRejectedValue(new Error("DIRECTOR_NOT_AVAILABLE"));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Research Video Workbench", () => {
  it("keeps projects readable but disables image regeneration for an incompatible backend", async () => {
    const ready = detailWithPlanning("awaiting_preview_approval");
    const source = planningBundleV2();
    source.beats[0]!.visualStrategy = "generated-image";
    source.beats[0]!.assetRequest = {prompt: "enterprise team", required: false, candidates: 2};
    ready.planningSource = source;
    vi.mocked(api.health).mockRejectedValue(new Error("前后端版本不一致，需要重启 Workbench 服务后重试。"));
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");

    render(<App />);
    expect(await screen.findByText(/需要重启 Workbench 服务/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("tab", {name: "质量"}));
    const regenerate = await screen.findByRole("button", {name: "重新生成本段图片"});
    expect(regenerate).toBeDisabled();
    expect(api.action).not.toHaveBeenCalled();
  });

  it("shows current and historical runs with progress, ETA, and artifacts", async () => {
    const ready = detailWithPlanning("assets_ready");
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.runs).mockResolvedValue({ runs: [{
      schemaVersion: 1, runId: "run-preview", projectId: "demo-project", kind: "preview", status: "running",
      startedAt: "2026-07-20T00:00:00.000Z", updatedAt: "2026-07-20T00:00:10.000Z", inputHash: "a".repeat(64),
      currentStage: "rendering", progress: { completed: 120, total: 240, unit: "frames", percent: 50, elapsedMs: 10_000, estimatedRemainingMs: 10_000 },
      stages: [{ id: "rendering", label: "帧渲染", status: "running", startedAt: "2026-07-20T00:00:01.000Z" }],
      artifacts: [{ artifactId: "preview", label: "预览", kind: "video", file: "preview.mp4", available: true }], retries: 0, recoveryAction: "preview",
    }], nextCursor: null });
    render(<App />);
    await waitFor(() => expect(api.runs).toHaveBeenCalledWith("demo-project"));
    fireEvent.click(await screen.findByRole("tab", { name: "过程" }));
    expect(await screen.findByText("预览生成中")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText(/预计剩余 10 秒/)).toBeInTheDocument();
    expect(screen.getAllByText("run-preview")).toHaveLength(2);
  });

  it("replaces the ambiguous original tab with an inline PDF file center", async () => {
    const ready = detailWithPlanning();
    ready.project.source = { file: "source/original.pdf", format: "pdf", sha256: "a".repeat(64) };
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("normalized source");
    render(<App />);
    await screen.findByText("待批准");
    expect(screen.queryByRole("tab", { name: "原始" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("tab", { name: "文件" }));
    expect(await screen.findByTitle("原始 PDF")).toHaveAttribute("data", "/source/demo-project");
    expect(screen.getByRole("link", { name: "下载原文件" })).toHaveAttribute("href", "/source/demo-project?download=1");
    expect(screen.getByText("派生文件")).toBeInTheDocument();
  });

  it("keeps project artifacts behind an explicit loading state until detail is ready", async () => {
    let resolveDetail!: (value: ProjectDetail) => void;
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([summary("demo-project", "Demo")]);
    vi.mocked(api.project).mockImplementation(() => new Promise((resolve) => { resolveDetail = resolve; }));

    render(<App />);

    expect(await screen.findByText("正在加载项目详情")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "文件" })).not.toBeInTheDocument();
    await waitFor(() => expect(api.project).toHaveBeenCalledWith("demo-project"));
    resolveDetail(detailWithPlanning());
    expect(await screen.findByRole("tab", { name: "文件" })).toBeInTheDocument();
  });

  it("shows a useful empty state when no projects exist", async () => {
    vi.mocked(api.health).mockResolvedValue(health(false, null));
    vi.mocked(api.projects).mockResolvedValue([]);

    render(<App />);

    expect(await screen.findByText("暂无项目")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /选择文件/i }),
    ).toBeInTheDocument();
  });

  it("loads projects, switches selection, and renders all pipeline stages", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([
      summary("project-one", "Project One"),
      summary("project-two", "Project Two"),
    ]);
    vi.mocked(api.project).mockImplementation(async (id) =>
      id === "project-one"
        ? detail(id, "Project One")
        : detail(id, "Project Two"),
    );
    vi.mocked(api.artifact).mockResolvedValue("Normalized source excerpt");

    render(<App />);

    const selector = await screen.findByLabelText("当前项目");
    fireEvent.change(selector, { target: { value: "project-two" } });
    await waitFor(() =>
      expect(api.project).toHaveBeenCalledWith("project-two"),
    );
    expect(localStorage.getItem("workbench.projectId")).toBe("project-two");
    const rail = await screen.findByLabelText("视频制作阶段");
    expect(within(rail).getAllByRole("listitem")).toHaveLength(11);
    expect(within(rail).getByText("技术质检通过")).toBeInTheDocument();
    expect(within(rail).getByText("待批准预览")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Agent 消息" }),
    ).toBeInTheDocument();
    expect(within(selector).getByRole("option", { name: /project-two · Project Two/i })).toBeInTheDocument();
  });

  it("shows project id and planning counts from the same selected bundle", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([summary("model-acceptance-56", "input")]);
    vi.mocked(api.project).mockResolvedValue({
      ...detailWithPlanning(),
      summary: { ...summary("model-acceptance-56", "input"), status: "awaiting_approval", availableActions: ["approve"] },
      project: { ...detailWithPlanning().project, id: "model-acceptance-56", title: "input" },
      planningBundle: { ...planningBundle("model-acceptance-56"), brief: { ...planningBundle("model-acceptance-56").brief, questions: ["Q1", "Q2", "Q3"] }, claims: [planningBundle("model-acceptance-56").claims[0]!, { ...planningBundle("model-acceptance-56").claims[0]!, id: "claim-2" }] },
    });
    vi.mocked(api.artifact).mockResolvedValue("source");

    render(<App />);

    expect(await screen.findByRole("option", { name: /model-acceptance-56 · input/i })).toBeInTheDocument();
    expect((await screen.findAllByText("待批准")).length).toBeGreaterThan(0);
    expect(screen.getByText("3 条")).toBeInTheDocument();
    expect(screen.getByText("2 条")).toBeInTheDocument();
  });

  it("shows measured preview duration and hides final download before final render", async () => {
    const ready = detailWithPlanning("awaiting_preview_approval");
    ready.summary.availableActions = ["approve-preview"];
    ready.planningBundle = {
      ...planningBundle(),
      timeline: {
        fps: 30,
        width: 1920,
        height: 1080,
        entries: [{ sceneId: "scene-1", startFrame: 0, endFrame: 2640 }],
      },
    };
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");

    render(<App />);

    expect(await screen.findByText("88 秒")).toBeInTheDocument();
    expect(screen.getAllByRole("button", {name: "批准预览"}).every((button) => button.hasAttribute("disabled"))).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "质量" }));
    expect(document.querySelector(".artifact-viewer.quality-viewer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "预览" }));
    expect(screen.queryByRole("link", { name: "下载成片" })).not.toBeInTheDocument();
  });

  it("provides responsive panel tabs without hiding core navigation", async () => {
    vi.mocked(api.health).mockResolvedValue(health(false, null));
    vi.mocked(api.projects).mockResolvedValue([]);
    render(<App />);

    const navigation = await screen.findByRole("tablist", {
      name: "工作区面板",
    });
    expect(within(navigation).getAllByRole("tab")).toHaveLength(3);
    fireEvent.click(within(navigation).getByRole("tab", { name: "Agent" }));
    expect(
      within(navigation).getByRole("tab", { name: "Agent" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("edits Brief and saves the mirrored planning bundle with expectedHash", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([
      summary("demo-project", "Demo"),
    ]);
    vi.mocked(api.project).mockResolvedValue(detailWithPlanning());
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.savePlanning).mockResolvedValue({
      project: {
        ...summary("demo-project", "Demo"),
        bundleHash: "b".repeat(64),
      },
      event: {
        seq: 1,
        timestamp: "2026-07-19T00:00:00.000Z",
        projectId: "demo-project",
        source: "api",
        type: "bundle.updated",
        payload: { bundleHash: "b".repeat(64) },
      },
    });

    render(<App />);
    await screen.findByText("待批准");
    fireEvent.click(await screen.findByRole("tab", { name: /^Brief \(1\)$/ }));
    fireEvent.change(await screen.findByLabelText("受众"), {
      target: { value: "Operators\nInvestors" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存策划" }));

    await waitFor(() =>
      expect(api.savePlanning).toHaveBeenCalledWith(
        "demo-project",
        expect.objectContaining({
          brief: expect.objectContaining({
            audience: ["Operators", "Investors"],
          }),
        }),
        "a".repeat(64),
      ),
    );
  });

  it("preserves V2 chapters and beats when a planning edit is saved", async () => {
    const ready = detailWithPlanning();
    ready.planningSource = planningBundleV2();
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.savePlanning).mockResolvedValue({project: ready.summary, event: {
      seq: 1, timestamp: "2026-07-20T00:00:00.000Z", projectId: "demo-project",
      source: "api", type: "bundle.updated", payload: {},
    }});

    render(<App />);
    await screen.findByText("待批准");
    fireEvent.click(await screen.findByRole("tab", {name: /^Brief \(1\)$/}));
    fireEvent.change(await screen.findByLabelText("受众"), {target: {value: "Operators\nEditors"}});
    fireEvent.click(screen.getByRole("button", {name: "保存策划"}));

    await waitFor(() => expect(api.savePlanning).toHaveBeenCalledWith(
      "demo-project",
      expect.objectContaining({schemaVersion: 2, beats: expect.any(Array)}),
      "a".repeat(64),
    ));
    const saved = vi.mocked(api.savePlanning).mock.calls.at(-1)?.[1] as PlanningBundleV2;
    expect(saved.beats).toHaveLength(12);
    expect(saved.brief.audience).toEqual(["Operators", "Editors"]);
  });

  it("creates a revision before editing an approved project", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([
      {
        ...summary("demo-project", "Demo"),
        status: "approved",
        availableActions: ["assets"],
      },
    ]);
    vi.mocked(api.project).mockResolvedValue(detailWithPlanning("approved"));
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.revision).mockResolvedValue({
      revision: { projectId: "demo-project-r2" },
    });

    render(<App />);
    await screen.findByText("已批准");
    fireEvent.click(await screen.findByRole("tab", { name: /^Brief \(1\)$/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: "创建修订以编辑" }),
    );

    await waitFor(() =>
      expect(api.revision).toHaveBeenCalledWith("demo-project", "a".repeat(64)),
    );
    expect(api.projects).toHaveBeenCalledTimes(2);
  });

  it("confirms paid assets before starting the protected action", async () => {
    const approved = detailWithPlanning("approved");
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([approved.summary]);
    vi.mocked(api.project).mockResolvedValue(approved);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.confirmation).mockResolvedValue({ token: "confirm-token" });
    vi.mocked(api.action).mockResolvedValue({ job: { status: "running" } });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "生成素材" }));
    expect(screen.getByText(/付费 TTS/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认并继续" }));

    await waitFor(() => expect(api.action).toHaveBeenCalled());
    expect(
      vi.mocked(api.confirmation).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(api.action).mock.invocationCallOrder[0]!);
  });

  it("shows a persistent asset workspace with stage and scene details", async () => {
    const ready = detailWithPlanning("assets_ready");
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.assetStatus).mockResolvedValue({
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "a".repeat(64),
      model: "x-ai/grok-voice-tts-1.0",
      voice: "Ara",
      stage: "commit",
      status: "completed",
      startedAt: "2026-07-20T00:00:00.000Z",
      updatedAt: "2026-07-20T00:01:00.000Z",
      completedAt: "2026-07-20T00:01:00.000Z",
      scenes: [{
        sceneId: "scene-1", index: 0, total: 1, title: "Scene 1",
        status: "completed", narrationChars: 20, subtitleCount: 1,
        sourceClaimIds: ["claim-1"], attempts: 1,
        finalFile: "audio/narration/final/s01.mp3",
        finalDurationSeconds: 3, tempo: 1, timelineFrames: 102,
      }],
      imageFallbacks: [],
      music: { file: "audio/music/ambient-bed.mp3", durationSeconds: 20, targetIntegratedLufs: -42 },
    });

    render(<App />);
    await waitFor(() => expect(api.assetStatus).toHaveBeenCalledWith("demo-project"));
    fireEvent.click(await screen.findByRole("tab", { name: "素材" }));
    expect(await screen.findByText("素材生成完成")).toBeInTheDocument();
    expect(screen.getByLabelText("素材生成阶段")).toBeInTheDocument();
    expect(screen.getByText("102 帧")).toBeInTheDocument();
    expect(screen.getByLabelText("Scene 1 最终配音")).toBeInTheDocument();
    expect(screen.getByText("技术日志").closest("details")).not.toHaveAttribute("open");
  });

  it("allows a completed scene to be played while later assets are still running", async () => {
    const approved = detailWithPlanning("approved");
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([approved.summary]);
    vi.mocked(api.project).mockResolvedValue(approved);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.assetStatus).mockResolvedValue({
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "a".repeat(64),
      model: "x-ai/grok-voice-tts-1.0",
      voice: "Ara",
      stage: "narration",
      status: "running",
      startedAt: "2026-07-20T00:00:00.000Z",
      updatedAt: "2026-07-20T00:00:10.000Z",
      scenes: [{
        sceneId: "scene-1", index: 0, total: 1, title: "Scene 1",
        status: "completed", narrationChars: 20, subtitleCount: 1,
        sourceClaimIds: ["claim-1"], attempts: 1,
        finalFile: "audio/narration/final/s01.mp3",
        finalDurationSeconds: 3, tempo: 1,
      }],
      imageFallbacks: [],
    });

    render(<App />);
    await waitFor(() => expect(api.assetStatus).toHaveBeenCalledWith("demo-project"));
    fireEvent.click(await screen.findByRole("tab", { name: "素材" }));
    expect(await screen.findByText("素材生成中")).toBeInTheDocument();
    expect(screen.getByLabelText("Scene 1 最终配音")).toBeInTheDocument();
  });

  it("refreshes after approval and exposes the next stage without a page reload", async () => {
    const awaiting = detailWithPlanning("awaiting_approval");
    const approved = {
      ...detailWithPlanning("approved"),
      summary: {
        ...detailWithPlanning("approved").summary,
        availableActions: ["assets"],
      },
    };
    let detailCalls = 0;
    let emit: ((event: WorkbenchEvent) => void) | undefined;
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([awaiting.summary]);
    vi.mocked(api.project).mockImplementation(async () => {
      detailCalls += 1;
      return detailCalls > 1 ? approved : awaiting;
    });
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.confirmation).mockResolvedValue({ token: "token" });
    vi.mocked(api.action).mockResolvedValue({ job: { status: "running", id: "job-1" } });
    vi.mocked(api.openEvents).mockImplementation((_id, onEvent) => {
      emit = onEvent;
      return () => undefined;
    });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "批准策划" }));
    fireEvent.click(screen.getByRole("button", { name: "确认并继续" }));
    await waitFor(() => expect(api.action).toHaveBeenCalled());
    emit?.({
      seq: 1,
      timestamp: "2026-07-19T00:00:01.000Z",
      projectId: "demo-project",
      source: "job",
      type: "action.completed",
      stage: "approved",
      jobId: "job-1",
      payload: { action: "approve" },
    });

    expect(await screen.findByRole("button", { name: "生成素材" })).toBeInTheDocument();
    expect((await screen.findAllByText("已批准")).length).toBeGreaterThan(0);
  });

  it("shows a same-stage retry action after a failed pipeline job", async () => {
    const approved = detailWithPlanning("approved");
    let emit: ((event: WorkbenchEvent) => void) | undefined;
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([approved.summary]);
    vi.mocked(api.project).mockResolvedValue(approved);
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.confirmation).mockResolvedValue({ token: "token" });
    vi.mocked(api.action).mockResolvedValue({ job: { status: "running", id: "job-2" } });
    vi.mocked(api.openEvents).mockImplementation((_id, onEvent) => {
      emit = onEvent;
      return () => undefined;
    });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "生成素材" }));
    fireEvent.click(screen.getByRole("button", { name: "确认并继续" }));
    await waitFor(() => expect(api.action).toHaveBeenCalled());
    emit?.({
      seq: 2,
      timestamp: "2026-07-19T00:00:02.000Z",
      projectId: "demo-project",
      source: "job",
      type: "action.failed",
      stage: "approved",
      jobId: "job-2",
      payload: { action: "assets", error: "TTS gateway unavailable" },
    });

    expect(await screen.findByRole("button", { name: "重试生成素材" })).toBeInTheDocument();
    expect((await screen.findAllByText(/TTS gateway unavailable/)).length).toBeGreaterThan(0);
  });

  it("uses structured fields instead of an editable raw JSON textarea", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([
      summary("demo-project", "Demo"),
    ]);
    vi.mocked(api.project).mockResolvedValue(detailWithPlanning());
    vi.mocked(api.artifact).mockResolvedValue("source");

    render(<App />);
    await screen.findByText("待批准");
    fireEvent.click(await screen.findByRole("tab", { name: /^分镜 \(6\)$/ }));
    expect(screen.queryByLabelText(/raw json/i)).not.toBeInTheDocument();
    expect(
      (await screen.findAllByLabelText("场景类型")).length,
    ).toBeGreaterThan(0);
  });

  it("loads Agent history and renders tool events", async () => {
    vi.mocked(api.health).mockResolvedValue(health());
    vi.mocked(api.projects).mockResolvedValue([
      summary("demo-project", "Demo"),
    ]);
    vi.mocked(api.project).mockResolvedValue(detailWithPlanning());
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.agentSession).mockResolvedValue({
      messages: [
        {
          role: "assistant",
          content: [{ type: "text", text: "Saved history" }],
        },
      ],
      run: null,
    });
    vi.mocked(api.openEvents).mockImplementation((_id, onEvent) => {
      onEvent({
        seq: 3,
        timestamp: "2026-07-19T00:00:00.000Z",
        projectId: "demo-project",
        source: "agent",
        type: "agent.tool.started",
        payload: { toolName: "inspect_source" },
      });
      return () => undefined;
    });

    render(<App />);
    expect(await screen.findByText("Saved history")).toBeInTheDocument();
    expect(screen.getByText("inspect_source")).toBeInTheDocument();
  });

  it("shows the current Agent activity and stops only an active run", async () => {
    vi.mocked(api.health).mockResolvedValue(health(true, "aicodemirror/gpt-5.6-sol"));
    vi.mocked(api.projects).mockResolvedValue([
      summary("demo-project", "Demo"),
    ]);
    vi.mocked(api.project).mockResolvedValue(detailWithPlanning());
    vi.mocked(api.artifact).mockResolvedValue("source");
    vi.mocked(api.sendAgentMessage).mockResolvedValue({
      accepted: true,
      runId: "run-1",
      mode: "planning",
    });
    vi.mocked(api.abortAgent).mockResolvedValue({
      aborted: true,
      runId: "run-1",
    });
    let pushEvent: ((event: import("./types").WorkbenchEvent) => void) | undefined;
    vi.mocked(api.openEvents).mockImplementation((_id, onEvent) => {
      pushEvent = onEvent;
      return () => undefined;
    });

    render(<App />);
    const stop = await screen.findByRole("button", { name: "停止 Agent" });
    expect(stop).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Agent 消息"), {
      target: { value: "请生成策划" },
    });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    expect(await screen.findByText("等待模型")).toBeInTheDocument();

    pushEvent?.({
      seq: 10,
      timestamp: "2026-07-19T00:00:00.000Z",
      projectId: "demo-project",
      source: "agent",
      type: "agent.started",
      payload: { runId: "run-1", model: "aicodemirror/gpt-5.6-sol" },
    });
    pushEvent?.({
      seq: 11,
      timestamp: "2026-07-19T00:00:01.000Z",
      projectId: "demo-project",
      source: "agent",
      type: "agent.tool.started",
      payload: { runId: "run-1", toolCallId: "tool-1", toolName: "inspect_source" },
    });
    expect(await screen.findByText("读取原文")).toBeInTheDocument();
    expect(stop).toBeEnabled();

    fireEvent.click(stop);
    expect(await screen.findByText("停止中")).toBeInTheDocument();
    expect(api.abortAgent).toHaveBeenCalledWith("demo-project");
    pushEvent?.({
      seq: 12,
      timestamp: "2026-07-19T00:00:02.000Z",
      projectId: "demo-project",
      source: "agent",
      type: "agent.aborted",
      payload: { runId: "run-1", durationMs: 2000 },
    });
    expect(await screen.findByText("已停止")).toBeInTheDocument();
    expect(stop).toBeDisabled();
  });

  it("shows persisted design-tuning waiting phases and a distinct Workbench handoff", async () => {
    const ready = detailWithPlanning();
    ready.planningSource = planningBundleV2();
    vi.mocked(api.health).mockResolvedValue({
      piConfigured: true,
      model: "aicodemirror/gpt-5.6-sol",
      protocolVersion: 3,
      contractVersion: "2026-07-23.reference-image-workbench-v1",
      buildVersion: "motionkit-local-1.0.0",
      serverInstanceId: "test-server",
      startedAt: "2026-07-22T00:00:00.000Z",
      capabilities: ["design-tuning", "design-tuning-tools-v2", "image-regeneration-v1", "reference-image-workbench-v1"],
    });
    vi.mocked(api.projects).mockResolvedValue([ready.summary]);
    vi.mocked(api.project).mockResolvedValue(ready);
    vi.mocked(api.artifact).mockResolvedValue("source");
    let pushEvent: ((event: WorkbenchEvent) => void) | undefined;
    vi.mocked(api.openEvents).mockImplementation((_id, onEvent) => {
      pushEvent = onEvent;
      return () => undefined;
    });

    render(<App />);
    const designTab = await screen.findByRole("tab", {name: "设计调优 Agent"});
    await waitFor(() => expect(designTab).toBeEnabled());
    fireEvent.click(designTab);
    await waitFor(() => expect(designTab).toHaveAttribute("aria-selected", "true"));
    await waitFor(() => expect(api.agentSession).toHaveBeenCalledWith("demo-project", "design-tuning"));
    pushEvent?.({
      seq: 20,
      timestamp: "2026-07-22T00:00:30.000Z",
      projectId: "demo-project",
      source: "agent",
      type: "agent.waiting",
      payload: {runId: "design-run", mode: "design-tuning", phase: "processing", model: "aicodemirror/gpt-5.6-sol"},
    });
    expect(await screen.findByText("模型处理中（30 秒）")).toBeInTheDocument();
    pushEvent?.({
      seq: 21,
      timestamp: "2026-07-22T00:00:31.000Z",
      projectId: "demo-project",
      source: "agent",
      type: "agent.completed",
      payload: {runId: "design-run", mode: "design-tuning", handoff: "已识别为 Workbench 页面问题并转交"},
    });
    expect(await screen.findByText("已识别为 Workbench 页面问题并转交")).toHaveClass("workbench-handoff");
  });
});
