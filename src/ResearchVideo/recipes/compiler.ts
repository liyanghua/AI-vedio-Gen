import type {PlanningBundleV2} from '../../../shared/contracts';
import type {DirectorSpecV2} from '../director-v2';
import {validateDirectorSpecV2} from '../director-v2';
import {getSemanticAnchors} from '../director';
import {motionProgramV2Schema, type MotionProgramV2} from './contracts';
import {getRecipe} from './registry';

interface CompileMotionProgramInput {
  planning: PlanningBundleV2;
  director: DirectorSpecV2;
  planningHash: string;
  directorHash: string;
  measuredTimelineHash: string;
  fps: number;
  measuredDurations?: Record<string, number>;
}

const phaseFrames = (startFrame: number, endFrame: number, phases: {anticipation: number; action: number; settle: number; hold: number}) => {
  const duration = endFrame - startFrame;
  const anticipationEnd = startFrame + Math.max(1, Math.round(duration * phases.anticipation));
  const actionEnd = Math.min(endFrame - 2, anticipationEnd + Math.max(1, Math.round(duration * phases.action)));
  const settleEnd = Math.min(endFrame - 1, actionEnd + Math.max(1, Math.round(duration * phases.settle)));
  return {
    anticipation: {startFrame, endFrame: anticipationEnd},
    action: {startFrame: anticipationEnd, endFrame: actionEnd},
    settle: {startFrame: actionEnd, endFrame: settleEnd},
    hold: {startFrame: settleEnd, endFrame},
  };
};

const frameAt = (start: number, end: number, ratio: number) => Math.min(end - 1, start + Math.round((end - start) * ratio));

export const compileMotionProgramV2 = ({planning, director, planningHash, directorHash, measuredTimelineHash, fps, measuredDurations = {}}: CompileMotionProgramInput): MotionProgramV2 => {
  if (director.planningHash !== planningHash) throw new TypeError('Director planning hash is stale.');
  const validationIssues = validateDirectorSpecV2(planning, director, planningHash);
  if (validationIssues.length > 0) throw new TypeError(`Invalid DirectorSpec V2: ${validationIssues.map((issue) => `${issue.code}:${issue.beatId}`).join(', ')}`);
  let cursor = 0;
  const beats = planning.beats.map((beat, index) => {
    const direction = director.beats[index]!;
    const definition = getRecipe(direction.recipe.recipeId);
    if (!definition || definition.kind !== 'beat') throw new TypeError(`Unknown recipe ${direction.recipe.recipeId}.`);
    const startFrame = cursor;
    const durationSeconds = measuredDurations[beat.id] ?? beat.plannedDurationSeconds;
    const endFrame = startFrame + Math.max(1, Math.round(durationSeconds * fps));
    cursor = endFrame;
    const phases = phaseFrames(startFrame, endFrame, definition.phases);
    const qaFrames: [number, number] = [frameAt(startFrame, endFrame, definition.qaFrameRatios[0]), frameAt(startFrame, endFrame, definition.qaFrameRatios[1])];
    const primary = direction.recipe.anchorBindings.primary ?? direction.recipe.anchorBindings.title ?? 'primary-value';
    const secondary = direction.recipe.anchorBindings.secondary ?? primary;
    const title = direction.recipe.anchorBindings.title ?? 'title';
    const actionDirection = String((direction.recipe.parameters as Record<string, unknown>).entryDirection ?? (direction.recipe.parameters as Record<string, unknown>).travelDirection ?? 'right');
    const translateFrom = actionDirection === 'left' ? -0.06 : actionDirection === 'right' ? 0.06 : actionDirection === 'up' ? -0.05 : 0.05;
    const resolutionAnchors = [...new Set([
      ...Object.entries(direction.recipe.anchorBindings)
        .filter(([slot, anchorId]) => slot !== 'title' && anchorId !== title)
        .map(([, anchorId]) => anchorId),
      ...getSemanticAnchors(beat).filter((anchorId) => anchorId !== 'title' && anchorId !== 'primary-value'),
    ])].slice(0, 6);
    if (resolutionAnchors.length === 0) resolutionAnchors.push(primary);
    const resolutionTracks = resolutionAnchors.map((anchorId, anchorIndex) => ({
      id: `${beat.id}-r${anchorIndex + 1}`,
      startFrame: qaFrames[0],
      endFrame: Math.max(qaFrames[0] + 1, qaFrames[1]),
      anchorId,
      property: 'opacity' as const,
      from: Math.max(0.38, 0.68 - anchorIndex * 0.14),
      to: 1,
      easing: 'ease-in-out' as const,
    }));
    const anchor = [
      {id: `${beat.id}-a1`, startFrame: phases.anticipation.startFrame, endFrame: phases.anticipation.endFrame, anchorId: title, property: 'opacity' as const, from: 0.35, to: 1, easing: 'ease-out' as const},
      {id: `${beat.id}-a2`, startFrame: phases.action.startFrame, endFrame: phases.action.endFrame, anchorId: primary, property: actionDirection === 'up' || actionDirection === 'down' ? 'translateY' as const : 'translateX' as const, from: translateFrom, to: 0, easing: 'snappy' as const},
      {id: `${beat.id}-a3`, startFrame: phases.settle.startFrame, endFrame: phases.settle.endFrame, anchorId: primary, property: 'scale' as const, from: 1.04, to: 1, easing: 'precise' as const},
      {id: `${beat.id}-a4`, startFrame: phases.hold.startFrame, endFrame: phases.hold.endFrame, anchorId: primary, property: 'emphasis' as const, from: 0.25, to: 0.75, easing: 'ease-out' as const},
      ...resolutionTracks,
    ];
    const camera = definition.family === 'spatial'
      ? [{id: `${beat.id}-c1`, startFrame: phases.action.startFrame, endFrame: phases.settle.endFrame, scaleFrom: 1, scaleTo: Math.min(1.1, Number((direction.recipe.parameters as Record<string, unknown>).depthScale ?? 1.06)), translateX: 0.02, translateY: 0}]
      : [];
    const overlay = ['editorial', 'quantitative', 'modular'].includes(definition.family)
      ? [{id: `${beat.id}-o1`, startFrame: phases.action.startFrame, endFrame: phases.settle.endFrame, kind: definition.family === 'editorial' ? 'spotlight' as const : 'emphasis-box' as const, anchorId: primary, intensity: 0.55}]
      : [];
    const path = definition.family === 'flow'
      ? [{id: `${beat.id}-p1`, startFrame: phases.action.startFrame, endFrame: phases.action.endFrame, fromAnchor: primary, toAnchor: secondary, progressFrom: 0, progressTo: 1, lineWidth: Math.max(2, Math.min(8, Number((direction.recipe.parameters as Record<string, unknown>).lineWidth ?? 4)))}]
      : [];
    const sound = direction.soundPattern.events.map((event, eventIndex) => {
      const range = phases[event.phase];
      return {id: `${beat.id}-s${eventIndex + 1}`, startFrame: range.startFrame, endFrame: Math.min(range.endFrame, range.startFrame + Math.max(1, Math.round(fps * 0.15))), kind: event.kind, gainDb: event.gainDb};
    });
    const transitionRangeStart = Math.max(startFrame, endFrame - Math.max(1, Math.round(fps * Math.max(0.05, direction.continuityOut.parameters.durationSeconds))));
    const transition = [{id: `${beat.id}-t1`, startFrame: transitionRangeStart, endFrame, recipeId: direction.continuityOut.recipeId, ...(direction.continuityOut.anchorBindings.from ? {fromAnchor: direction.continuityOut.anchorBindings.from} : {}), ...(direction.continuityOut.anchorBindings.to ? {toAnchor: direction.continuityOut.anchorBindings.to} : {})}];
    const stateFrames = [startFrame, phases.action.startFrame, phases.settle.startFrame, phases.hold.startFrame, endFrame - 1].filter((value, position, values) => values.indexOf(value) === position);
    return {beatId: beat.id, recipeId: direction.recipe.recipeId, startFrame, endFrame, phases, tracks: {anchor, camera, overlay, path, sound, transition}, qaFrames, stateFrames};
  });
  return motionProgramV2Schema.parse({schemaVersion: 2, projectId: planning.brief.projectId, fps, durationInFrames: cursor, inputs: {planningHash, directorHash, measuredTimelineHash, registryVersion: director.registryVersion}, beats});
};
