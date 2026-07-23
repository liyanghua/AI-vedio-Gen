import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Agent } from "@mariozechner/pi-agent-core";
import { getModel } from "@mariozechner/pi-ai";
import { validateToolArguments } from "@mariozechner/pi-ai";
import { makeBundle, makeBundleV2, makeProject } from "../test-fixtures";
import type { PlanningBundleV2 } from "../../shared";
import { EventStore } from "./event-store";
import { ProjectStore } from "./project-store";
import { classifyAgentRequest, PiSessionManager, type AgentRuntimeAdapter } from "./pi-agent";
import { RunStore } from "./run-store";
import { RevisionService } from "./revision-service";
import { ReviewDraftService } from "./review-draft-service";
import { hashPlanningBundle } from "../core";

const roots: string[] = [];

const resultText = (result: Awaited<ReturnType<ReturnType<PiSessionManager["getTools"]>[number]["execute"]>>) => {
  const content = result.content.find((item) => item.type === "text");
  return content?.type === "text" ? content.text : "";
};

const setup = async (configured = true, configOverrides: {waitingMilestonesMs?: readonly [number, number]} = {}) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workbench-pi-agent-"));
  roots.push(root);
  await makeProject(root, "demo-project", "ingested");
  if (configured) {
    await writeFile(
      path.join(root, ".env"),
      [
        "AICODEMIRROR_API_KEY=do-not-leak",
        "aicodemirror_base_url=https://api.claudecode.net.cn/api/codex/backend-api/codex",
        "PI_DEFAULT_MODEL=aicodemirror/gpt-5.6-sol",
        "",
      ].join("\n"),
    );
  }
  const events = new EventStore({ root });
  const projectStore = new ProjectStore({ root });
  const runStore = new RunStore({ root });
  const revisionService = new RevisionService({root, projectStore});
  const reviewDraftService = new ReviewDraftService({root, projectStore, revisionService});
  const listeners: Array<(event: unknown) => void> = [];
  const agent = {
    state: { messages: [] as unknown[], tools: [] as unknown[] },
    prompt: vi.fn(async (message: string) => {
      agent.state.messages.push({ role: "user", content: message });
    }),
    abort: vi.fn(),
    subscribe: vi.fn((listener: (event: unknown) => void) => {
      listeners.push(listener);
      return () => undefined;
    }),
  };
  const runtime = vi.fn<AgentRuntimeAdapter>(async (input) => {
    await input.onPayload?.({ input: [{ role: "user", content: "secret prompt" }] });
    return agent;
  });
  const manager = new PiSessionManager({
    root,
    projectStore,
    eventStore: events,
    runStore,
    revisionService,
    reviewDraftService,
    runtimeFactory: runtime,
    config: configOverrides,
  });
  return { root, events, projectStore, runStore, agent, listeners, runtime, manager };
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("PiSessionManager", () => {
  it("hands off Workbench layout requests without calling the model", async () => {
    expect(classifyAgentRequest("design-tuning", "镜头配方方框布局有空白")).toBe("workbench-handoff");
    expect(classifyAgentRequest("design-tuning", "beat-01 标题字体颜色对比度太低")).toBe("model");
    const {manager, runtime, events, root, runStore} = await setup();
    const operation = manager.send("demo-project", "镜头配方方框布局有空白", "design-tuning");
    await operation.completion;
    expect(runtime).not.toHaveBeenCalled();
    await manager.flushEvents("demo-project");
    expect((await events.replay("demo-project")).find((event) => event.type === "agent.completed")?.payload).toMatchObject({handoff: expect.stringContaining("Workbench")});
    const run = await runStore.get("demo-project", operation.runId);
    expect(run.artifacts).toEqual(expect.arrayContaining([expect.objectContaining({artifactId: "workbench-issue", available: true})]));
    await expect(readFile(path.join(root, `video-projects/demo-project/runs/${operation.runId}/artifacts/workbench-issue.json`), "utf8"))
      .resolves.toContain('"originalRequest": "镜头配方方框布局有空白"');
  });

  it("reports missing configuration without constructing a provider", async () => {
    const { manager, runtime } = await setup(false);

    expect(manager.health()).toEqual({ piConfigured: false, model: null });
    expect(() => manager.send("demo-project", "hello")).toThrow(
      expect.objectContaining({ code: "PI_NOT_CONFIGURED", statusCode: 503 }),
    );
    expect(runtime).not.toHaveBeenCalled();
  });

  it("constructs an AICodeMirror Responses model without using OpenRouter", async () => {
    const { manager, runtime } = await setup();

    const operation = manager.send("demo-project", "hello");
    await operation.completion;
    await manager.flushEvents("demo-project");

    expect(runtime).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: "do-not-leak",
        modelId: "aicodemirror/gpt-5.6-sol",
        requestTimeoutMs: 180_000,
        model: expect.objectContaining({
          id: "gpt-5.6-sol",
          provider: "aicodemirror",
          api: "openai-responses",
          baseUrl: "https://api.claudecode.net.cn/api/codex/backend-api/codex",
        }),
        systemPrompt: expect.stringContaining('"status":{"type":"string","const":"complete"}'),
      }),
    );
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain("NarrationCue entries");
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain('"kind":{"type":"string","const":"hook"}');
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain("Target projectId: demo-project");
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain("VisualBeat");
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain("12-18 VisualBeat entries");
    expect(runtime.mock.calls[0]?.[0].systemPrompt).toContain("ShotRecipeRegistry");
    expect(runtime.mock.calls[0]?.[0].systemPrompt).not.toContain("3-5 bounded motion cues");
    expect(manager.health()).toEqual({
      piConfigured: true,
      model: "aicodemirror/gpt-5.6-sol",
    });
  });

  it("validates and saves V2 beat planning through the existing safe tools", async () => {
    const { manager, projectStore } = await setup();
    const v1 = makeBundle();
    const bundle: PlanningBundleV2 = {
      schemaVersion: 2, brief: v1.brief, claims: v1.claims,
      chapters: Array.from({length: 6}, (_, index) => ({id: `ch-${index + 1}`, title: `章节${index + 1}`, purpose: `解释${index + 1}`})),
      beats: Array.from({length: 12}, (_, index) => ({id: `beat-${index + 1}`, chapterId: `ch-${index % 6 + 1}`, purpose: `解释${index + 1}`, message: `结论${index + 1}`, narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}个结论`, captionText: `第${index + 1}个结论`}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 5, visualStrategy: 'infographic', visualData: {kind: 'statement', body: `结论${index + 1}`}, assetRequest: null})),
      imagePrompts: {schemaVersion: 1, projectId: 'demo-project', prompts: []},
    };
    const tools = manager.getTools('demo-project');
    const validate = tools.find((tool) => tool.name === 'validate_plan')!;
    expect(resultText(await validate.execute('validate-v2', {bundle}))).toBe('Plan is valid.');
    const save = tools.find((tool) => tool.name === 'save_planning_bundle')!;
    await save.execute('save-v2', {bundle, expectedHash: null});
    await expect(projectStore.loadPlanningSource('demo-project')).resolves.toEqual(bundle);
  });

  it("builds exactly twelve safe tools with bounded source and artifact reads", async () => {
    const { manager, projectStore } = await setup();
    const tools = manager.getTools("demo-project");

    expect(tools.map((tool) => tool.name)).toEqual([
      "inspect_source",
      "read_artifact",
      "save_planning_bundle",
      "validate_plan",
      "list_shot_recipes",
      "recommend_shot_recipes",
      "generate_director_spec",
      "validate_director_spec",
      "save_director_spec",
      "propose_review_changes",
      "request_pipeline_action",
      "create_revision",
    ]);
    expect(tools.every((tool) => tool.label.length > 0 && tool.description.length > 0)).toBe(true);
    expect(tools.some((tool) => /shell|exec|write|path/i.test(tool.name))).toBe(false);
    const sourcePath = path.join(manager.root, "video-projects/demo-project/source/normalized.md");
    await mkdir(path.dirname(sourcePath), { recursive: true });
    await writeFile(sourcePath, "0123456789ABCDEFGHIJ");
    const inspect = tools.find((tool) => tool.name === "inspect_source")!;
    const inspected = await inspect.execute("call-1", { offset: 2, limit: 12 });
    expect(resultText(inspected)).toBe("23456789ABCD");
    await expect(inspect.execute("call-2", { offset: 0, limit: 8_001 })).rejects.toThrow(/8000/);

    const readArtifact = tools.find((tool) => tool.name === "read_artifact")!;
    await expect(readArtifact.execute("call-3", { path: "../state.json" })).rejects.toThrow(/artifact/i);
    const artifact = await readArtifact.execute("call-4", { path: "brief.json" });
    expect(resultText(artifact)).toBe("{}");
    await projectStore.savePlanning("demo-project", makeBundle(), null);
    const canonicalPlanning = await readFile(path.join(manager.root, "video-projects/demo-project/planning-bundle.json"), "utf8");
    const aliased = await readArtifact.execute("call-5", { path: "planning_bundle.json" });
    expect(resultText(aliased)).toBe(canonicalPlanning);
  });

  it('uses typed design-tuning tools that save hash-bound review drafts server-side', async () => {
    const {manager, projectStore, runtime, root} = await setup();
    const planning = makeBundleV2();
    await projectStore.savePlanning('demo-project', planning, null);
    await projectStore.ensureDirector('demo-project');

    expect(manager.getTools('demo-project', 'design-tuning').map((tool) => tool.name)).toEqual([
      'inspect_review_context',
      'draft_display_titles',
      'draft_visual_adjustments',
    ]);
    const tools = manager.getTools('demo-project', 'design-tuning');
    const inspect = tools.find((tool) => tool.name === 'inspect_review_context')!;
    const inspected = resultText(await inspect.execute('inspect', {scope: 'failing'}));
    expect(inspected).toContain('"beatId": "beat-1"');
    expect(inspected).toContain('"allowedAnchors"');

    const titles = tools.find((tool) => tool.name === 'draft_display_titles')!;
    await expect(titles.execute('bad-title', {changes: [{beatId: 'beat-1', displayTitle: 'b01_gap'}]})).rejects.toThrow(/ENGINEERING_TITLE/);
    expect(resultText(await titles.execute('titles', {changes: [{beatId: 'beat-1', displayTitle: '生产经验为何失效'}]}))).toMatch(/草稿已保存/);

    const visual = tools.find((tool) => tool.name === 'draft_visual_adjustments')!;
    await expect(visual.execute('unknown', {scope: 'selected', changes: [{beatId: 'invented-beat', anchorId: 'message', textTone: 'ink'}]})).rejects.toThrow(/UNKNOWN_BEAT/);
    expect(resultText(await visual.execute('visual', {scope: 'selected', changes: [{beatId: 'beat-1', anchorId: 'message', textTone: 'ink'}]}))).toMatch(/草稿已保存/);
    await expect(readFile(path.join(root, 'video-projects/demo-project/review-draft.json'), 'utf8')).resolves.toEqual(expect.stringContaining('生产经验为何失效'));
    await expect(readFile(path.join(root, 'video-projects/demo-project/review-draft.json'), 'utf8')).resolves.toEqual(expect.stringContaining('"textTone": "ink"'));

    const operation = manager.send('demo-project', '修复标题对比度。', 'design-tuning');
    await operation.completion;
    await manager.flushEvents('demo-project');
    expect(runtime).toHaveBeenCalledWith(expect.objectContaining({
      modelId: 'aicodemirror/gpt-5.6-sol',
      requestTimeoutMs: 120_000,
      systemPrompt: expect.stringContaining('design-tuning'),
      tools: expect.arrayContaining([expect.objectContaining({name: 'draft_visual_adjustments'})]),
    }));
    await expect(readFile(path.join(root, 'video-projects/demo-project/agent/design-tuning-session.json'), 'utf8')).resolves.toContain('修复标题对比度');
    await expect(readFile(path.join(root, 'video-projects/demo-project/agent/session.json'))).rejects.toMatchObject({code: 'ENOENT'});
  });

  it("generates, validates, saves, and proposes DirectorSpec review changes through safe tools", async () => {
    const {manager, projectStore} = await setup();
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => {
      beat.visualData = index % 2 === 0
        ? {kind: "cards", cards: [{title: "A", body: "a"}, {title: "B", body: "b"}, {title: "C", body: "c"}]}
        : {kind: "process", steps: [{title: "A", description: "a"}, {title: "B", description: "b"}]};
    });
    await projectStore.savePlanning("demo-project", planning, null);
    const planningHash = hashPlanningBundle(planning);
    const tools = manager.getTools("demo-project");
    const list = tools.find((tool) => tool.name === "list_shot_recipes")!;
    expect(resultText(await list.execute("list", {}))).toMatch(/18 registered shot recipes/i);
    const recommend = tools.find((tool) => tool.name === "recommend_shot_recipes")!;
    expect(resultText(await recommend.execute("recommend", {expectedHash: planningHash}))).toMatch(/recommendations saved/i);
    await expect(projectStore.loadRecipeRecommendations("demo-project")).resolves.toMatchObject({
      schemaVersion: 1,
      projectId: "demo-project",
      planningHash,
      beats: expect.arrayContaining([expect.objectContaining({beatId: "beat-1", candidates: expect.any(Array)})]),
    });
    const generate = tools.find((tool) => tool.name === "generate_director_spec")!;
    expect(resultText(await generate.execute("generate", {expectedHash: planningHash}))).toMatch(/generated/i);
    const director = await projectStore.loadDirector("demo-project");
    expect(director).toMatchObject({schemaVersion: 2, registryVersion: expect.any(String)});
    const validate = tools.find((tool) => tool.name === "validate_director_spec")!;
    expect(resultText(await validate.execute("validate", {director}))).toBe("DirectorSpec is valid.");
    const save = tools.find((tool) => tool.name === "save_director_spec")!;
    expect(resultText(await save.execute("save", {director, expectedHash: planningHash}))).toMatch(/saved/i);
    const changed = structuredClone(director!);
    if (changed.schemaVersion !== 2 || changed.beats[0].recipe.recipeId !== "fragmented-grid-build") throw new TypeError("Expected the V2 cards recipe fixture.");
    (changed.beats[0].recipe.parameters as {columns: number}).columns = 4;
    const propose = tools.find((tool) => tool.name === "propose_review_changes")!;
    const proposed = await propose.execute("propose", {draft: {
      schemaVersion: 1,
      projectId: "demo-project",
      basePlanningHash: planningHash,
      baseDirectorHash: hashPlanningBundle(director),
      createdAt: "2026-07-21T00:00:00.000Z",
      updatedAt: "2026-07-21T00:00:01.000Z",
      planningBundle: planning,
      directorSpec: changed,
      registryVersion: changed.registryVersion,
    }});
    expect(resultText(proposed)).toMatch(/director-only/);
  });

  it("does not mark a run completed when its latest tool result failed", async () => {
    const { manager, agent, listeners, runStore, events } = await setup();
    let finishPrompt: (() => void) | undefined;
    agent.prompt = vi.fn(() => new Promise<void>((resolve) => { finishPrompt = resolve; }));
    const active = manager.send("demo-project", "save the plan");
    await vi.waitUntil(() => finishPrompt !== undefined);
    listeners[0]!({ type: "tool_execution_start", toolCallId: "save-1", toolName: "save_planning_bundle", args: {} });
    listeners[0]!({ type: "tool_execution_end", toolCallId: "save-1", toolName: "save_planning_bundle", result: { content: [{type: "text", text: "REVIEW_CONTEXT_STALE: Review draft changed."}] }, isError: true });
    listeners[0]!({ type: "agent_end", messages: [{ role: "assistant", content: [{ type: "text", text: "save failed" }], stopReason: "stop" }] });
    finishPrompt?.();
    await active.completion;
    await manager.flushEvents("demo-project");

    await expect(runStore.get("demo-project", active.runId)).resolves.toMatchObject({ status: "failed" });
    expect((await events.replay("demo-project")).some((event) => event.type === "run.completed" && event.payload.runId === active.runId)).toBe(false);
    expect((await events.replay("demo-project")).find((event) => event.type === "agent.error" && event.payload.runId === active.runId)?.payload.error).toContain("REVIEW_CONTEXT_STALE");
  });

  it("constructs the real Pi Agent with the six typed tools without prompting", async () => {
    const { manager } = await setup();
    const tools = manager.getTools("demo-project");
    const agent = new Agent({
      initialState: {
        systemPrompt: "test",
        model: getModel("openrouter", "openai/gpt-4o-mini"),
        tools,
      },
    });

    expect(agent.state.tools.map((tool) => tool.name)).toEqual(
      tools.map((tool) => tool.name),
    );
  });

  it("persists planning, validates plans, proposes actions, and creates revisions through injected services", async () => {
    const { root, manager, projectStore, events, runStore, agent } = await setup();
    const bundle = makeBundle();
    const tools = manager.getTools("demo-project");
    const save = tools.find((tool) => tool.name === "save_planning_bundle")!;
    const prepared = validateToolArguments(save, {
      type: "toolCall",
      id: "save",
      name: "save_planning_bundle",
      arguments: { bundle, expectedHash: null },
    });
    expect(prepared.expectedHash).toBe("");
    const saved = await save.execute("save", prepared);
    expect(resultText(saved)).toMatch(/saved/i);
    const validate = tools.find((tool) => tool.name === "validate_plan")!;
    await expect(validate.execute("validate", { bundle })).resolves.toBeTruthy();
    const propose = tools.find((tool) => tool.name === "request_pipeline_action")!;
    await propose.execute("propose", { action: "approve" });
    await expect(events.replay("demo-project")).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "planning.proposed" })]),
    );
    expect(await projectStore.loadPlanning("demo-project")).toEqual(bundle);
    let finishPrompt: (() => void) | undefined;
    agent.prompt = vi.fn(() => new Promise<void>((resolve) => { finishPrompt = resolve; }));
    const active = manager.send("demo-project", "save a plan");
    await vi.waitUntil(() => finishPrompt !== undefined);
    const activeSave = manager.getTools("demo-project").find((tool) => tool.name === "save_planning_bundle")!;
    const currentHash = (await projectStore.get("demo-project")).summary.bundleHash;
    await activeSave.execute("save-active", { bundle, expectedHash: currentHash });
    finishPrompt?.();
    await active.completion;
    await manager.flushEvents("demo-project");
    const run = await runStore.get("demo-project", active.runId);
    expect(run.artifacts).toEqual(expect.arrayContaining([expect.objectContaining({ artifactId: "planning", available: true })]));
    expect(await readFile(path.join(root, `video-projects/demo-project/runs/${active.runId}/artifacts/planning/planning-bundle.json`), "utf8")).toContain('"projectId": "demo-project"');
  });

  it("persists sessions, truncates context, maps agent events, and aborts active prompts", async () => {
    const { manager, agent, listeners, events, runStore } = await setup();
    await manager.send("demo-project", "hello").completion;
    expect(agent.prompt).toHaveBeenCalledWith("hello");
    const session = JSON.parse(
      await readFile(path.join(manager.root, "video-projects/demo-project/agent/session.json"), "utf8"),
    );
    expect(session.messages).toHaveLength(1);
    const long = [
      { role: "user", content: "x".repeat(20_000), timestamp: 1 },
      { role: "assistant", content: [{ type: "text", text: "y".repeat(20_000) }], api: "x", provider: "x", model: "x", usage: {}, stopReason: "stop", timestamp: 2 },
      { role: "toolResult", toolCallId: "c", toolName: "t", content: [{ type: "text", text: "z".repeat(20_000) }], isError: false, timestamp: 3 },
    ];
    expect(
      manager
        .transformContext(long)
        .map((message) => (message as { role?: unknown }).role),
    ).toEqual(["user", "assistant"]);
    const context = manager.transformContext([
      { role: "user", content: "旧请求" },
      { role: "assistant", stopReason: "error", errorMessage: "旧 provider 错误" },
      { role: "user", content: "当前请求" },
    ]);
    expect(context).toEqual([{ role: "user", content: "当前请求" }]);

    const paired = manager.transformContext([
      { role: "user", content: "旧回合" },
      { role: "assistant", content: [{ type: "toolCall", id: "old-call|fc_old" }] },
      { role: "toolResult", toolCallId: "old-call|fc_old", content: [{ type: "text", text: "旧结果" }] },
      { role: "assistant", stopReason: "error", errorMessage: "旧错误" },
      { role: "user", content: "当前回合" },
      { role: "assistant", content: [{ type: "toolCall", id: "new-call|fc_new" }] },
      { role: "toolResult", toolCallId: "new-call|fc_new", content: [{ type: "text", text: "新结果" }] },
    ]);
    expect(paired).toEqual([
      { role: "user", content: "当前回合" },
      { role: "assistant", content: [{ type: "toolCall", id: "new-call|fc_new" }] },
      { role: "toolResult", toolCallId: "new-call|fc_new", content: [{ type: "text", text: "新结果" }] },
    ]);
    const active = manager.send("demo-project", "second");
    listeners[0]!({ type: "agent_start" });
    listeners[0]!({ type: "message_update", message: { role: "assistant" }, assistantMessageEvent: { type: "text_delta", delta: "real delta" } });
    listeners[0]!({ type: "tool_execution_start", toolCallId: "tc", toolName: "inspect_source", args: { offset: 0 } });
    listeners[0]!({ type: "tool_execution_end", toolCallId: "tc", toolName: "inspect_source", result: { content: [] }, isError: false });
    listeners[0]!({ type: "agent_end", messages: [{ role: "assistant", content: [{ type: "text", text: "done" }], stopReason: "stop" }] });
    await active.completion;
    await manager.flushEvents("demo-project");
    const observed = await events.replay("demo-project");
    expect(observed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "agent.started", payload: expect.objectContaining({ runId: active.runId }) }),
        expect.objectContaining({ type: "agent.delta", payload: expect.objectContaining({ runId: active.runId }) }),
        expect.objectContaining({ type: "agent.tool.completed", payload: expect.objectContaining({ runId: active.runId, toolCallId: "tc" }) }),
        expect.objectContaining({ type: "agent.completed", payload: expect.objectContaining({ runId: active.runId }) }),
      ]),
    );
    const run = await runStore.get("demo-project", active.runId);
    expect(run).toMatchObject({ kind: "agent-planning", status: "completed", currentStage: "inspect_source" });
    expect(observed).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "run.started", payload: expect.objectContaining({ runId: active.runId }) }),
      expect.objectContaining({ type: "run.completed", payload: expect.objectContaining({ runId: active.runId }) }),
    ]));
    const pending = manager.send("demo-project", "third");
    await expect(manager.abort("demo-project")).resolves.toEqual({ aborted: true, runId: pending.runId });
    await pending.completion;
    expect(agent.abort).toHaveBeenCalledOnce();
    await manager.flushEvents("demo-project");
    const finalEvents = await events.replay("demo-project");
    expect(finalEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "agent.aborted", payload: expect.objectContaining({ runId: pending.runId }) }),
      ]),
    );
  });

  it("records bounded request context diagnostics without source content", async () => {
    const { manager, events, agent } = await setup();
    const active = manager.send("demo-project", "inspect the document");
    await active.completion;
    await manager.flushEvents("demo-project");
    const observed = await events.replay("demo-project");
    expect(observed.some((event) => event.type === "agent.request")).toBe(true);
    const request = observed.find((event) => event.type === "agent.request")!;
    expect(request.payload).toEqual(expect.objectContaining({
      runId: active.runId,
      attempt: 1,
      messageCount: expect.any(Number),
      inputChars: expect.any(Number),
    }));
    expect(JSON.stringify(request.payload)).not.toContain("inspect the document");
    expect(agent.prompt).toHaveBeenCalledWith("inspect the document");
  });

  it("persists design-tuning waiting phases and their mode while the provider is silent", async () => {
    const {manager, events, agent, runStore} = await setup(true, {waitingMilestonesMs: [5, 10]});
    let finishPrompt: (() => void) | undefined;
    agent.prompt = vi.fn(() => new Promise<void>((resolve) => { finishPrompt = resolve; }));
    const active = manager.send("demo-project", "beat-01 标题字体颜色对比度太低", "design-tuning");

    await vi.waitUntil(() => finishPrompt !== undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await manager.flushEvents("demo-project");

    const waiting = (await events.replay("demo-project")).filter((event) => event.type === "agent.waiting");
    expect(waiting.map((event) => event.payload)).toEqual(expect.arrayContaining([
      expect.objectContaining({runId: active.runId, mode: "design-tuning", phase: "connecting"}),
      expect.objectContaining({runId: active.runId, mode: "design-tuning", phase: "processing"}),
      expect.objectContaining({runId: active.runId, mode: "design-tuning", phase: "slow"}),
    ]));
    expect((await runStore.get("demo-project", active.runId)).currentStage).toBe("waiting-slow");

    finishPrompt?.();
    await active.completion;
    await manager.flushEvents("demo-project");
  });

  it("classifies provider request IDs and connection failures for recovery", async () => {
    const { manager, events, listeners, agent } = await setup();
    agent.prompt = vi.fn(async () => {
      listeners[0]!({
        type: "agent_end",
        messages: [{ role: "assistant", content: [], stopReason: "error", errorMessage: "An error occurred. request ID req-123" }],
      });
    });
    const active = manager.send("demo-project", "retry this");
    await active.completion;
    await manager.flushEvents("demo-project");
    const failed = (await events.replay("demo-project")).find((event) => event.type === "agent.error");
    expect(failed?.payload).toEqual(expect.objectContaining({
      requestId: "req-123",
      retryable: true,
      category: "provider_request_error",
    }));
  });

  it("automatically retries one retryable provider failure and exposes the retry", async () => {
    const { manager, events, agent, listeners } = await setup();
    let prompts = 0;
    agent.prompt = vi.fn(async () => {
      prompts += 1;
      listeners[0]!({
        type: "agent_end",
        messages: prompts === 1
          ? [{ role: "assistant", content: [], stopReason: "error", errorMessage: "Connection error" }]
          : [{ role: "assistant", content: [{ type: "text", text: "重试成功" }], stopReason: "stop" }],
      });
    });
    const active = manager.send("demo-project", "继续生成策划");
    await active.completion;
    await manager.flushEvents("demo-project");
    const observed = await events.replay("demo-project");
    expect(agent.prompt).toHaveBeenCalledTimes(2);
    expect(observed).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "agent.retry", payload: expect.objectContaining({ runId: active.runId, attempt: 1 }) }),
      expect.objectContaining({ type: "agent.completed", payload: expect.objectContaining({ runId: active.runId }) }),
    ]));
    expect(observed.some((event) => event.type === "agent.error" && event.payload.runId === active.runId)).toBe(false);
  });

  it("rejects traversal before touching session files", async () => {
    const { manager, root } = await setup();
    await expect(manager.getSessionMessages("../escape")).rejects.toThrow(/project id/i);
    await expect(readFile(path.join(root, "escape/agent/session.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
});
