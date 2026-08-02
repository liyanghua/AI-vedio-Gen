import {z} from 'zod';

const sceneKindValues = ['hook', 'statement', 'comparison', 'cards', 'network', 'chart', 'process', 'layers', 'calculation', 'roadmap', 'conclusion'] as const;

export const recipeFamilies = ['editorial', 'modular', 'flow', 'quantitative', 'spatial', 'transition'] as const;
export const beatRecipeIds = [
  'statement-spotlight',
  'split-text-stagger',
  'fragmented-grid-build',
  'card-deal-accumulate',
  'list-stack-press',
  'row-embed',
  'compile-pipeline',
  'diagram-cascade',
  'draw-path-trace',
  'integration-hub-map',
  'axis-rescale',
  'dot-swarm-regroup',
  'comparison-scrub',
  'metric-roll-resolve',
  'layered-runtime-dolly',
  'timeline-travel',
] as const;
export const transitionRecipeIds = ['line-carry', 'shared-element-match'] as const;
export const transitionBindingIds = ['cut', ...transitionRecipeIds] as const;
export const motionPhases = ['anticipation', 'action', 'settle', 'hold'] as const;
export const soundKinds = ['tick', 'whoosh', 'impact', 'pulse', 'riser'] as const;

export const recipeFamilySchema = z.enum(recipeFamilies);
export const beatRecipeIdSchema = z.enum(beatRecipeIds);
export const transitionRecipeIdSchema = z.enum(transitionRecipeIds);
export const transitionBindingIdSchema = z.enum(transitionBindingIds);
export const motionPhaseSchema = z.enum(motionPhases);
export const soundKindSchema = z.enum(soundKinds);
export const sceneKindSchema = z.enum(sceneKindValues);
export const recipeIdSchema = z.union([beatRecipeIdSchema, transitionRecipeIdSchema]);

export const safeDirectorIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u);
export const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/u);
const directionSchema = z.enum(['up', 'down', 'left', 'right']);

const parameterSchemas = {
  'statement-spotlight': z.object({entryDirection: z.enum(['up', 'left', 'right']), focusScale: z.number().min(1.03).max(1.1), spotlightOpacity: z.number().min(0.08).max(0.22)}).strict(),
  'split-text-stagger': z.object({splitAxis: z.enum(['horizontal', 'vertical']), staggerSeconds: z.number().min(0.08).max(0.2), emphasisSide: z.enum(['left', 'right', 'balanced'])}).strict(),
  'fragmented-grid-build': z.object({columns: z.number().int().min(2).max(4), scatterRatio: z.number().min(0.05).max(0.22), resolveMode: z.enum(['align', 'converge', 'connect'])}).strict(),
  'card-deal-accumulate': z.object({dealDirection: z.enum(['left', 'right', 'bottom']), staggerSeconds: z.number().min(0.08).max(0.18), finalLayout: z.enum(['row', 'grid', 'stack'])}).strict(),
  'list-stack-press': z.object({itemStaggerSeconds: z.number().min(0.06).max(0.16), compressionRatio: z.number().min(0.05).max(0.2), activeMode: z.enum(['sequential', 'narration'])}).strict(),
  'row-embed': z.object({entryDirection: z.enum(['left', 'right']), embedDepthRatio: z.number().min(0.02).max(0.1), focusPulse: z.number().int().min(0).max(2)}).strict(),
  'compile-pipeline': z.object({flowDirection: z.enum(['left-to-right', 'top-to-bottom']), pulseCount: z.number().int().min(1).max(3), resultScale: z.number().min(1.03).max(1.1)}).strict(),
  'diagram-cascade': z.object({cascadeDirection: z.enum(['down', 'right', 'radial']), levelStaggerSeconds: z.number().min(0.1).max(0.22), branchMode: z.enum(['breadth-first', 'depth-first'])}).strict(),
  'draw-path-trace': z.object({traceDirection: z.enum(['forward', 'reverse']), lineWidth: z.number().min(2).max(8), nodePulse: z.number().int().min(0).max(2)}).strict(),
  'integration-hub-map': z.object({orbitRadiusRatio: z.number().min(0.2).max(0.38), connectionStaggerSeconds: z.number().min(0.08).max(0.18), hubPulse: z.number().int().min(0).max(2)}).strict(),
  'axis-rescale': z.object({axisMode: z.enum(['x', 'y', 'both']), rescaleFactor: z.number().min(0.6).max(1.8), highlightSeries: z.number().int().min(1).max(3)}).strict(),
  'dot-swarm-regroup': z.object({dotCount: z.number().int().min(12).max(48), clusterCount: z.number().int().min(2).max(5), regroupPattern: z.enum(['cluster', 'lanes', 'rank'])}).strict(),
  'comparison-scrub': z.object({scrubAxis: z.enum(['horizontal', 'vertical']), dividerStart: z.number().min(0.25).max(0.45), dividerEnd: z.number().min(0.55).max(0.75), resolveSide: z.enum(['left', 'right', 'balanced'])}).strict(),
  'metric-roll-resolve': z.object({rollRatio: z.number().min(0.25).max(0.55), decimalPlaces: z.number().int().min(0).max(2), resolveScale: z.number().min(1.02).max(1.1)}).strict(),
  'layered-runtime-dolly': z.object({depthScale: z.number().min(0.94).max(1.1), layerGapRatio: z.number().min(0.03).max(0.1), focusLayer: z.number().int().min(1).max(5)}).strict(),
  'timeline-travel': z.object({travelDirection: z.enum(['right', 'down']), milestoneStaggerSeconds: z.number().min(0.1).max(0.22), cameraFollow: z.enum(['none', 'soft'])}).strict(),
} as const;

export const recipeParameterSchemas = parameterSchemas;

export const phaseRangeSchema = z.object({startRatio: z.number().min(0).max(1), endRatio: z.number().min(0).max(1)}).strict().refine((range) => range.endRatio > range.startRatio, {message: 'Phase end must be after phase start.'});
export const phaseOverridesSchema = z.object({anticipation: phaseRangeSchema.optional(), action: phaseRangeSchema.optional(), settle: phaseRangeSchema.optional(), hold: phaseRangeSchema.optional()}).strict();
const anchorBindingsSchema = z.record(safeDirectorIdSchema, safeDirectorIdSchema);

const bindingFor = <Id extends keyof typeof parameterSchemas>(recipeId: Id) => z.object({
  recipeId: z.literal(recipeId),
  recipeVersion: z.literal(1),
  anchorBindings: anchorBindingsSchema,
  parameters: parameterSchemas[recipeId],
  phaseOverrides: phaseOverridesSchema.optional(),
}).strict();

export const recipeBindingSchema = z.discriminatedUnion('recipeId', beatRecipeIds.map((recipeId) => bindingFor(recipeId)) as unknown as [ReturnType<typeof bindingFor>, ReturnType<typeof bindingFor>, ...Array<ReturnType<typeof bindingFor>>]);

const transitionBase = {
  recipeVersion: z.literal(1),
  fromBeatId: safeDirectorIdSchema.nullable(),
  toBeatId: safeDirectorIdSchema.nullable(),
  anchorBindings: anchorBindingsSchema,
  reason: z.string().trim().min(1).max(160).optional(),
};
export const transitionRecipeBindingSchema = z.discriminatedUnion('recipeId', [
  z.object({...transitionBase, recipeId: z.literal('cut'), parameters: z.object({durationSeconds: z.literal(0)}).strict()}).strict(),
  z.object({...transitionBase, recipeId: z.literal('line-carry'), parameters: z.object({direction: directionSchema, durationSeconds: z.number().min(0.25).max(0.8), lineWidth: z.number().min(2).max(8)}).strict()}).strict(),
  z.object({...transitionBase, recipeId: z.literal('shared-element-match'), parameters: z.object({matchMode: z.enum(['position', 'position-scale', 'position-scale-shape']), durationSeconds: z.number().min(0.3).max(1), crossfadeRatio: z.number().min(0.15).max(0.45)}).strict()}).strict(),
]);

export const soundPatternSchema = z.object({events: z.array(z.object({id: safeDirectorIdSchema, phase: motionPhaseSchema, kind: soundKindSchema, gainDb: z.number().min(-36).max(-6), narrationCueId: safeDirectorIdSchema.optional()}).strict()).max(4)}).strict();
export const intentionalHoldSchema = z.object({atSeconds: z.number().min(0).max(30), durationSeconds: z.number().positive().max(2), reason: z.string().trim().min(1).max(120)}).strict();

export const recipeRecommendationSchema = z.object({
  beatId: safeDirectorIdSchema,
  recipeId: beatRecipeIdSchema,
  family: recipeFamilySchema.exclude(['transition']),
  score: z.number().min(0).max(100),
  reasons: z.array(z.string().trim().min(1).max(240)).min(1).max(8),
  warnings: z.array(z.string().trim().min(1).max(240)).max(8),
  proposedBinding: recipeBindingSchema,
}).strict();

export const recipeRecommendationsArtifactSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u),
  planningHash: sha256Schema,
  registryVersion: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,63}$/u),
  generatedAt: z.iso.datetime({offset: true}),
  model: z.string().trim().min(1).max(200).optional(),
  beats: z.array(z.object({beatId: safeDirectorIdSchema, selectedRecipeId: beatRecipeIdSchema, candidates: z.array(recipeRecommendationSchema).min(1).max(3)}).strict()).min(1).max(18),
}).strict();

const frameRangeSchema = z.object({startFrame: z.number().int().nonnegative(), endFrame: z.number().int().positive()}).strict().refine((range) => range.endFrame > range.startFrame);
const commonTrack = {id: safeDirectorIdSchema, startFrame: z.number().int().nonnegative(), endFrame: z.number().int().positive()};
export const motionProgramV2Schema = z.object({
  schemaVersion: z.literal(2),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u),
  fps: z.number().int().min(1).max(120),
  durationInFrames: z.number().int().positive(),
  inputs: z.object({planningHash: sha256Schema, directorHash: sha256Schema, measuredTimelineHash: sha256Schema, registryVersion: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,63}$/u), continuityHash: sha256Schema.optional()}).strict(),
  beats: z.array(z.object({
    beatId: safeDirectorIdSchema,
    recipeId: beatRecipeIdSchema,
    startFrame: z.number().int().nonnegative(),
    visualStartFrame: z.number().int().nonnegative().optional(),
    endFrame: z.number().int().positive(),
    phases: z.object({anticipation: frameRangeSchema, action: frameRangeSchema, settle: frameRangeSchema, hold: frameRangeSchema}).strict(),
    tracks: z.object({
      anchor: z.array(z.object({...commonTrack, anchorId: safeDirectorIdSchema, property: z.enum(['opacity', 'translateX', 'translateY', 'scale', 'rotation', 'clipProgress', 'emphasis']), from: z.number().finite(), to: z.number().finite(), easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out', 'calm', 'precise', 'snappy'])}).strict()),
      camera: z.array(z.object({...commonTrack, scaleFrom: z.number().min(0.94).max(1.12), scaleTo: z.number().min(0.94).max(1.12), translateX: z.number().min(-0.08).max(0.08), translateY: z.number().min(-0.08).max(0.08)}).strict()),
      overlay: z.array(z.object({...commonTrack, kind: z.enum(['spotlight', 'divider', 'emphasis-box', 'mask']), anchorId: safeDirectorIdSchema.optional(), intensity: z.number().min(0).max(1)}).strict()),
      path: z.array(z.object({...commonTrack, fromAnchor: safeDirectorIdSchema, toAnchor: safeDirectorIdSchema, progressFrom: z.number().min(0).max(1), progressTo: z.number().min(0).max(1), lineWidth: z.number().min(2).max(8)}).strict()),
      sound: z.array(z.object({...commonTrack, kind: soundKindSchema, gainDb: z.number().min(-36).max(-6), bridge: z.boolean().optional(), fromBeatId: safeDirectorIdSchema.optional(), toBeatId: safeDirectorIdSchema.optional()}).strict()),
      transition: z.array(z.object({...commonTrack, recipeId: transitionBindingIdSchema, role: z.enum(['incoming', 'outgoing']).optional(), fromBeatId: safeDirectorIdSchema.optional(), toBeatId: safeDirectorIdSchema.optional(), boundaryId: safeDirectorIdSchema.optional(), fromAnchor: safeDirectorIdSchema.optional(), toAnchor: safeDirectorIdSchema.optional()}).strict()),
    }).strict(),
    qaFrames: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    stateFrames: z.array(z.number().int().nonnegative()).min(4).max(12),
  }).strict()).min(1).max(18),
}).strict();

export type RecipeFamily = z.infer<typeof recipeFamilySchema>;
export type BeatRecipeId = z.infer<typeof beatRecipeIdSchema>;
export type RecipeBinding = z.infer<typeof recipeBindingSchema>;
export type TransitionRecipeBinding = z.infer<typeof transitionRecipeBindingSchema>;
export type RecipeRecommendation = z.infer<typeof recipeRecommendationSchema>;
export type RecipeRecommendationsArtifact = z.infer<typeof recipeRecommendationsArtifactSchema>;
export type MotionProgramV2 = z.infer<typeof motionProgramV2Schema>;
export type SceneKind = z.infer<typeof sceneKindSchema>;
export type RecipeParameters = z.infer<(typeof parameterSchemas)[keyof typeof parameterSchemas]>;

export interface ShotRecipeDefinition {
  id: BeatRecipeId | (typeof transitionRecipeIds)[number];
  displayName: string;
  version: 1;
  family: RecipeFamily;
  kind: 'beat' | 'transition';
  purpose: string;
  compatibleSceneKinds: SceneKind[];
  semanticTags: string[];
  durationRangeSeconds: [number, number];
  energyRange: [number, number];
  anchorSlots: string[];
  parameterSchemaId?: string;
  defaultParameters: Record<string, string | number | boolean>;
  phases: {anticipation: number; action: number; settle: number; hold: number};
  fallbackRecipeId: BeatRecipeId | (typeof transitionBindingIds)[number];
  usageLimits: {maxPerVideo: number; maxPerChapter: number};
  qualityRules: string[];
  fixtureId: string;
  qaFrameRatios: [number, number];
  attribution: string;
}

export type ShotRecipeSourceDefinition = Omit<ShotRecipeDefinition, 'displayName'>;
