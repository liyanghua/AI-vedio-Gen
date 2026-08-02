import { describe, expect, it } from "vitest";
import {
  actionRequestSchema,
  confirmationRequestSchema,
  assetBuildSchema,
  assetProgressPayloadSchema,
  planningBundleSchema,
  projectSummarySchema,
  runRecordSchema,
  workbenchEventSchema,
  type PlanningBundle,
  planningBundleV2Schema,
  normalizePlanningBundle,
  previewReviewSchema,
  visualStyleOverridesSchema,
} from "./index";

const claim = {
  id: "claim-1",
  statement: "A sourced fact.",
  sourceQuote: "The original source states the fact.",
  sourceLocator: "Page 1",
  claimType: "fact" as const,
};

const scenes: PlanningBundle["storyboard"]["scenes"] = Array.from(
  { length: 6 },
  (_, index) => ({
    id: `scene-${index + 1}`,
    kind: "statement" as const,
    title: `Scene ${index + 1}`,
    narration: `Narration for scene ${index + 1}.`,
    subtitleSegments: [
      { text: `Subtitle ${index + 1}`, startSeconds: 0, endSeconds: 1 },
    ],
    plannedDurationSeconds: 2,
    sourceClaimIds: ["claim-1"],
    data: { body: `Evidence-backed statement ${index + 1}.` },
  }),
);

const validBundle: PlanningBundle = {
  schemaVersion: 1,
  brief: {
    schemaVersion: 1,
    status: "complete",
    projectId: "demo-project",
    title: "Demo project",
    audience: ["Operators"],
    questions: ["What changed?"],
    coreMessage: "The evidence supports the conclusion.",
    terminology: [],
    cta: null,
  },
  claims: [claim],
  storyboard: { schemaVersion: 1, projectId: "demo-project", scenes },
  narration: {
    schemaVersion: 1,
    projectId: "demo-project",
    scenes: scenes.map((scene) => ({
      sceneId: scene.id,
      text: scene.narration,
    })),
  },
  imagePrompts: {
    schemaVersion: 1,
    projectId: "demo-project",
    prompts: [{ sceneId: "scene-1", prompt: "Editorial research desk" }],
  },
  subtitles: {
    schemaVersion: 1,
    projectId: "demo-project",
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

describe("shared workbench contracts", () => {
  it("validates a hash-bound per-beat preview review", () => {
    expect(previewReviewSchema.parse({
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "a".repeat(64),
      updatedAt: "2026-07-20T00:00:00.000Z",
      beats: [{beatId: "beat-1", status: "passed"}],
    }).beats).toHaveLength(1);
    expect(previewReviewSchema.safeParse({
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "stale",
      updatedAt: "2026-07-20T00:00:00.000Z",
      beats: [],
    }).success).toBe(false);
  });
  it("validates V2 visual beats and normalizes them into renderable scenes", () => {
    const beatBundle = {
      schemaVersion: 2 as const,
      brief: validBundle.brief,
      claims: validBundle.claims,
      chapters: Array.from({ length: 6 }, (_, index) => ({ id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `解释问题 ${index + 1}` })),
      beats: Array.from({ length: 12 }, (_, index) => ({
        id: `beat-${index + 1}`,
        ...(index === 0 ? {displayTitle: "生产链路为何失效"} : {}),
        chapterId: `chapter-${index % 6 + 1}`,
        purpose: `解释要点 ${index + 1}`,
        message: `有证据支持的要点 ${index + 1}`,
        narrationCues: [{
          id: `cue-${index + 1}`,
          spokenText: `这是第${index + 1}个有证据支持的解释。`,
          captionText: `第${index + 1}个解释`,
        }],
        sourceClaimIds: ["claim-1"],
        plannedDurationSeconds: 6,
        visualStrategy: "infographic" as const,
        visualData: { kind: "statement" as const, body: `有证据支持的要点 ${index + 1}` },
        assetRequest: null,
      })),
      imagePrompts: { schemaVersion: 1 as const, projectId: "demo-project", prompts: [] },
    };

    expect(planningBundleV2Schema.parse(beatBundle)).toEqual(beatBundle);
    const normalized = normalizePlanningBundle(beatBundle);
    expect(normalized.storyboard.scenes).toHaveLength(12);
    expect(normalized.storyboard.scenes[0]).toMatchObject({
      id: "beat-1",
      title: "生产链路为何失效",
      narration: "这是第1个有证据支持的解释。",
      plannedDurationSeconds: 6,
      visualBeat: {
        chapterTitle: "章节 1",
        displayTitle: "生产链路为何失效",
      },
    });
    expect(normalized.subtitles.scenes[0]?.segments[0]).toMatchObject({
      text: "第1个解释",
      startSeconds: 0,
    });
  });

  it("accepts only bounded semantic visual style overrides", () => {
    const valid = {
      schemaVersion: 1 as const,
      projectId: "demo-project",
      planningHash: "a".repeat(64),
      directorHash: "b".repeat(64),
      beats: [{beatId: "beat-1", anchors: {title: {textTone: "auto", backdrop: "scrim-dark", scrimOpacity: 0.45, textScale: 1.05, position: "safe-left", align: "left"}}}],
    };
    expect(visualStyleOverridesSchema.parse(valid)).toEqual(valid);
    expect(visualStyleOverridesSchema.safeParse({...valid, beats: [{beatId: "beat-1", anchors: {title: {color: "#fff"}}}]}).success).toBe(false);
    expect(visualStyleOverridesSchema.safeParse({...valid, beats: [{beatId: "beat-1", anchors: {title: {scrimOpacity: 0.9}}}]}).success).toBe(false);
  });

  it("does not charge narration punctuation as spoken characters", () => {
    const beatBundle = {
      schemaVersion: 2 as const,
      brief: validBundle.brief,
      claims: validBundle.claims,
      chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `问题 ${index + 1}`})),
      beats: Array.from({length: 12}, (_, index) => ({
        id: `beat-${index + 1}`,
        chapterId: `chapter-${index % 6 + 1}`,
        purpose: "解释一个结论",
        message: "有证据支持的结论",
        narrationCues: [{id: `cue-${index + 1}`, spokenText: "甲乙丙丁，戊己庚辛；壬癸子丑。寅卯辰巳，午未申酉。", captionText: "简短字幕"}],
        sourceClaimIds: ["claim-1"],
        plannedDurationSeconds: 5.5,
        visualStrategy: "infographic" as const,
        visualData: {kind: "statement" as const, body: "有证据支持的结论"},
        assetRequest: null,
      })),
      imagePrompts: {schemaVersion: 1 as const, projectId: "demo-project", prompts: []},
    };
    expect(planningBundleV2Schema.safeParse(beatBundle).success).toBe(true);
  });

  it("rejects V2 beats with unknown chapters, unsupported claims, or excessive narration", () => {
    const base = {
      schemaVersion: 2 as const,
      brief: validBundle.brief,
      claims: validBundle.claims,
      chapters: Array.from({ length: 6 }, (_, index) => ({ id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `解释问题 ${index + 1}` })),
      beats: Array.from({ length: 12 }, (_, index) => ({
        id: `beat-${index + 1}`,
        chapterId: `chapter-${index % 6 + 1}`,
        purpose: "解释一个结论",
        message: "有证据支持的结论",
        narrationCues: [{ id: `cue-${index + 1}`, spokenText: "简短解释", captionText: "简短解释" }],
        sourceClaimIds: ["claim-1"],
        plannedDurationSeconds: 5,
        visualStrategy: "infographic" as const,
        visualData: { kind: "statement" as const, body: "有证据支持的结论" },
        assetRequest: null,
      })),
      imagePrompts: { schemaVersion: 1 as const, projectId: "demo-project", prompts: [] },
    };
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.map((beat, index) => index ? beat : { ...beat, chapterId: "missing" }) }).success).toBe(false);
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.map((beat, index) => index ? beat : { ...beat, sourceClaimIds: ["missing"] }) }).success).toBe(false);
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.map((beat, index) => index ? beat : { ...beat, narrationCues: [{ id: "long", spokenText: "过".repeat(40), captionText: "过长" }] }) }).success).toBe(false);
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.slice(0, 11) }).success).toBe(false);
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.map((beat, index) => index < 4 ? {...beat, chapterId: "chapter-1"} : beat) }).success).toBe(false);
    expect(planningBundleV2Schema.safeParse({ ...base, beats: base.beats.map((beat) => beat.chapterId === "chapter-6" ? {...beat, chapterId: "chapter-5"} : beat) }).success).toBe(false);
  });
  it("validates strict traceable run records", () => {
    const run = {
      schemaVersion: 1 as const,
      runId: "run-123",
      projectId: "demo-project",
      kind: "preview" as const,
      status: "running" as const,
      startedAt: "2026-07-20T00:00:00.000Z",
      updatedAt: "2026-07-20T00:00:01.000Z",
      inputHash: "a".repeat(64),
      currentStage: "rendering",
      progress: { completed: 30, total: 100, unit: "frames" as const, percent: 30, elapsedMs: 1_000, estimatedRemainingMs: 2_333 },
      stages: [{ id: "preflight", label: "正式预检", status: "completed" as const, startedAt: "2026-07-20T00:00:00.000Z", completedAt: "2026-07-20T00:00:01.000Z", durationMs: 1_000 }],
      artifacts: [],
      retries: 0,
      recoveryAction: "preview" as const,
    };
    expect(runRecordSchema.parse(run)).toEqual(run);
    expect(runRecordSchema.safeParse({ ...run, progress: { ...run.progress, percent: 101 } }).success).toBe(false);
    expect(runRecordSchema.safeParse({ ...run, unsafe: true }).success).toBe(false);
    expect(runRecordSchema.safeParse({...run, artifacts: [{artifactId: "request", label: "请求", kind: "report", file: "image-generation/../../secret.json", available: true}]}).success).toBe(false);
  });

  it("validates persistent asset build state and structured progress payloads", () => {
    const scene = {
      sceneId: "scene-2",
      index: 1,
      total: 6,
      title: "第二场景",
      status: "running" as const,
      narrationChars: 42,
      subtitleCount: 2,
      sourceClaimIds: ["claim-1"],
      attempts: 1,
    };
    expect(assetProgressPayloadSchema.parse({
      stage: "narration",
      status: "running",
      progress: { completed: 1, total: 6 },
      message: "正在生成第 2 段配音",
      scene,
    }).scene?.sceneId).toBe("scene-2");
    expect(assetBuildSchema.parse({
      schemaVersion: 1,
      projectId: "demo-project",
      inputHash: "a".repeat(64),
      model: "x-ai/grok-voice-tts-1.0",
      voice: "Ara",
      stage: "narration",
      status: "running",
      startedAt: "2026-07-20T00:00:00.000Z",
      updatedAt: "2026-07-20T00:00:01.000Z",
      scenes: [scene],
      imageFallbacks: [],
    })).toMatchObject({ projectId: "demo-project", status: "running" });
  });

  it("accepts a complete planning bundle backed by ResearchVideo schemas", () => {
    expect(planningBundleSchema.parse(validBundle)).toEqual(validBundle);
  });

  it("rejects drift between project, scene, narration, subtitle, and timeline data", () => {
    const wrongProject = structuredClone(validBundle);
    wrongProject.subtitles.projectId = "other-project";
    expect(planningBundleSchema.safeParse(wrongProject).success).toBe(false);

    const wrongNarration = structuredClone(validBundle);
    wrongNarration.narration.scenes[0]!.text = "Different narration.";
    expect(planningBundleSchema.safeParse(wrongNarration).success).toBe(false);

    const unsafeAsset = structuredClone(validBundle);
    unsafeAsset.storyboard.scenes[0]!.imageAsset = "../escape.png";
    expect(planningBundleSchema.safeParse(unsafeAsset).success).toBe(false);
  });

  it("requires confirmation only for protected action requests", () => {
    const base = {
      projectId: "demo-project",
      expectedHash: "a".repeat(64),
    };
    expect(
      actionRequestSchema.safeParse({ ...base, action: "plan-ready" }).success,
    ).toBe(true);
    expect(
      actionRequestSchema.safeParse({ ...base, action: "approve" }).success,
    ).toBe(false);
    expect(
      actionRequestSchema.safeParse({
        ...base,
        action: "approve",
        confirmationToken: "opaque-confirmation-token",
      }).success,
    ).toBe(true);
    expect(
      actionRequestSchema.safeParse({
        ...base,
        action: "approve-preview",
        confirmationToken: "opaque-confirmation-token",
      }).success,
    ).toBe(true);
    expect(
      actionRequestSchema.safeParse({
        ...base,
        action: "regenerate-images",
        confirmationToken: "opaque-confirmation-token",
        beatIds: ["beat-1", "beat-2"],
      }).success,
    ).toBe(true);
    expect(
      confirmationRequestSchema.parse({
        action: "regenerate-images",
        expectedHash: "a".repeat(64),
        beatIds: ["beat-2", "beat-1", "beat-2"],
      }).beatIds,
    ).toEqual(["beat-2", "beat-1"]);
    expect(
      confirmationRequestSchema.safeParse({
        action: "regenerate-images",
        expectedHash: "a".repeat(64),
        beatIds: [],
      }).success,
    ).toBe(false);
    expect(
      confirmationRequestSchema.safeParse({
        action: "approve",
        expectedHash: "a".repeat(64),
        beatIds: ["beat-1"],
      }).success,
    ).toBe(false);
  });

  it("exposes strict project, event, and action API envelopes", () => {
    expect(
      projectSummarySchema.parse({
        schemaVersion: 1,
        projectId: "demo-project",
        title: "Demo",
        status: "awaiting_approval",
        bundleHash: "a".repeat(64),
        revision: null,
        baseProjectId: null,
        updatedAt: "2026-07-19T00:00:00.000Z",
        availableActions: ["approve"],
      }),
    ).toBeTruthy();
    expect(
      workbenchEventSchema.parse({
        schemaVersion: 1,
        seq: 1,
        projectId: "demo-project",
        timestamp: "2026-07-19T00:00:00.000Z",
        source: "api",
        type: "action.completed",
        stage: "approved",
        jobId: null,
        payload: { action: "approve" },
      }),
    ).toBeTruthy();
  });

  it("models top-level revision projects without revision-000N names", () => {
    expect(
      projectSummarySchema.safeParse({
        schemaVersion: 1,
        projectId: "demo-project-r2",
        title: "Demo revision",
        status: "awaiting_approval",
        bundleHash: "a".repeat(64),
        revision: 2,
        baseProjectId: "demo-project",
        updatedAt: "2026-07-19T00:00:00.000Z",
        availableActions: ["approve"],
      }).success,
    ).toBe(true);
    expect(
      projectSummarySchema.safeParse({
        schemaVersion: 1,
        projectId: "demo-project-r2",
        title: "Legacy revision",
        status: "awaiting_approval",
        bundleHash: "a".repeat(64),
        revision: "revision-0002",
        baseProjectId: "demo-project",
        updatedAt: "2026-07-19T00:00:00.000Z",
        availableActions: ["approve"],
      }).success,
    ).toBe(false);
  });
});
