import {z} from 'zod';
import type {PlanningBundleV2} from '../../shared/contracts';
import type {DirectorSpecV2} from './director-v2';
import {getSemanticAnchors} from './director';
import {getRecipe} from './recipes/registry';
import {safeDirectorIdSchema, sha256Schema, soundKindSchema} from './recipes/contracts';

const projectIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u);
const cameraDirectionSchema = z.enum(['static', 'left-to-right', 'right-to-left', 'push-in', 'pull-back']);
const visualCarryChannelSchema = z.enum(['anchor', 'line', 'color', 'shape', 'camera']);

const transitionSchema = z.discriminatedUnion('type', [
  z.object({type: z.literal('cut'), durationSeconds: z.literal(0)}).strict(),
  z.object({type: z.literal('line-carry'), durationSeconds: z.number().min(0.25).max(1), direction: z.enum(['up', 'down', 'left', 'right']), lineWidth: z.number().min(2).max(8)}).strict(),
  z.object({type: z.literal('shared-element-match'), durationSeconds: z.number().min(0.3).max(1), matchMode: z.enum(['position', 'position-scale', 'position-scale-shape']), fromAnchor: safeDirectorIdSchema, toAnchor: safeDirectorIdSchema}).strict(),
]);

export const sequenceContinuityPlanSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  planningHash: sha256Schema,
  directorHash: sha256Schema,
  assetsHash: sha256Schema,
  acts: z.array(z.object({
    id: safeDirectorIdSchema,
    title: z.enum(['问题与方案', '系统与执行', '质量与增长']),
    motif: z.enum(['question-grid', 'operating-flow', 'quality-loop']),
    spatialDirection: cameraDirectionSchema,
    signalColor: z.enum(['blue', 'cyan', 'green', 'amber', 'red']),
    cameraMotion: z.enum(['measured-push', 'lateral-travel', 'settled-pull-back']),
    soundVocabulary: z.array(soundKindSchema.exclude(['pulse'])).min(1).max(4),
    beatIds: z.array(safeDirectorIdSchema).min(1).max(18),
  }).strict()).length(3),
  boundaries: z.array(z.object({
    id: safeDirectorIdSchema,
    fromBeatId: safeDirectorIdSchema,
    toBeatId: safeDirectorIdSchema,
    semanticRelation: z.enum(['elaboration', 'contrast', 'cause-effect', 'progression', 'resolution']),
    carriedAnchors: z.array(safeDirectorIdSchema).min(1).max(6),
    cameraDirection: cameraDirectionSchema,
    colorCarry: z.enum(['signal', 'positive', 'negative', 'none']),
    shapeCarry: z.enum(['line', 'card', 'node', 'frame', 'none']),
    visualCarryChannels: z.array(visualCarryChannelSchema).min(1).max(5),
    transition: transitionSchema,
    soundBridge: z.object({kind: soundKindSchema.exclude(['pulse']), durationSeconds: z.number().min(0.15).max(2), gainDb: z.number().min(-36).max(-6)}).strict(),
    actBoundary: z.boolean(),
  }).strict()).min(1).max(17),
  imageStyle: z.object({
    palette: z.enum(['editorial-neutral', 'ink-signal', 'high-contrast']),
    texture: z.enum(['clean', 'paper-grain', 'technical-grid']),
    contrast: z.enum(['balanced', 'strong']),
    models: z.array(z.object({beatId: safeDirectorIdSchema, model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/u)}).strict()).max(18),
  }).strict(),
  soundBed: z.object({kind: z.enum(['minimal-ambient', 'light-percussive']), gainDb: z.number().min(-36).max(-12), duckDb: z.number().min(-18).max(-3)}).strict(),
}).strict();

export type SequenceContinuityPlan = z.infer<typeof sequenceContinuityPlanSchema>;
export type SequenceContinuityHashes = Pick<SequenceContinuityPlan, 'planningHash' | 'directorHash' | 'assetsHash'>;

export type SequenceContinuityIssue = {
  code: 'PROJECT_MISMATCH' | 'PLANNING_HASH_MISMATCH' | 'DIRECTOR_HASH_MISMATCH' | 'ASSETS_HASH_MISMATCH' | 'ACT_BEAT_COVERAGE' | 'ACT_CHAPTER_GROUPING' | 'BOUNDARY_COVERAGE' | 'ACT_BOUNDARY_MISMATCH' | 'VISUAL_CARRY_MISSING' | 'CROSS_ACT_CARRY' | 'CARRIED_ANCHOR_INVALID' | 'HARD_CUT_RUN' | 'LINE_CARRY_LIMIT' | 'LINE_CARRY_DURATION' | 'SHARED_ANCHOR_INVALID' | 'ADJACENT_RECIPE_REPEAT' | 'RECIPE_FAMILY_RUN' | 'MODEL_STYLE_CONSISTENCY';
  severity: 'blocker' | 'warning';
  message: string;
  beatId?: string;
  boundaryId?: string;
};

export type SequenceContinuityValidation = {
  issues: SequenceContinuityIssue[];
  gates: {hashBinding: boolean; continuity: boolean; styleConsistency: boolean; ready: boolean};
};

const actDefinitions = [
  {id: 'act-1', title: '问题与方案', motif: 'question-grid', spatialDirection: 'left-to-right', signalColor: 'blue', cameraMotion: 'measured-push', soundVocabulary: ['tick', 'whoosh']},
  {id: 'act-2', title: '系统与执行', motif: 'operating-flow', spatialDirection: 'left-to-right', signalColor: 'cyan', cameraMotion: 'lateral-travel', soundVocabulary: ['whoosh', 'impact']},
  {id: 'act-3', title: '质量与增长', motif: 'quality-loop', spatialDirection: 'pull-back', signalColor: 'green', cameraMotion: 'settled-pull-back', soundVocabulary: ['impact', 'riser']},
] as const;

export const chapterGroupSizes = (count: number): [number, number, number] => {
  const middle = Math.floor(count / 3);
  const remaining = count - middle;
  const first = Math.ceil(remaining / 2);
  return [first, middle, count - first - middle];
};

const sharedDetailAnchors = (planning: PlanningBundleV2, index: number) => {
  const from = planning.beats[index]!;
  const to = planning.beats[index + 1]!;
  if (from.visualData.kind !== to.visualData.kind) return [];
  const toAnchors = new Set(getSemanticAnchors(to));
  return getSemanticAnchors(from).filter((anchor) => !['title', 'primary-value'].includes(anchor) && toAnchors.has(anchor));
};

export const createSequenceContinuityPlan = (planning: PlanningBundleV2, _director: DirectorSpecV2, hashes: SequenceContinuityHashes): SequenceContinuityPlan => {
  const sizes = chapterGroupSizes(planning.chapters.length);
  let chapterCursor = 0;
  const acts = actDefinitions.map((definition, index) => {
    const chapterIds = new Set(planning.chapters.slice(chapterCursor, chapterCursor + sizes[index]).map((chapter) => chapter.id));
    chapterCursor += sizes[index];
    return {...definition, beatIds: planning.beats.filter((beat) => chapterIds.has(beat.chapterId)).map((beat) => beat.id)};
  });
  const actByBeat = new Map(acts.flatMap((act) => act.beatIds.map((beatId) => [beatId, act.id] as const)));
  const sounds = ['tick', 'whoosh', 'impact', 'riser'] as const;
  const boundaries = planning.beats.slice(0, -1).map((beat, index) => {
    const to = planning.beats[index + 1]!;
    const actBoundary = actByBeat.get(beat.id) !== actByBeat.get(to.id);
    const shared = sharedDetailAnchors(planning, index);
    const transition = shared[0]
      ? {type: 'shared-element-match' as const, durationSeconds: 0.5, matchMode: 'position-scale' as const, fromAnchor: shared[0], toAnchor: shared[0]}
      : index === 2
        ? {type: 'line-carry' as const, durationSeconds: 0.5, direction: 'right' as const, lineWidth: 4}
        : index % 3 === 2
          ? {type: 'shared-element-match' as const, durationSeconds: 0.5, matchMode: 'position' as const, fromAnchor: 'title', toAnchor: 'title'}
        : {type: 'cut' as const, durationSeconds: 0 as const};
    const carriedAnchors = shared.length > 0 ? shared.slice(0, 2) : ['title'];
    const visualCarryChannels = [...new Set([
      ...(shared.length > 0 ? ['anchor', 'shape'] as const : transition.type === 'line-carry' ? ['line'] as const : ['color'] as const),
      ...(actBoundary ? ['camera', 'color'] as const : []),
    ])];
    return {
      id: `boundary-${String(index + 1).padStart(2, '0')}`,
      fromBeatId: beat.id,
      toBeatId: to.id,
      semanticRelation: actBoundary ? 'progression' as const : 'elaboration' as const,
      carriedAnchors,
      cameraDirection: actBoundary ? 'push-in' as const : 'left-to-right' as const,
      colorCarry: 'signal' as const,
      shapeCarry: shared.length > 0 ? 'card' as const : transition.type === 'line-carry' ? 'line' as const : 'frame' as const,
      visualCarryChannels,
      transition,
      soundBridge: {kind: sounds[index % sounds.length], durationSeconds: 0.6, gainDb: -24},
      actBoundary,
    };
  });
  return sequenceContinuityPlanSchema.parse({
    schemaVersion: 1,
    projectId: planning.brief.projectId,
    ...hashes,
    acts,
    boundaries,
    imageStyle: {palette: 'editorial-neutral', texture: 'technical-grid', contrast: 'balanced', models: []},
    soundBed: {kind: 'minimal-ambient', gainDb: -30, duckDb: -9},
  });
};

const sameOrder = (left: string[], right: string[]) => left.length === right.length && left.every((value, index) => value === right[index]);

const expectedActBeatIds = (planning: PlanningBundleV2): string[][] => {
  const sizes = chapterGroupSizes(planning.chapters.length);
  let chapterCursor = 0;
  return sizes.map((size) => {
    const chapterIds = new Set(planning.chapters.slice(chapterCursor, chapterCursor + size).map((chapter) => chapter.id));
    chapterCursor += size;
    return planning.beats.filter((beat) => chapterIds.has(beat.chapterId)).map((beat) => beat.id);
  });
};

export const validateSequenceContinuityPlan = (planning: PlanningBundleV2, director: DirectorSpecV2, plan: SequenceContinuityPlan, expected: SequenceContinuityHashes): SequenceContinuityValidation => {
  const issues: SequenceContinuityIssue[] = [];
  const add = (code: SequenceContinuityIssue['code'], severity: SequenceContinuityIssue['severity'], message: string, context: Pick<SequenceContinuityIssue, 'beatId' | 'boundaryId'> = {}) => issues.push({code, severity, message, ...context});
  if (plan.projectId !== planning.brief.projectId || director.projectId !== planning.brief.projectId) add('PROJECT_MISMATCH', 'blocker', 'Continuity project binding does not match planning.');
  if (plan.planningHash !== expected.planningHash || director.planningHash !== expected.planningHash) add('PLANNING_HASH_MISMATCH', 'blocker', 'Continuity planning hash is stale.');
  if (plan.directorHash !== expected.directorHash) add('DIRECTOR_HASH_MISMATCH', 'blocker', 'Continuity director hash is stale.');
  if (plan.assetsHash !== expected.assetsHash) add('ASSETS_HASH_MISMATCH', 'blocker', 'Continuity assets hash is stale.');

  const planningBeatIds = planning.beats.map((beat) => beat.id);
  if (plan.acts.length !== 3 || !sameOrder(plan.acts.flatMap((act) => act.beatIds), planningBeatIds)) add('ACT_BEAT_COVERAGE', 'blocker', 'Acts must cover every Beat exactly once in planning order.');
  const expectedActs = expectedActBeatIds(planning);
  if (plan.acts.length !== expectedActs.length || expectedActs.some((beatIds, index) => !sameOrder(plan.acts[index]?.beatIds ?? [], beatIds))) add('ACT_CHAPTER_GROUPING', 'blocker', 'Act Beat membership must follow the chapter-derived three-act grouping.');
  const expectedActByBeat = new Map(expectedActs.flatMap((beatIds, actIndex) => beatIds.map((beatId) => [beatId, actIndex] as const)));
  const expectedPairs = planning.beats.slice(0, -1).map((beat, index) => `${beat.id}>${planning.beats[index + 1]!.id}`);
  const actualPairs = plan.boundaries.map((boundary) => `${boundary.fromBeatId}>${boundary.toBeatId}`);
  if (!sameOrder(actualPairs, expectedPairs)) add('BOUNDARY_COVERAGE', 'blocker', 'Continuity must cover every adjacent Beat boundary exactly once.');

  let hardCutRun = 0;
  let lineCarryCount = 0;
  for (const [index, boundary] of plan.boundaries.entries()) {
    const expectedFrom = planning.beats[index];
    const expectedTo = planning.beats[index + 1];
    const realActBoundary = Boolean(expectedFrom && expectedTo && expectedActByBeat.get(expectedFrom.id) !== expectedActByBeat.get(expectedTo.id));
    if (boundary.actBoundary !== realActBoundary) add('ACT_BOUNDARY_MISMATCH', 'blocker', 'Boundary act flag must match chapter-derived act membership.', {boundaryId: boundary.id});
    if (boundary.visualCarryChannels.length === 0) add('VISUAL_CARRY_MISSING', 'blocker', 'Every boundary requires a visual carry channel.', {boundaryId: boundary.id});
    if (realActBoundary && new Set(boundary.visualCarryChannels).size < 2) add('CROSS_ACT_CARRY', 'blocker', 'Act boundaries require at least two visual carry channels.', {boundaryId: boundary.id});
    const from = planning.beats.find((beat) => beat.id === boundary.fromBeatId);
    const to = planning.beats.find((beat) => beat.id === boundary.toBeatId);
    const fromAnchors = new Set(from ? getSemanticAnchors(from) : []);
    const toAnchors = new Set(to ? getSemanticAnchors(to) : []);
    if (boundary.carriedAnchors.length === 0 || boundary.carriedAnchors.some((anchor) => !fromAnchors.has(anchor) || !toAnchors.has(anchor))) add('CARRIED_ANCHOR_INVALID', 'blocker', 'Carried anchors must exist in both connected scenes.', {boundaryId: boundary.id});
    hardCutRun = boundary.transition.type === 'cut' ? hardCutRun + 1 : 0;
    if (hardCutRun === 3) add('HARD_CUT_RUN', 'blocker', 'More than two consecutive hard cuts are forbidden.', {boundaryId: boundary.id});
    if (boundary.transition.type === 'line-carry') {
      lineCarryCount += 1;
      if (lineCarryCount === 2) add('LINE_CARRY_LIMIT', 'blocker', 'Only one line-carry transition is allowed per video.', {boundaryId: boundary.id});
      if (boundary.transition.durationSeconds > 1) add('LINE_CARRY_DURATION', 'blocker', 'Line carry duration must not exceed one second.', {boundaryId: boundary.id});
    }
    if (boundary.transition.type === 'shared-element-match') {
      if (!fromAnchors.has(boundary.transition.fromAnchor) || !toAnchors.has(boundary.transition.toAnchor)) add('SHARED_ANCHOR_INVALID', 'blocker', 'Shared-element anchors must exist in both connected scenes.', {boundaryId: boundary.id});
    }
  }

  director.beats.forEach((beat, index) => {
    const previous = director.beats[index - 1];
    if (previous?.recipe.recipeId === beat.recipe.recipeId) add('ADJACENT_RECIPE_REPEAT', 'blocker', 'Adjacent Beats cannot use an identical recipe.', {beatId: beat.beatId});
  });
  for (const act of plan.acts) {
    let previousFamily: string | undefined;
    let run = 0;
    for (const beatId of act.beatIds) {
      const recipeId = director.beats.find((beat) => beat.beatId === beatId)?.recipe.recipeId;
      const family = recipeId ? getRecipe(recipeId)?.family : undefined;
      run = family && family === previousFamily ? run + 1 : 1;
      if (run === 3) add('RECIPE_FAMILY_RUN', 'blocker', 'An act cannot contain more than two consecutive recipes from one family.', {beatId});
      previousFamily = family;
    }
  }

  const actByBeat = new Map(plan.acts.flatMap((act) => act.beatIds.map((beatId) => [beatId, act.id] as const)));
  const modelsByAct = new Map<string, Set<string>>();
  for (const entry of plan.imageStyle.models) {
    const actId = actByBeat.get(entry.beatId);
    if (!actId) continue;
    const models = modelsByAct.get(actId) ?? new Set<string>();
    models.add(entry.model);
    modelsByAct.set(actId, models);
  }
  for (const [actId, models] of modelsByAct) if (models.size > 1) add('MODEL_STYLE_CONSISTENCY', 'warning', `Image models change within ${actId}; verify style consistency.`);

  const hashCodes = new Set<SequenceContinuityIssue['code']>(['PROJECT_MISMATCH', 'PLANNING_HASH_MISMATCH', 'DIRECTOR_HASH_MISMATCH', 'ASSETS_HASH_MISMATCH']);
  const blockers = issues.filter((issue) => issue.severity === 'blocker');
  return {issues, gates: {hashBinding: !blockers.some((issue) => hashCodes.has(issue.code)), continuity: !blockers.some((issue) => !hashCodes.has(issue.code)), styleConsistency: !issues.some((issue) => issue.code === 'MODEL_STYLE_CONSISTENCY'), ready: blockers.length === 0}};
};
