import { z } from "zod";
import {
  claimSchema,
  researchVideoSchema,
  sceneSpecSchema,
  type SceneSpec,
  subtitleSegmentSchema,
  timelineSpecSchema,
} from "../src/ResearchVideo/schema";
import {
  directorSpecAnyVersionSchema,
  directorSpecV2Schema,
} from "../src/ResearchVideo/director-v2";
import {
  motionProgramV2Schema,
  recipeRecommendationSchema,
  recipeRecommendationsArtifactSchema,
} from "../src/ResearchVideo/recipes/contracts";
import {visualAuditSchema, visualStyleOverridesSchema} from "../src/ResearchVideo/visual-style";
import {sequenceContinuityPlanSchema, type SequenceContinuityHashes, type SequenceContinuityPlan} from "../src/ResearchVideo/continuity";

export {directorSpecV2Schema, motionProgramV2Schema, recipeRecommendationSchema, recipeRecommendationsArtifactSchema, sequenceContinuityPlanSchema, visualAuditSchema, visualStyleOverridesSchema};
export type {SequenceContinuityHashes, SequenceContinuityPlan};

const projectIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "Invalid project id.");
const text = (max: number) => z.string().trim().min(1).max(max);
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);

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

export const workbenchActions = [
  "plan-ready",
  "approve",
  "approve-preview",
  "assets",
  "regenerate-images",
  "preview",
  "final",
] as const;

export const confirmationProtectedActions = [
  "approve",
  "approve-preview",
  "assets",
  "regenerate-images",
  "final",
] as const;

export const projectStatusSchema = z.enum(projectStatuses);
export const workbenchActionSchema = z.enum(workbenchActions);
export const agentModeSchema = z.enum(["planning", "design-tuning"]);
export const agentMessageContextSchema = z.object({
  selectedBeatId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u).optional(),
  reviewScope: z.enum(["current", "failing", "selected"]).optional(),
}).strict();

export const humanReviewScoresSchema = z.object({
  contentAccuracy: z.number().int().min(1).max(5),
  visualComplementarity: z.number().int().min(1).max(5),
  rhythm: z.number().int().min(1).max(5),
  pictureQuality: z.number().int().min(1).max(5),
  subtitleQuality: z.number().int().min(1).max(5),
  soundQuality: z.number().int().min(1).max(5),
  continuity: z.number().int().min(1).max(5),
}).strict();

export const previewReviewSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  inputHash: sha256Schema,
  updatedAt: z.iso.datetime({ offset: true }),
  beats: z.array(z.object({
    beatId: text(64),
    status: z.enum(["pending", "passed", "warning"]),
    scores: humanReviewScoresSchema.optional(),
    note: z.string().trim().max(1_000).optional(),
  }).strict()).max(18),
}).strict();

export const runKinds = [
  "agent-planning",
  "agent-design-tuning",
  "image-generation",
  "plan-ready",
  "approve",
  "approve-preview",
  "assets",
  "regenerate-images",
  "preview",
  "final",
] as const;
export const runStatuses = [
  "pending",
  "running",
  "stopping",
  "completed",
  "failed",
  "aborted",
  "interrupted",
] as const;
export const runStepStatuses = ["pending", "running", "completed", "failed", "skipped"] as const;
const runIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const runStageSchema = z.object({
  id: text(80),
  label: text(120),
  status: z.enum(runStepStatuses),
  startedAt: z.iso.datetime({ offset: true }).optional(),
  completedAt: z.iso.datetime({ offset: true }).optional(),
  durationMs: z.number().int().nonnegative().optional(),
  message: z.string().max(500).optional(),
}).strict();
const runArtifactSchema = z.object({
  artifactId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  label: text(120),
  kind: z.enum(["planning", "video", "image", "audio", "report", "file"]),
  file: z.string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,239}$/)
    .refine((value) => value.split("/").every((segment) => segment !== "." && segment !== ".."), "Artifact path traversal is forbidden.")
    .optional(),
  sha256: sha256Schema.optional(),
  bytes: z.number().int().nonnegative().optional(),
  available: z.boolean(),
}).strict();
const runErrorSchema = z.object({
  code: text(100),
  message: text(1_000),
  stage: z.string().max(100).optional(),
  at: z.iso.datetime({ offset: true }),
}).strict();
export const runRecordSchema = z.object({
  schemaVersion: z.literal(1),
  runId: runIdSchema,
  projectId: projectIdSchema,
  kind: z.enum(runKinds),
  status: z.enum(runStatuses),
  startedAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  completedAt: z.iso.datetime({ offset: true }).optional(),
  inputHash: sha256Schema.nullable(),
  outputHash: sha256Schema.optional(),
  model: text(200).optional(),
  currentStage: z.string().max(100).optional(),
  progress: z.object({
    completed: z.number().nonnegative(),
    total: z.number().positive(),
    unit: z.enum(["steps", "scenes", "frames", "percent"]),
    percent: z.number().min(0).max(100),
    elapsedMs: z.number().int().nonnegative(),
    estimatedRemainingMs: z.number().int().nonnegative().optional(),
  }).strict().optional(),
  stages: z.array(runStageSchema).max(64),
  artifacts: z.array(runArtifactSchema).max(128),
  retries: z.number().int().nonnegative(),
  error: runErrorSchema.optional(),
  recoveryAction: workbenchActionSchema.optional(),
}).strict();
export const renderProgressPayloadSchema = z.object({
  stage: text(100),
  completed: z.number().nonnegative(),
  total: z.number().positive(),
  unit: z.enum(["steps", "frames", "percent"]),
  percent: z.number().min(0).max(100),
  elapsedMs: z.number().int().nonnegative(),
  estimatedRemainingMs: z.number().int().nonnegative().optional(),
}).strict();

export const assetStages = [
  "preflight",
  "narration",
  "normalization",
  "timeline",
  "images",
  "music",
  "ledger",
  "commit",
] as const;
export const assetStepStatuses = [
  "pending",
  "running",
  "completed",
  "failed",
  "skipped",
] as const;
export const assetStageSchema = z.enum(assetStages);
export const assetStepStatusSchema = z.enum(assetStepStatuses);
export const assetSceneProgressSchema = z
  .object({
    sceneId: text(64),
    index: z.number().int().nonnegative(),
    total: z.number().int().positive(),
    title: text(200),
    status: assetStepStatusSchema,
    narrationChars: z.number().int().nonnegative(),
    subtitleCount: z.number().int().nonnegative(),
    sourceClaimIds: z.array(text(64)),
    rawFile: z.string().max(500).optional(),
    finalFile: z.string().max(500).optional(),
    sourceDurationSeconds: z.number().positive().optional(),
    finalDurationSeconds: z.number().positive().optional(),
    tempo: z.union([z.literal(1), z.literal(1.05), z.literal(1.1)]).optional(),
    timelineFrames: z.number().int().positive().optional(),
    attempts: z.number().int().nonnegative(),
    error: z.string().max(1_000).optional(),
  })
  .strict();
export const assetProgressPayloadSchema = z
  .object({
    stage: assetStageSchema,
    status: assetStepStatusSchema,
    progress: z
      .object({
        completed: z.number().int().nonnegative(),
        total: z.number().int().nonnegative(),
      })
      .strict(),
    scene: assetSceneProgressSchema.optional(),
    message: text(500),
  })
  .strict();
export const assetBuildSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    inputHash: sha256Schema,
    model: text(200),
    voice: text(100),
    stage: assetStageSchema,
    status: z.enum(["pending", "running", "completed", "failed", "interrupted"]),
    startedAt: z.iso.datetime({ offset: true }),
    updatedAt: z.iso.datetime({ offset: true }),
    completedAt: z.iso.datetime({ offset: true }).optional(),
    scenes: z.array(assetSceneProgressSchema).min(1).max(18),
    imageFallbacks: z.array(z.object({ sceneId: text(64), file: text(500) }).strict()),
    music: z
      .object({
        file: text(500),
        durationSeconds: z.number().positive(),
        targetIntegratedLufs: z.number().finite(),
      })
      .strict()
      .optional(),
    error: z.string().max(1_000).optional(),
  })
  .strict();

export const planningBriefSchema = z
  .object({
    schemaVersion: z.literal(1),
    status: z.literal("complete"),
    projectId: projectIdSchema,
    title: text(120),
    audience: z.array(text(120)).min(1).max(20),
    questions: z.array(text(500)).min(1).max(30),
    coreMessage: text(1_000),
    terminology: z.array(text(200)).max(100),
    cta: text(300).nullable(),
  })
  .strict();

export const storyboardSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    scenes: z.array(sceneSpecSchema).min(6).max(18),
  })
  .strict();

export const structuredNarrationSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    scenes: z
      .array(
        z
          .object({
            sceneId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
            text: text(1_200),
          })
          .strict(),
      )
      .min(6)
      .max(18),
  })
  .strict();

export const imagePromptsSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    prompts: z
      .array(
        z
          .object({
            sceneId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
            prompt: text(2_000),
            negativePrompt: text(1_000).optional(),
          })
          .strict(),
      )
      .max(18),
  })
  .strict();

export const subtitlesArtifactSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    scenes: z
      .array(
        z
          .object({
            sceneId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
            segments: z.array(subtitleSegmentSchema).min(1).max(16),
          })
          .strict(),
      )
      .min(6)
      .max(18),
  })
  .strict();

export const planningBundleSchema = z
  .object({
    schemaVersion: z.literal(1),
    brief: planningBriefSchema,
    claims: z.array(claimSchema).min(1).max(100),
    storyboard: storyboardSchema,
    narration: structuredNarrationSchema,
    imagePrompts: imagePromptsSchema,
    subtitles: subtitlesArtifactSchema,
    timeline: timelineSpecSchema,
  })
  .strict()
  .superRefine((bundle, context) => {
    const projectId = bundle.brief.projectId;
    for (const [field, value] of [
      ["storyboard", bundle.storyboard.projectId],
      ["narration", bundle.narration.projectId],
      ["imagePrompts", bundle.imagePrompts.projectId],
      ["subtitles", bundle.subtitles.projectId],
    ] as const) {
      if (value !== projectId) {
        context.addIssue({
          code: "custom",
          message: `${field} projectId must match brief projectId.`,
          path: [field, "projectId"],
        });
      }
    }

    const sceneIds = bundle.storyboard.scenes.map((scene) => scene.id);
    const narrationIds = bundle.narration.scenes.map((scene) => scene.sceneId);
    const subtitleIds = bundle.subtitles.scenes.map((scene) => scene.sceneId);
    if (JSON.stringify(narrationIds) !== JSON.stringify(sceneIds)) {
      context.addIssue({
        code: "custom",
        message: "Narration scene order must match storyboard scene order.",
        path: ["narration", "scenes"],
      });
    }
    if (JSON.stringify(subtitleIds) !== JSON.stringify(sceneIds)) {
      context.addIssue({
        code: "custom",
        message: "Subtitle scene order must match storyboard scene order.",
        path: ["subtitles", "scenes"],
      });
    }

    const knownSceneIds = new Set(sceneIds);
    bundle.imagePrompts.prompts.forEach((prompt, index) => {
      if (!knownSceneIds.has(prompt.sceneId)) {
        context.addIssue({
          code: "custom",
          message: `Unknown image prompt scene: ${prompt.sceneId}.`,
          path: ["imagePrompts", "prompts", index, "sceneId"],
        });
      }
    });

    bundle.storyboard.scenes.forEach((scene, index) => {
      if (bundle.narration.scenes[index]?.text !== scene.narration) {
        context.addIssue({
          code: "custom",
          message: "Structured narration must match storyboard narration.",
          path: ["narration", "scenes", index, "text"],
        });
      }
      if (
        JSON.stringify(bundle.subtitles.scenes[index]?.segments) !==
        JSON.stringify(scene.subtitleSegments)
      ) {
        context.addIssue({
          code: "custom",
          message: "Subtitle artifact must match storyboard subtitles.",
          path: ["subtitles", "scenes", index, "segments"],
        });
      }
    });

    const renderSpec = researchVideoSchema.safeParse({
      metadata: {
        title: bundle.brief.title.slice(0, 80),
        language: "zh-CN",
        author: "Research Workbench",
      },
      claims: bundle.claims,
      scenes: bundle.storyboard.scenes,
      timeline: bundle.timeline,
    });
    if (!renderSpec.success) {
      renderSpec.error.issues.forEach((issue) =>
        context.addIssue({
          code: "custom",
          message: issue.message,
          path: issue.path,
        }),
      );
    }
  });

const beatIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
const narrationCueSchema = z.object({
  id: beatIdSchema,
  spokenText: text(500),
  captionText: text(56),
}).strict();
const visualDataSchema = z.discriminatedUnion("kind", [
  z.object({kind: z.literal("hook"), eyebrow: text(28).optional(), keyMessage: text(72)}).strict(),
  z.object({kind: z.literal("statement"), body: text(140), emphasis: text(40).optional()}).strict(),
  z.object({kind: z.literal("comparison"), left: z.object({label: text(24), items: z.array(text(48)).min(1).max(5)}).strict(), right: z.object({label: text(24), items: z.array(text(48)).min(1).max(5)}).strict()}).strict(),
  z.object({kind: z.literal("cards"), cards: z.array(z.object({title: text(24), body: text(72), metric: text(16).optional()}).strict()).min(1).max(6)}).strict(),
  z.object({kind: z.literal("network"), nodes: z.array(z.object({id: beatIdSchema, label: text(20)}).strict()).min(2).max(8), edges: z.array(z.object({from: beatIdSchema, to: beatIdSchema, label: text(20).optional()}).strict()).min(1).max(16)}).strict(),
  z.object({kind: z.literal("chart"), yAxisLabel: text(20).optional(), series: z.array(z.object({name: text(20), points: z.array(z.object({label: text(16), value: z.number().finite()}).strict()).min(2).max(10)}).strict()).min(1).max(3)}).strict(),
  z.object({kind: z.literal("process"), steps: z.array(z.object({title: text(20), description: text(72)}).strict()).min(1).max(5)}).strict(),
  z.object({kind: z.literal("layers"), layers: z.array(z.object({label: text(24), detail: text(72)}).strict()).min(1).max(5)}).strict(),
  z.object({kind: z.literal("calculation"), inputs: z.array(z.object({label: text(28), value: z.number().finite(), unit: text(12).optional()}).strict()).min(1).max(6), formulaLabel: text(72), result: z.object({label: text(28), value: z.number().finite(), unit: text(12).optional()}).strict()}).strict(),
  z.object({kind: z.literal("roadmap"), milestones: z.array(z.object({label: text(24), description: text(72)}).strict()).min(1).max(5)}).strict(),
  z.object({kind: z.literal("conclusion"), summary: text(140), cta: text(36).optional()}).strict(),
]);
const assetRequestSchema = z.object({
  prompt: text(2_000),
  negativePrompt: text(1_000).optional(),
  required: z.boolean(),
  candidates: z.number().int().min(1).max(3).default(2),
  sourceLocator: text(240).optional(),
}).strict();
export const visualBeatSchema = z.object({
  id: beatIdSchema,
  displayTitle: z.string().trim().min(4).max(32).optional(),
  chapterId: beatIdSchema,
  purpose: text(240),
  message: text(280),
  narrationCues: z.array(narrationCueSchema).min(1).max(4),
  sourceClaimIds: z.array(beatIdSchema).min(1).max(2),
  plannedDurationSeconds: z.number().min(4).max(8),
  visualStrategy: z.enum(["infographic", "generated-image", "source-image"]),
  visualData: visualDataSchema,
  assetRequest: assetRequestSchema.nullable(),
}).strict().superRefine((beat, context) => {
  const spokenCharacters = beat.narrationCues.reduce(
    (total, cue) => total + (cue.spokenText.match(/[\p{L}\p{N}]/gu)?.length ?? 0),
    0,
  );
  const maximumCharacters = Math.floor((beat.plannedDurationSeconds - 0.5) * 4 * 1.1);
  if (spokenCharacters > maximumCharacters) context.addIssue({code: "custom", message: `Narration exceeds the ${maximumCharacters}-character beat budget.`, path: ["narrationCues"]});
  if (beat.visualStrategy === "infographic" && beat.assetRequest !== null) context.addIssue({code: "custom", message: "Infographic beats cannot request an image asset.", path: ["assetRequest"]});
  if (beat.visualStrategy !== "infographic" && beat.assetRequest === null) context.addIssue({code: "custom", message: "Image beats require an asset request.", path: ["assetRequest"]});
});

export const planningBundleV2Schema = z.object({
  schemaVersion: z.literal(2),
  brief: planningBriefSchema,
  claims: z.array(claimSchema).min(1).max(100),
  chapters: z.array(z.object({id: beatIdSchema, title: text(80), purpose: text(240)}).strict()).min(6).max(10),
  beats: z.array(visualBeatSchema).min(12).max(18),
  imagePrompts: imagePromptsSchema,
}).strict().superRefine((bundle, context) => {
  const chapterIds = new Set(bundle.chapters.map((chapter) => chapter.id));
  const claimIds = new Set(bundle.claims.map((claim) => claim.id));
  const numericClaims = new Set(bundle.claims.filter((claim) => claim.claimType === "number").map((claim) => claim.id));
  const beatIds = new Set<string>();
  bundle.beats.forEach((beat, index) => {
    if (beatIds.has(beat.id)) context.addIssue({code: "custom", message: `Duplicate beat: ${beat.id}.`, path: ["beats", index, "id"]});
    beatIds.add(beat.id);
    if (!chapterIds.has(beat.chapterId)) context.addIssue({code: "custom", message: `Unknown chapter: ${beat.chapterId}.`, path: ["beats", index, "chapterId"]});
    beat.sourceClaimIds.forEach((claimId, claimIndex) => { if (!claimIds.has(claimId)) context.addIssue({code: "custom", message: `Unknown claim: ${claimId}.`, path: ["beats", index, "sourceClaimIds", claimIndex]}); });
    if (["chart", "calculation"].includes(beat.visualData.kind) && !beat.sourceClaimIds.some((claimId) => numericClaims.has(claimId))) context.addIssue({code: "custom", message: `${beat.visualData.kind} beats must cite a numeric claim.`, path: ["beats", index, "sourceClaimIds"]});
  });
  bundle.chapters.forEach((chapter, index) => {
    const beatCount = bundle.beats.filter((beat) => beat.chapterId === chapter.id).length;
    if (beatCount < 1 || beatCount > 3) context.addIssue({
      code: "custom",
      message: `Chapter ${chapter.id} must contain 1-3 beats, received ${beatCount}.`,
      path: ["chapters", index, "id"],
    });
  });
  if (bundle.imagePrompts.projectId !== bundle.brief.projectId) context.addIssue({code: "custom", message: "imagePrompts projectId must match brief projectId.", path: ["imagePrompts", "projectId"]});
});
export const planningBundleV2JsonSchema = z.toJSONSchema(planningBundleV2Schema);

export type PlanningBundleV2 = z.infer<typeof planningBundleV2Schema>;
export type VisualBeat = z.infer<typeof visualBeatSchema>;

const compiledCueSchema = z.object({
  id: text(80),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  text: z.string().max(1_000).optional(),
  targetAnchor: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/).optional(),
  action: z.enum(["reveal", "focus", "transform", "connect", "accumulate", "compare", "resolve", "camera"]).optional(),
  kind: z.enum(["tick", "whoosh", "impact", "pulse", "riser"]).optional(),
  gainDb: z.number().min(-36).max(-6).optional(),
}).strict().refine((cue) => cue.endFrame >= cue.startFrame, {
  message: "Cue endFrame must be at or after startFrame.",
  path: ["endFrame"],
});

export const compiledDirectedTimelineSchema = z.object({
  schemaVersion: z.literal(1),
  fps: z.number().int().min(1).max(120),
  durationInFrames: z.number().int().positive(),
  entries: z.array(z.object({
    beatId: beatIdSchema,
    startFrame: z.number().int().nonnegative(),
    endFrame: z.number().int().positive(),
    narration: z.array(compiledCueSchema),
    subtitles: z.array(compiledCueSchema),
    motion: z.array(compiledCueSchema),
    sound: z.array(compiledCueSchema),
    transitionIn: z.object({
      startFrame: z.number().int().nonnegative(),
      endFrame: z.number().int().nonnegative(),
      type: z.enum(["cut", "match", "push", "wipe", "morph", "zoom-through"]),
    }).strict(),
    transitionOut: z.object({
      startFrame: z.number().int().nonnegative(),
      endFrame: z.number().int().positive(),
      type: z.enum(["cut", "match", "push", "wipe", "morph", "zoom-through"]),
    }).strict(),
  }).strict()).min(1).max(18),
}).strict();

export const reviewDraftSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  basePlanningHash: sha256Schema,
  baseDirectorHash: sha256Schema,
  registryVersion: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,63}$/).optional(),
  createdAt: z.iso.datetime({offset: true}),
  updatedAt: z.iso.datetime({offset: true}),
  planningBundle: planningBundleV2Schema,
  directorSpec: directorSpecAnyVersionSchema,
  visualStyleOverrides: visualStyleOverridesSchema.optional(),
}).strict().superRefine((draft, context) => {
  if (draft.planningBundle.brief.projectId !== draft.projectId) {
    context.addIssue({code: "custom", message: "Draft planning projectId must match the draft project.", path: ["planningBundle", "brief", "projectId"]});
  }
  if (draft.directorSpec.projectId !== draft.projectId) {
    context.addIssue({code: "custom", message: "Draft director projectId must match the draft project.", path: ["directorSpec", "projectId"]});
  }
  if (draft.directorSpec.schemaVersion === 2 && draft.registryVersion !== draft.directorSpec.registryVersion) {
    context.addIssue({code: "custom", message: "V2 draft registryVersion must match DirectorSpec.", path: ["registryVersion"]});
  }
});

export const reviewDraftDiffSchema = z.object({
  changeKind: z.enum(["none", "director-only", "content"]),
  changedFields: z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,239}$/)).max(256),
  invalidatedStages: z.array(z.enum(["planning-approval", "assets", "preview", "quality", "contact-sheet", "preview-review", "final"])),
  reusableAssets: z.boolean(),
  ttsRegenerationCount: z.number().int().nonnegative(),
  imageRegenerationCount: z.number().int().nonnegative(),
  targetStatus: z.enum(["awaiting_approval", "assets_ready"]),
}).strict();

export const reviewWorkspaceSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  planningHash: sha256Schema,
  directorHash: sha256Schema,
  planningBundle: planningBundleV2Schema,
  directorSpec: directorSpecAnyVersionSchema,
  reviewDraft: reviewDraftSchema.nullable(),
  visualStyleOverrides: visualStyleOverridesSchema.nullable().optional(),
  visualAudit: visualAuditSchema.nullable().optional(),
  qualityReport: z.record(z.string(), z.unknown()).nullable(),
  previewReview: previewReviewSchema.nullable(),
  compiledTimeline: compiledDirectedTimelineSchema.nullable(),
  motionProgram: motionProgramV2Schema.nullable().optional(),
  continuityPlan: sequenceContinuityPlanSchema.nullable().optional(),
  continuityHash: sha256Schema.nullable().optional(),
  recipeRecommendations: recipeRecommendationsArtifactSchema.nullable().optional(),
}).strict();

const beatScene = (beat: VisualBeat, chapterTitle?: string): SceneSpec => ({
  id: beat.id,
  kind: beat.visualData.kind,
  title: beat.displayTitle ?? beat.message.slice(0, 48),
  narration: beat.narrationCues.map((cue) => cue.spokenText).join(""),
  subtitleSegments: beat.narrationCues.map((cue, index) => {
    const totalCharacters = beat.narrationCues.reduce((total, item) => total + [...item.spokenText].length, 0);
    const before = beat.narrationCues.slice(0, index).reduce((total, item) => total + [...item.spokenText].length, 0);
    const startSeconds = Number(((before / totalCharacters) * beat.plannedDurationSeconds).toFixed(3));
    const endSeconds = index === beat.narrationCues.length - 1 ? beat.plannedDurationSeconds : Number((((before + [...cue.spokenText].length) / totalCharacters) * beat.plannedDurationSeconds).toFixed(3));
    return {text: cue.captionText, startSeconds, endSeconds};
  }),
  plannedDurationSeconds: beat.plannedDurationSeconds,
  sourceClaimIds: beat.sourceClaimIds,
  visualBeat: {
    chapterId: beat.chapterId,
    ...(chapterTitle ? {chapterTitle} : {}),
    purpose: beat.purpose,
    message: beat.message,
    ...(beat.displayTitle ? {displayTitle: beat.displayTitle} : {}),
    visualStrategy: beat.visualStrategy,
    narrationCues: beat.narrationCues,
  },
  data: Object.fromEntries(Object.entries(beat.visualData).filter(([key]) => key !== "kind")),
} as SceneSpec);

export const normalizePlanningBundle = (input: PlanningBundle | PlanningBundleV2): PlanningBundle => {
  if (input.schemaVersion === 1) return planningBundleSchema.parse(input);
  const parsed = planningBundleV2Schema.parse(input);
  const chapterTitles = new Map(parsed.chapters.map((chapter) => [chapter.id, chapter.title]));
  const scenes = parsed.beats.map((beat) => beatScene(beat, chapterTitles.get(beat.chapterId)));
  let cursor = 0;
  const entries = scenes.map((scene) => { const startFrame = cursor; cursor += Math.ceil(scene.plannedDurationSeconds * 30); return {sceneId: scene.id, startFrame, endFrame: cursor}; });
  return planningBundleSchema.parse({
    schemaVersion: 1,
    brief: parsed.brief,
    claims: parsed.claims,
    storyboard: {schemaVersion: 1, projectId: parsed.brief.projectId, scenes},
    narration: {schemaVersion: 1, projectId: parsed.brief.projectId, scenes: scenes.map((scene) => ({sceneId: scene.id, text: scene.narration}))},
    imagePrompts: {schemaVersion: 1, projectId: parsed.brief.projectId, prompts: parsed.beats.filter((beat) => beat.assetRequest).map((beat) => ({sceneId: beat.id, prompt: beat.assetRequest!.prompt, ...(beat.assetRequest?.negativePrompt ? {negativePrompt: beat.assetRequest.negativePrompt} : {})}))},
    subtitles: {schemaVersion: 1, projectId: parsed.brief.projectId, scenes: scenes.map((scene) => ({sceneId: scene.id, segments: scene.subtitleSegments}))},
    timeline: {fps: 30, width: 1920, height: 1080, entries},
  });
};

export const planningBundleJsonSchema = z.toJSONSchema(planningBundleSchema);

export const projectSummarySchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: projectIdSchema,
    title: text(120),
    status: projectStatusSchema,
    bundleHash: sha256Schema.nullable(),
    revision: z.number().int().min(2).nullable(),
    baseProjectId: projectIdSchema.nullable(),
    updatedAt: z.iso.datetime({ offset: true }),
    availableActions: z.array(workbenchActionSchema),
  })
  .strict()
  .superRefine((summary, context) => {
    if ((summary.revision === null) !== (summary.baseProjectId === null)) {
      context.addIssue({
        code: "custom",
        message: "revision and baseProjectId must both be null or set.",
      });
      return;
    }
    if (
      summary.revision !== null &&
      summary.baseProjectId !== null &&
      summary.projectId !== `${summary.baseProjectId}-r${summary.revision}`
    ) {
      context.addIssue({
        code: "custom",
        message: "Revision project id must match baseProjectId and revision.",
        path: ["projectId"],
      });
    }
  });

const protectedActionSet = new Set<string>(confirmationProtectedActions);
const beatIdsSchema = z
  .array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/))
  .min(1)
  .max(18)
  .transform((beatIds) => [...new Set(beatIds)]);
const actionScopeShape = {
  action: workbenchActionSchema,
  expectedHash: sha256Schema,
  beatIds: beatIdsSchema.optional(),
};
const validateActionBeatScope = (
  request: {action: WorkbenchAction; beatIds?: string[]},
  context: z.RefinementCtx,
) => {
  if (request.action === "regenerate-images" && !request.beatIds) {
    context.addIssue({code: "custom", message: "Image regeneration requires Beat IDs.", path: ["beatIds"]});
  }
  if (request.action !== "regenerate-images" && request.beatIds !== undefined) {
    context.addIssue({code: "custom", message: `Action ${request.action} does not accept Beat IDs.`, path: ["beatIds"]});
  }
};

export const confirmationRequestSchema = z
  .object(actionScopeShape)
  .strict()
  .superRefine((request, context) => {
    if (!protectedActionSet.has(request.action)) {
      context.addIssue({code: "custom", message: `Action ${request.action} cannot be confirmed.`, path: ["action"]});
    }
    validateActionBeatScope(request, context);
  });

export const actionRequestBodySchema = z
  .object({
    ...actionScopeShape,
    confirmationToken: z.string().trim().min(16).max(512).optional(),
  })
  .strict()
  .superRefine(validateActionBeatScope);

export const actionRequestSchema = z
  .object({
    projectId: projectIdSchema,
    ...actionScopeShape,
    confirmationToken: z.string().trim().min(16).max(512).optional(),
  })
  .strict()
  .superRefine((request, context) => {
    if (protectedActionSet.has(request.action) && !request.confirmationToken) {
      context.addIssue({
        code: "custom",
        message: `Action ${request.action} requires a confirmation token.`,
        path: ["confirmationToken"],
      });
    }
    if (
      !protectedActionSet.has(request.action) &&
      request.confirmationToken !== undefined
    ) {
      context.addIssue({
        code: "custom",
        message: `Action ${request.action} does not accept a confirmation token.`,
        path: ["confirmationToken"],
      });
    }
    validateActionBeatScope(request, context);
  });

export const workbenchEventTypes = [
  "project.created",
  "bundle.updated",
  "planning.proposed",
  "agent.started",
  "agent.request",
  "agent.waiting",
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
] as const;

export const workbenchEventSources = ["api", "agent", "job", "system"] as const;

export const workbenchEventSchema = z
  .object({
    schemaVersion: z.literal(1),
    seq: z.number().int().positive(),
    timestamp: z.iso.datetime({ offset: true }),
    projectId: projectIdSchema,
    source: z.enum(workbenchEventSources),
    type: z.enum(workbenchEventTypes),
    stage: projectStatusSchema.nullable(),
    jobId: z.string().trim().min(1).max(128).nullable(),
    payload: z.record(z.string(), z.json()),
  })
  .strict();

const actionSuccessResponseSchema = z
  .object({
    schemaVersion: z.literal(1),
    ok: z.literal(true),
    action: workbenchActionSchema,
    project: projectSummarySchema,
    event: workbenchEventSchema.optional(),
  })
  .strict();

const actionErrorResponseSchema = z
  .object({
    schemaVersion: z.literal(1),
    ok: z.literal(false),
    action: workbenchActionSchema.optional(),
    error: z
      .object({
        code: z.enum([
          "INVALID_REQUEST",
          "INVALID_BEAT_IDS",
          "UNKNOWN_BEAT",
          "IMAGE_REQUEST_MISSING",
          "NOT_FOUND",
          "HASH_CONFLICT",
          "CONFIRMATION_REQUIRED",
          "CONFIRMATION_INVALID",
          "CONFIRMATION_EXPIRED",
          "CONFIRMATION_USED",
          "INVALID_ACTION_STATE",
        ]),
        message: text(500),
        currentHash: sha256Schema.optional(),
      })
      .strict(),
  })
  .strict();

export const actionResponseSchema = z.discriminatedUnion("ok", [
  actionSuccessResponseSchema,
  actionErrorResponseSchema,
]);

export type PlanningBundle = z.infer<typeof planningBundleSchema>;
export type AssetBuild = z.infer<typeof assetBuildSchema>;
export type AssetProgressPayload = z.infer<typeof assetProgressPayloadSchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;
export type RunKind = z.infer<typeof runRecordSchema>["kind"];
export type AgentMode = z.infer<typeof agentModeSchema>;
export type AgentMessageContext = z.infer<typeof agentMessageContextSchema>;
export type RunStatus = z.infer<typeof runRecordSchema>["status"];
export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type WorkbenchAction = z.infer<typeof workbenchActionSchema>;
export type PreviewReview = z.infer<typeof previewReviewSchema>;
export type HumanReviewScores = z.infer<typeof humanReviewScoresSchema>;
export type ReviewDraft = z.infer<typeof reviewDraftSchema>;
export type ReviewDraftDiff = z.infer<typeof reviewDraftDiffSchema>;
export type ReviewWorkspace = z.infer<typeof reviewWorkspaceSchema>;
export type VisualStyleOverrides = z.infer<typeof visualStyleOverridesSchema>;
export type VisualAudit = z.infer<typeof visualAuditSchema>;
export type WorkbenchEvent = z.infer<typeof workbenchEventSchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type ActionRequest = z.infer<typeof actionRequestSchema>;
export type ActionResponse = z.infer<typeof actionResponseSchema>;
