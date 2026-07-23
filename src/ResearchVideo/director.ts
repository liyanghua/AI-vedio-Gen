import {z} from 'zod';
import type {PlanningBundleV2, VisualBeat} from '../../shared/contracts';

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const transitionType = z.enum(['cut', 'match', 'push', 'wipe', 'morph', 'zoom-through']);
const motionAction = z.enum(['reveal', 'focus', 'transform', 'connect', 'accumulate', 'compare', 'resolve', 'camera']);
const direction = z.enum(['none', 'up', 'down', 'left', 'right', 'in', 'out']);

const motionCueSchema = z.object({
  id,
  beatId: id.optional(),
  narrationCueId: id.optional(),
  action: motionAction,
  targetAnchor: id,
  focus: z.string().trim().min(1).max(120).optional(),
  easing: z.enum(['linear', 'ease-in', 'ease-out', 'ease-in-out', 'spring']).optional(),
  atSeconds: z.number().min(0).max(30),
  durationSeconds: z.number().positive().max(4),
  intensity: z.number().min(0).max(1),
  direction: direction.optional(),
  layer: z.number().int().min(0).max(20).optional(),
}).strict();

const continuitySchema = z.object({
  fromBeatId: id.nullable(),
  toBeatId: id.nullable(),
  type: transitionType,
  durationSeconds: z.number().min(0).max(2),
  direction: direction.optional(),
  semanticElement: id.optional(),
  reason: z.string().trim().min(1).max(120).optional(),
}).strict();

export const directorSpecSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/),
  planningHash: hash,
  styleProfile: z.object({
    name: z.literal('Editorial Systems'),
    background: z.enum(['neutral-light', 'neutral-dark']).optional(),
    structureTone: z.enum(['ink', 'soft', 'high-contrast']).optional(),
    signalColor: z.enum(['blue', 'cyan', 'green', 'amber', 'red']).optional(),
    positiveColor: z.enum(['green', 'blue', 'cyan']).optional(),
    negativeColor: z.enum(['red', 'amber']).optional(),
    density: z.enum(['compact', 'balanced', 'spacious']),
    subtitlePlacement: z.enum(['contextual-bottom', 'bottom', 'contextual']).optional(),
    motionCharacter: z.enum(['precise', 'calm', 'energetic']).optional(),
    defaultTransition: transitionType.optional(),
  }).strict(),
  chapters: z.array(z.object({
    chapterId: id,
    intent: z.string().trim().min(1).max(240).optional(),
    motif: z.enum(['grid', 'flow', 'layers', 'network', 'editorial']).optional(),
    pacing: z.enum(['measured', 'progressive', 'decisive']),
    spatialModel: z.enum(['centered', 'left-to-right', 'radial', 'stacked']).optional(),
  }).strict()).min(1).max(10),
  beats: z.array(z.object({
    beatId: id,
    visualMetaphor: z.string().trim().min(1).max(240),
    motionCues: z.array(motionCueSchema).min(3).max(5),
    continuityIn: continuitySchema,
    continuityOut: continuitySchema,
    soundCues: z.array(z.object({
      id,
      beatId: id.optional(),
      motionCueId: id.optional(),
      narrationCueId: id.optional(),
      kind: z.enum(['tick', 'whoosh', 'impact', 'pulse', 'riser']),
      atSeconds: z.number().min(0).max(30),
      durationSeconds: z.number().positive().max(4).optional(),
      gainDb: z.number().min(-36).max(-6),
      duckUnderNarration: z.boolean().optional(),
    }).strict()).max(3),
    intentionalHolds: z.array(z.object({atSeconds: z.number().min(0).max(30), durationSeconds: z.number().positive().max(2), reason: z.string().trim().min(1).max(120)}).strict()).max(2),
  }).strict()).min(12).max(18),
}).strict();

export type DirectorSpec = z.infer<typeof directorSpecSchema>;
export type DirectorIssue = {code: 'PLANNING_HASH' | 'CHAPTER_MISMATCH' | 'BEAT_MISMATCH' | 'UNKNOWN_ANCHOR' | 'MOTION_OUT_OF_BOUNDS' | 'TRANSITION_ADJACENCY'; beatId: string; message: string};

export const getSemanticAnchors = (beat: VisualBeat): string[] => {
  const anchors = ['title', 'primary-value'];
  const data = beat.visualData;
  if (data.kind === 'cards') anchors.push(...data.cards.map((_, index) => `card-${index + 1}`));
  if (data.kind === 'process') anchors.push(...data.steps.map((_, index) => `step-${index + 1}`));
  if (data.kind === 'comparison') anchors.push('left', 'right');
  if (data.kind === 'network') anchors.push(...data.nodes.map((node) => node.id));
  if (data.kind === 'chart') anchors.push(...data.series.map((_, index) => `series-${index + 1}`));
  if (data.kind === 'layers') anchors.push(...data.layers.map((_, index) => `layer-${index + 1}`));
  if (data.kind === 'calculation') anchors.push('inputs', 'result');
  if (data.kind === 'roadmap') anchors.push(...data.milestones.map((_, index) => `milestone-${index + 1}`));
  if (data.kind === 'hook' || data.kind === 'statement' || data.kind === 'conclusion') anchors.push('message');
  return [...new Set(anchors)];
};

const continuity = (fromBeatId: string | null, toBeatId: string | null, type: z.infer<typeof transitionType>) => ({
  fromBeatId,
  toBeatId,
  type,
  durationSeconds: type === 'cut' ? 0 : 0.35,
});

const directionForBeat = (beat: VisualBeat, previousBeatId: string | null, nextBeatId: string | null): DirectorSpec['beats'][number] => {
  const anchors = getSemanticAnchors(beat);
  const primary = anchors[2] ?? 'primary-value';
  const secondary = anchors[3] ?? primary;
  const transitionOut = nextBeatId ? 'match' : 'cut';
  return {
    beatId: beat.id,
    visualMetaphor: beat.message,
    motionCues: [
      {id: `${beat.id}-m1`, action: 'reveal', targetAnchor: 'title', atSeconds: 0.15, durationSeconds: 0.45, intensity: 0.65},
      {id: `${beat.id}-m2`, action: 'reveal', targetAnchor: primary, atSeconds: 0.75, durationSeconds: 0.6, intensity: 0.8},
      {id: `${beat.id}-m3`, action: primary === secondary ? 'focus' : 'connect', targetAnchor: secondary, atSeconds: Math.min(beat.plannedDurationSeconds - 1.4, 2.2), durationSeconds: 0.8, intensity: 0.75},
      {id: `${beat.id}-m4`, action: 'focus', targetAnchor: primary, atSeconds: Math.max(2.8, beat.plannedDurationSeconds * 0.62), durationSeconds: 0.65, intensity: 0.82},
      {id: `${beat.id}-m5`, action: 'resolve', targetAnchor: 'primary-value', atSeconds: Math.max(0, beat.plannedDurationSeconds - 1.5), durationSeconds: 0.7, intensity: 0.9},
    ],
    soundCues: [{id: `${beat.id}-s1`, kind: 'pulse', atSeconds: 0.75, gainDb: -24}],
    intentionalHolds: [{atSeconds: Math.max(0, beat.plannedDurationSeconds - 0.45), durationSeconds: 0.35, reason: '结论收束'}],
    continuityIn: continuity(previousBeatId, beat.id, previousBeatId ? 'match' : 'cut'),
    continuityOut: continuity(beat.id, nextBeatId, transitionOut),
  };
};

export const createDefaultDirectorSpec = (planning: PlanningBundleV2, planningHash: string): DirectorSpec => directorSpecSchema.parse({
  schemaVersion: 1,
  projectId: planning.brief.projectId,
  planningHash,
  styleProfile: {name: 'Editorial Systems', background: 'neutral-light', structureTone: 'ink', signalColor: 'blue', positiveColor: 'green', negativeColor: 'red', density: 'balanced', subtitlePlacement: 'contextual-bottom', motionCharacter: 'precise', defaultTransition: 'match'},
  chapters: planning.chapters.map((chapter, index) => ({chapterId: chapter.id, intent: chapter.purpose, motif: 'grid' as const, pacing: index === planning.chapters.length - 1 ? 'decisive' as const : 'progressive' as const, spatialModel: 'centered' as const})),
  beats: planning.beats.map((beat, index) => directionForBeat(beat, planning.beats[index - 1]?.id ?? null, planning.beats[index + 1]?.id ?? null)),
});

export const validateDirectorSpec = (planning: PlanningBundleV2, director: DirectorSpec, planningHash = director.planningHash): DirectorIssue[] => {
  const issues: DirectorIssue[] = [];
  if (director.planningHash !== planningHash) issues.push({code: 'PLANNING_HASH', beatId: planning.beats[0]?.id ?? 'planning', message: 'DirectorSpec is stale for the planning bundle.'});
  const chapterIds = new Set(planning.chapters.map((chapter) => chapter.id));
  if (director.chapters.length !== chapterIds.size || director.chapters.some((chapter) => !chapterIds.has(chapter.chapterId))) issues.push({code: 'CHAPTER_MISMATCH', beatId: planning.beats[0]?.id ?? 'planning', message: 'Director chapters must match planning chapters.'});
  const byId = new Map(director.beats.map((beat) => [beat.beatId, beat]));
  planning.beats.forEach((beat, index) => {
    const direction = byId.get(beat.id);
    if (!direction) { issues.push({code: 'BEAT_MISMATCH', beatId: beat.id, message: 'Director entry is missing.'}); return; }
    const anchors = new Set(getSemanticAnchors(beat));
    for (const cue of direction.motionCues) {
      if (!anchors.has(cue.targetAnchor)) issues.push({code: 'UNKNOWN_ANCHOR', beatId: beat.id, message: `Unknown anchor ${cue.targetAnchor}.`});
      if (cue.atSeconds + cue.durationSeconds > beat.plannedDurationSeconds) issues.push({code: 'MOTION_OUT_OF_BOUNDS', beatId: beat.id, message: `Motion ${cue.id} exceeds the beat.`});
    }
    const expectedPrevious = planning.beats[index - 1]?.id ?? null;
    const expectedNext = planning.beats[index + 1]?.id ?? null;
    if (direction.continuityIn.fromBeatId !== expectedPrevious || direction.continuityIn.toBeatId !== beat.id || direction.continuityOut.fromBeatId !== beat.id || direction.continuityOut.toBeatId !== expectedNext) {
      issues.push({code: 'TRANSITION_ADJACENCY', beatId: beat.id, message: 'Continuity must connect adjacent beats.'});
    }
  });
  return issues;
};

const frame = (seconds: number, fps: number) => Math.round(seconds * fps);

export const compileDirectedTimeline = ({planning, director, fps}: {planning: PlanningBundleV2; director: DirectorSpec; fps: number}) => {
  const byId = new Map(director.beats.map((beat) => [beat.beatId, beat]));
  let cursor = 0;
  const entries = planning.beats.map((beat) => {
    const startFrame = cursor;
    const endFrame = startFrame + frame(beat.plannedDurationSeconds, fps);
    cursor = endFrame;
    const direction = byId.get(beat.id);
    if (!direction) throw new Error(`Missing director entry for ${beat.id}.`);
    let cueCursor = startFrame;
    const narration = beat.narrationCues.map((cue, index) => {
      const cueStart = cueCursor;
      const cueEnd = index === beat.narrationCues.length - 1 ? endFrame : startFrame + Math.floor((endFrame - startFrame) * (index + 1) / beat.narrationCues.length);
      cueCursor = cueEnd;
      return {id: cue.id, startFrame: cueStart, endFrame: cueEnd, text: cue.spokenText};
    });
    const transitionInFrames = frame(direction.continuityIn.durationSeconds, fps);
    const transitionOutFrames = frame(direction.continuityOut.durationSeconds, fps);
    return {
      beatId: beat.id,
      startFrame,
      endFrame,
      narration,
      subtitles: narration.map((cue, index) => ({...cue, text: beat.narrationCues[index]!.captionText})),
      motion: direction.motionCues.map((cue) => ({id: cue.id, action: cue.action, targetAnchor: cue.targetAnchor, startFrame: startFrame + frame(cue.atSeconds, fps), endFrame: Math.min(endFrame, startFrame + frame(cue.atSeconds + cue.durationSeconds, fps))})),
      sound: direction.soundCues.map((cue) => ({id: cue.id, kind: cue.kind, gainDb: cue.gainDb, startFrame: Math.min(endFrame - 1, startFrame + frame(cue.atSeconds, fps)), endFrame: Math.min(endFrame, startFrame + frame(cue.atSeconds, fps) + 1)})),
      transitionIn: {startFrame, endFrame: Math.min(endFrame, startFrame + transitionInFrames), type: direction.continuityIn.type},
      transitionOut: {startFrame: Math.max(startFrame, endFrame - transitionOutFrames), endFrame, type: direction.continuityOut.type},
    };
  });
  return {schemaVersion: 1 as const, fps, durationInFrames: cursor, entries};
};
