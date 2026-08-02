import {z} from 'zod';
import {directorSpecV2Schema} from './director-v2';
import {motionProgramV2Schema} from './recipes/contracts';
import {sequenceContinuityPlanSchema} from './continuity';
import {anchorVisualStyleSchema} from './visual-style';

const text = (max: number) => z.string().trim().min(1).max(max);
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
const researchNumber = z
  .number()
  .finite()
  .min(-1_000_000_000_000_000)
  .max(1_000_000_000_000_000);

export const researchTextLimits = {
  sceneTitle: 48,
  subtitle: 56,
  hookEyebrow: 28,
  hookKeyMessage: 72,
  statementBody: 140,
  statementEmphasis: 40,
  comparisonLabel: 24,
  comparisonItem: 48,
  cardTitle: 24,
  cardBody: 72,
  cardMetric: 16,
  networkNodeLabel: 20,
  networkEdgeLabel: 20,
  chartLabel: 16,
  chartSeriesName: 20,
  processTitle: 20,
  processDescription: 72,
  processItems: 5,
  layerLabel: 24,
  layerDetail: 72,
  calculationLabel: 28,
  calculationFormula: 72,
  roadmapLabel: 24,
  roadmapDescription: 72,
  roadmapItems: 5,
  conclusionSummary: 140,
  conclusionCta: 36,
} as const;

const publicAssetPath = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((value) => {
    const segments = value.split('/');
    return (
      segments.every(
        (segment) => segment.length > 0 && segment !== '.' && segment !== '..',
      ) && segments[0]?.toLowerCase() !== 'public'
    );
  })
  .refine((value) => !/[\\?#<>"'`]/u.test(value))
  .refine((value) => ![...value].some((character) => character.charCodeAt(0) < 32))
  .refine((value) => !/^[a-z][a-z0-9+.-]*:/iu.test(value));

const imageAssetPath = publicAssetPath.refine((value) =>
  /\.(?:avif|jpe?g|png|webp)$/iu.test(value),
);

const audioAssetPath = publicAssetPath.refine((value) =>
  /\.(?:aac|m4a|mp3|ogg|wav)$/iu.test(value),
);

export const subtitleSegmentSchema = z
  .object({
    text: text(researchTextLimits.subtitle),
    startSeconds: z.number().min(0).max(600),
    endSeconds: z.number().positive().max(600),
  })
  .strict()
  .refine((segment) => segment.endSeconds > segment.startSeconds, {
    message: 'Subtitle segments must have a positive duration.',
  });

const commonClaimShape = {
  id,
  statement: text(500),
  sourceQuote: text(1000),
  sourceLocator: text(240),
};

export const claimSchema = z.discriminatedUnion('claimType', [
  z.object({...commonClaimShape, claimType: z.literal('fact')}).strict(),
  z.object({...commonClaimShape, claimType: z.literal('opinion')}).strict(),
  z
    .object({
      ...commonClaimShape,
      claimType: z.literal('number'),
      normalizedValue: researchNumber,
      unit: text(24),
    })
    .strict(),
]);

const commonSceneShape = {
  id,
  title: text(researchTextLimits.sceneTitle),
  narration: text(1200),
  subtitleSegments: z.array(subtitleSegmentSchema).min(1).max(16),
  plannedDurationSeconds: z.number().positive().max(180),
  sourceClaimIds: z.array(id).min(1).max(16),
  imageAsset: imageAssetPath.optional(),
  narrationAsset: audioAssetPath.optional(),
  visualBeat: z.object({
    chapterId: id,
    chapterTitle: text(80).optional(),
    purpose: text(240),
    message: text(280),
    displayTitle: text(32).optional(),
    visualStrategy: z.enum(['infographic', 'generated-image', 'source-image']),
    narrationCues: z.array(z.object({id, spokenText: text(500), captionText: text(56)}).strict()).min(1).max(4),
  }).strict().optional(),
  visualStyle: z.record(id, anchorVisualStyleSchema).optional(),
};

const listItem = text(researchTextLimits.comparisonItem);
const labeledValueSchema = z
  .object({
    label: text(researchTextLimits.calculationLabel),
    value: researchNumber,
    unit: text(12).optional(),
  })
  .strict();

const hookSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('hook'),
    data: z
      .object({
        eyebrow: text(researchTextLimits.hookEyebrow).optional(),
        keyMessage: text(researchTextLimits.hookKeyMessage),
      })
      .strict(),
  })
  .strict();

const statementSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('statement'),
    data: z
      .object({
        body: text(researchTextLimits.statementBody),
        emphasis: text(researchTextLimits.statementEmphasis).optional(),
      })
      .strict(),
  })
  .strict();

const comparisonSideSchema = z
  .object({
    label: text(researchTextLimits.comparisonLabel),
    items: z.array(listItem).min(1).max(5),
  })
  .strict();

const comparisonSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('comparison'),
    data: z
      .object({left: comparisonSideSchema, right: comparisonSideSchema})
      .strict(),
  })
  .strict();

const cardsSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('cards'),
    data: z
      .object({
        cards: z
          .array(
            z
              .object({
                title: text(researchTextLimits.cardTitle),
                body: text(researchTextLimits.cardBody),
                metric: text(researchTextLimits.cardMetric).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(6),
      })
      .strict(),
  })
  .strict();

const networkSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('network'),
    data: z
      .object({
        nodes: z
          .array(
            z
              .object({id, label: text(researchTextLimits.networkNodeLabel)})
              .strict(),
          )
          .min(2)
          .max(8),
        edges: z
          .array(
            z
              .object({
                from: id,
                to: id,
                label: text(researchTextLimits.networkEdgeLabel).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(16),
      })
      .strict(),
  })
  .strict();

const chartSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('chart'),
    data: z
      .object({
        yAxisLabel: text(20).optional(),
        series: z
          .array(
            z
              .object({
                name: text(researchTextLimits.chartSeriesName),
                points: z
                  .array(
                    z
                      .object({
                        label: text(researchTextLimits.chartLabel),
                        value: researchNumber,
                      })
                      .strict(),
                  )
                  .min(2)
                  .max(10),
              })
              .strict(),
          )
          .min(1)
          .max(3),
      })
      .strict(),
  })
  .strict();

const processSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('process'),
    data: z
      .object({
        steps: z
          .array(
            z
              .object({
                title: text(researchTextLimits.processTitle),
                description: text(researchTextLimits.processDescription),
              })
              .strict(),
          )
          .min(1)
          .max(researchTextLimits.processItems),
      })
      .strict(),
  })
  .strict();

const layersSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('layers'),
    data: z
      .object({
        layers: z
          .array(
            z
              .object({
                label: text(researchTextLimits.layerLabel),
                detail: text(researchTextLimits.layerDetail),
              })
              .strict(),
          )
          .min(1)
          .max(5),
      })
      .strict(),
  })
  .strict();

const calculationSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('calculation'),
    data: z
      .object({
        inputs: z.array(labeledValueSchema).min(1).max(6),
        formulaLabel: text(researchTextLimits.calculationFormula),
        result: labeledValueSchema,
      })
      .strict(),
  })
  .strict();

const roadmapSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('roadmap'),
    data: z
      .object({
        milestones: z
          .array(
            z
              .object({
                label: text(researchTextLimits.roadmapLabel),
                description: text(researchTextLimits.roadmapDescription),
              })
              .strict(),
          )
          .min(1)
          .max(researchTextLimits.roadmapItems),
      })
      .strict(),
  })
  .strict();

const conclusionSceneSchema = z
  .object({
    ...commonSceneShape,
    kind: z.literal('conclusion'),
    data: z
      .object({
        summary: text(researchTextLimits.conclusionSummary),
        cta: text(researchTextLimits.conclusionCta).optional(),
      })
      .strict(),
  })
  .strict();

export const sceneKinds = [
  'hook',
  'statement',
  'comparison',
  'cards',
  'network',
  'chart',
  'process',
  'layers',
  'calculation',
  'roadmap',
  'conclusion',
] as const;

export const sceneSpecSchema = z.discriminatedUnion('kind', [
  hookSceneSchema,
  statementSceneSchema,
  comparisonSceneSchema,
  cardsSceneSchema,
  networkSceneSchema,
  chartSceneSchema,
  processSceneSchema,
  layersSceneSchema,
  calculationSceneSchema,
  roadmapSceneSchema,
  conclusionSceneSchema,
]);

export const timelineEntrySchema = z
  .object({
    sceneId: id,
    startFrame: z.number().int().min(0).max(2_000_000),
    endFrame: z.number().int().positive().max(2_000_000),
  })
  .strict()
  .refine((entry) => entry.endFrame > entry.startFrame, {
    message: 'Timeline entries must have a positive duration.',
  });

export const timelineSpecSchema = z
  .object({
    fps: z.literal(30).default(30),
    width: z.literal(1920).default(1920),
    height: z.literal(1080).default(1080),
    entries: z.array(timelineEntrySchema).min(6).max(18),
  })
  .strict()
  .superRefine((timeline, context) => {
    timeline.entries.forEach((entry, index) => {
      if (index === 0 && entry.startFrame !== 0) {
        context.addIssue({code: z.ZodIssueCode.custom, message: 'Timeline must start at frame 0.'});
      }
      const previous = timeline.entries[index - 1];
      if (previous && entry.startFrame < previous.endFrame) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Timeline entries must be ordered and non-overlapping.',
          path: ['entries', index],
        });
      }
    });
  });

const directorTransitionTypeSchema = z.enum(['cut', 'match', 'push', 'wipe', 'morph', 'zoom-through']);
const directorDirectionSchema = z.enum(['none', 'up', 'down', 'left', 'right', 'in', 'out']);
const directorContinuitySchema = z.object({
  fromBeatId: id.nullable(),
  toBeatId: id.nullable(),
  type: directorTransitionTypeSchema,
  durationSeconds: z.number().min(0).max(2),
  direction: directorDirectionSchema.optional(),
  semanticElement: id.optional(),
  reason: text(120).optional(),
}).strict();
export const renderDirectorSpecSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/),
  planningHash: z.string().regex(/^[a-f0-9]{64}$/u),
  styleProfile: z.object({name: z.literal('Editorial Systems'), background: z.enum(['neutral-light', 'neutral-dark']).optional(), structureTone: z.enum(['ink', 'soft', 'high-contrast']).optional(), signalColor: z.enum(['blue', 'cyan', 'green', 'amber', 'red']).optional(), positiveColor: z.enum(['green', 'blue', 'cyan']).optional(), negativeColor: z.enum(['red', 'amber']).optional(), density: z.enum(['compact', 'balanced', 'spacious']), subtitlePlacement: z.enum(['contextual-bottom', 'bottom', 'contextual']).optional(), motionCharacter: z.enum(['precise', 'calm', 'energetic']).optional(), defaultTransition: directorTransitionTypeSchema.optional()}).strict(),
  chapters: z.array(z.object({chapterId: id, intent: text(240).optional(), motif: z.enum(['grid', 'flow', 'layers', 'network', 'editorial']).optional(), pacing: z.enum(['measured', 'progressive', 'decisive']), spatialModel: z.enum(['centered', 'left-to-right', 'radial', 'stacked']).optional()}).strict()).min(1).max(10),
  beats: z.array(z.object({
    beatId: id,
    visualMetaphor: text(240),
    motionCues: z.array(z.object({id, beatId: id.optional(), narrationCueId: id.optional(), action: z.enum(['reveal', 'focus', 'transform', 'connect', 'accumulate', 'compare', 'resolve', 'camera']), targetAnchor: id, focus: text(120).optional(), easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out', 'spring']).optional(), atSeconds: z.number().min(0).max(30), durationSeconds: z.number().positive().max(4), intensity: z.number().min(0).max(1), direction: directorDirectionSchema.optional(), layer: z.number().int().min(0).max(20).optional()}).strict()).min(3).max(5),
    continuityIn: directorContinuitySchema,
    continuityOut: directorContinuitySchema,
    soundCues: z.array(z.object({id, beatId: id.optional(), motionCueId: id.optional(), narrationCueId: id.optional(), kind: z.enum(['tick', 'whoosh', 'impact', 'pulse', 'riser']), atSeconds: z.number().min(0).max(30), durationSeconds: z.number().positive().max(4).optional(), gainDb: z.number().min(-36).max(-6), duckUnderNarration: z.boolean().optional()}).strict()).max(3),
    intentionalHolds: z.array(z.object({atSeconds: z.number().min(0).max(30), durationSeconds: z.number().positive().max(2), reason: text(120)}).strict()).max(2),
  }).strict()).min(12).max(18),
}).strict();

const directedCueSchema = z.object({id, startFrame: z.number().int().nonnegative(), endFrame: z.number().int().positive(), text: z.string().max(1_000).optional(), targetAnchor: id.optional(), action: z.enum(['reveal', 'focus', 'transform', 'connect', 'accumulate', 'compare', 'resolve', 'camera']).optional(), kind: z.enum(['tick', 'whoosh', 'impact', 'pulse', 'riser']).optional(), gainDb: z.number().min(-36).max(-6).optional()}).strict().refine((cue) => cue.endFrame >= cue.startFrame);
export const renderDirectedTimelineSchema = z.object({
  schemaVersion: z.literal(1),
  fps: z.literal(30),
  durationInFrames: z.number().int().positive().max(2_000_000),
  entries: z.array(z.object({
    beatId: id,
    startFrame: z.number().int().nonnegative(),
    endFrame: z.number().int().positive(),
    narration: z.array(directedCueSchema),
    subtitles: z.array(directedCueSchema),
    motion: z.array(directedCueSchema),
    sound: z.array(directedCueSchema),
    transitionIn: z.object({startFrame: z.number().int().nonnegative(), endFrame: z.number().int().nonnegative(), type: directorTransitionTypeSchema}).strict(),
    transitionOut: z.object({startFrame: z.number().int().nonnegative(), endFrame: z.number().int().positive(), type: directorTransitionTypeSchema}).strict(),
  }).strict()).min(12).max(18),
}).strict();

export const researchVideoStudioSchema = z
  .object({
    metadata: z
      .object({
        title: text(80).default('通用研究视频'),
        language: text(20).default('zh-CN'),
        author: text(60).default('研究团队'),
      })
      .strict()
      .default({title: '通用研究视频', language: 'zh-CN', author: '研究团队'}),
    claims: z.array(claimSchema).min(1).max(100),
    scenes: z.array(sceneSpecSchema).min(6).max(18),
    timeline: timelineSpecSchema,
    musicAsset: audioAssetPath.optional(),
    narrationVolume: z.number().min(0).max(1).optional(),
    musicVolume: z.number().min(0).max(1).optional(),
    director: z.union([renderDirectorSpecSchema, directorSpecV2Schema]).optional(),
    directedTimeline: renderDirectedTimelineSchema.optional(),
    motionProgram: motionProgramV2Schema.optional(),
    continuityPlan: sequenceContinuityPlanSchema.optional(),
    continuityHash: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
  })
  .strict();

export const researchVideoSchema = researchVideoStudioSchema.superRefine(
  (spec, context) => {
    const claimIds = new Set(spec.claims.map((claim) => claim.id));
    const numericClaimIds = new Set(
      spec.claims.filter((claim) => claim.claimType === 'number').map((claim) => claim.id),
    );
    if (claimIds.size !== spec.claims.length) {
      context.addIssue({code: z.ZodIssueCode.custom, message: 'Claim IDs must be unique.'});
    }

    const sceneIds = new Set(spec.scenes.map((scene) => scene.id));
    if (sceneIds.size !== spec.scenes.length) {
      context.addIssue({code: z.ZodIssueCode.custom, message: 'Scene IDs must be unique.'});
    }
    if (spec.directedTimeline) {
      const directedIds = spec.directedTimeline.entries.map((entry) => entry.beatId);
      const timelineIds = spec.timeline.entries.map((entry) => entry.sceneId);
      if (JSON.stringify(directedIds) !== JSON.stringify(timelineIds)) context.addIssue({code: z.ZodIssueCode.custom, message: 'Directed timeline beat order must match the render timeline.', path: ['directedTimeline', 'entries']});
      if (spec.directedTimeline.durationInFrames !== spec.timeline.entries.at(-1)?.endFrame) context.addIssue({code: z.ZodIssueCode.custom, message: 'Directed timeline duration must match the render timeline.', path: ['directedTimeline', 'durationInFrames']});
    }
    if (spec.director?.schemaVersion === 2 && !spec.motionProgram) {
      context.addIssue({code: z.ZodIssueCode.custom, message: 'DirectorSpec V2 requires a matching MotionProgram.', path: ['motionProgram']});
    }
    if (spec.motionProgram) {
      if (spec.director?.schemaVersion !== 2) context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram V2 requires DirectorSpec V2.', path: ['director']});
      const programIds = spec.motionProgram.beats.map((beat) => beat.beatId);
      const timelineIds = spec.timeline.entries.map((entry) => entry.sceneId);
      if (JSON.stringify(programIds) !== JSON.stringify(timelineIds)) context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram Beat order must match the render timeline.', path: ['motionProgram', 'beats']});
      if (spec.motionProgram.durationInFrames !== spec.timeline.entries.at(-1)?.endFrame) context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram duration must match the render timeline.', path: ['motionProgram', 'durationInFrames']});
      if (spec.director?.schemaVersion === 2 && spec.motionProgram.inputs.planningHash !== spec.director.planningHash) context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram planning Hash must match DirectorSpec.', path: ['motionProgram', 'inputs', 'planningHash']});
    }
    if (Boolean(spec.continuityPlan) !== Boolean(spec.continuityHash)) context.addIssue({code: z.ZodIssueCode.custom, message: 'Continuity plan and continuity Hash must be supplied together.', path: ['continuityPlan']});
    if (spec.continuityPlan) {
      if (spec.director?.schemaVersion !== 2 || !spec.motionProgram) context.addIssue({code: z.ZodIssueCode.custom, message: 'SequenceContinuityPlan requires DirectorSpec and MotionProgram V2.', path: ['continuityPlan']});
      if (spec.director?.schemaVersion === 2 && spec.continuityPlan.planningHash !== spec.director.planningHash) context.addIssue({code: z.ZodIssueCode.custom, message: 'Continuity planning Hash must match DirectorSpec.', path: ['continuityPlan', 'planningHash']});
      if (spec.motionProgram?.inputs.continuityHash !== spec.continuityHash) context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram continuity Hash must match render props.', path: ['motionProgram', 'inputs', 'continuityHash']});
    } else if (spec.motionProgram?.inputs.continuityHash) {
      context.addIssue({code: z.ZodIssueCode.custom, message: 'MotionProgram continuity Hash requires a continuity plan.', path: ['motionProgram', 'inputs', 'continuityHash']});
    }

    spec.scenes.forEach((scene, sceneIndex) => {
      scene.sourceClaimIds.forEach((claimId, claimIndex) => {
        if (!claimIds.has(claimId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Unknown claim: ${claimId}`,
            path: ['scenes', sceneIndex, 'sourceClaimIds', claimIndex],
          });
        }
      });

      if (
        (scene.kind === 'chart' || scene.kind === 'calculation') &&
        !scene.sourceClaimIds.some((claimId) => numericClaimIds.has(claimId))
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${scene.kind} scenes must cite at least one numeric claim.`,
          path: ['scenes', sceneIndex, 'sourceClaimIds'],
        });
      }

      scene.subtitleSegments.forEach((segment, segmentIndex) => {
        const previous = scene.subtitleSegments[segmentIndex - 1];
        if (previous && segment.startSeconds < previous.endSeconds) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Subtitle segments must be ordered and non-overlapping.',
            path: ['scenes', sceneIndex, 'subtitleSegments', segmentIndex],
          });
        }
        if (segment.endSeconds > scene.plannedDurationSeconds) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Subtitle segments must fit within the planned scene duration.',
            path: ['scenes', sceneIndex, 'subtitleSegments', segmentIndex],
          });
        }
      });

      if (scene.kind === 'network') {
        const nodeIds = new Set(scene.data.nodes.map((node) => node.id));
        if (nodeIds.size !== scene.data.nodes.length) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Network node IDs must be unique.',
            path: ['scenes', sceneIndex, 'data', 'nodes'],
          });
        }
        scene.data.edges.forEach((edge, edgeIndex) => {
          if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Network edges must reference existing nodes.',
              path: ['scenes', sceneIndex, 'data', 'edges', edgeIndex],
            });
          }
        });
      }
    });

    if (spec.timeline.entries.length !== spec.scenes.length) {
      context.addIssue({code: z.ZodIssueCode.custom, message: 'Timeline must contain every scene exactly once.'});
      return;
    }

    spec.timeline.entries.forEach((entry, index) => {
      const scene = spec.scenes[index];
      if (!scene || entry.sceneId !== scene.id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Timeline order must match scene order.',
          path: ['timeline', 'entries', index, 'sceneId'],
        });
        return;
      }
      const plannedFrames = Math.ceil(
        scene.plannedDurationSeconds * spec.timeline.fps,
      );
      if (entry.endFrame - entry.startFrame < plannedFrames) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Timeline entry is shorter than the planned scene duration.',
          path: ['timeline', 'entries', index],
        });
      }
    });
  },
);

export type Claim = z.infer<typeof claimSchema>;
export type SceneSpec = z.infer<typeof sceneSpecSchema>;
export type TimelineSpec = z.infer<typeof timelineSpecSchema>;
export type ResearchVideoSpec = z.infer<typeof researchVideoSchema>;

const defaultSceneCommon = {
  narration: '这一页展示研究中的关键结论，并说明证据如何支持判断。',
  subtitleSegments: [{text: '证据如何支持判断', startSeconds: 0, endSeconds: 2}],
  plannedDurationSeconds: 4,
  sourceClaimIds: ['default-claim'],
};

const defaultScenes: ResearchVideoSpec['scenes'] = [
  {...defaultSceneCommon, id: 'S01', kind: 'hook', title: '研究问题', data: {eyebrow: '研究开场', keyMessage: '什么真正决定长期价值？'}},
  {...defaultSceneCommon, id: 'S02', kind: 'statement', title: '核心判断', data: {body: '长期结果来自可验证的经营事实。', emphasis: '可验证'}},
  {...defaultSceneCommon, id: 'S03', kind: 'comparison', title: '关键对比', data: {left: {label: '表象', items: ['短期变化']}, right: {label: '本质', items: ['长期能力']}}},
  {...defaultSceneCommon, id: 'S04', kind: 'cards', title: '证据卡片', data: {cards: [{title: '事实', body: '检查一手资料与口径'}]}},
  {...defaultSceneCommon, id: 'S05', kind: 'process', title: '研究流程', data: {steps: [{title: '验证', description: '交叉检查关键证据'}]}},
  {...defaultSceneCommon, id: 'S06', kind: 'conclusion', title: '研究结论', data: {summary: '让事实、判断与行动形成闭环。'}},
];

export const researchVideoDefaults: ResearchVideoSpec = {
  metadata: {title: '通用研究视频', language: 'zh-CN', author: '研究团队'},
  claims: [{
    id: 'default-claim',
    statement: '关键判断由可验证事实支持。',
    sourceQuote: '关键判断由可验证事实支持。',
    sourceLocator: '默认示例',
    claimType: 'fact',
  }],
  scenes: defaultScenes,
  timeline: {
    fps: 30,
    width: 1920,
    height: 1080,
    entries: defaultScenes.map((scene, index) => ({
      sceneId: scene.id,
      startFrame: index * 120,
      endFrame: (index + 1) * 120,
    })),
  },
};
