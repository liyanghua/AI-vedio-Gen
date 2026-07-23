import type {PlanningBundleV2} from '../../../shared/contracts';
import {validateDirectorSpecV2, type DirectorSpecV2} from '../director-v2';
import type {MotionProgramV2} from './contracts';
import {getRecipe} from './registry';

export interface RecipeQualityIssue {
  code: string;
  severity: 'blocker' | 'warning';
  beatId?: string;
  message: string;
}

export interface RecipeBeatQuality {
  beatId: string;
  recipeId: string;
  visualStateCount: number;
  maximumStaticGapSeconds: number;
  transitionCovered: boolean;
  qaFramesValid: boolean;
}

const maximumGap = (startFrame: number, endFrame: number, intervals: Array<[number, number]>) => {
  const sorted = intervals
    .map(([start, end]) => [Math.max(startFrame, start), Math.min(endFrame, end)] as [number, number])
    .filter(([start, end]) => end > start)
    .sort((left, right) => left[0] - right[0]);
  let cursor = startFrame;
  let gap = 0;
  for (const [start, end] of sorted) {
    gap = Math.max(gap, start - cursor);
    cursor = Math.max(cursor, end);
  }
  return Math.max(gap, endFrame - cursor);
};

export const evaluatePixelChange = ({changedPixels, totalPixels, transition}: {changedPixels: number; totalPixels: number; transition: boolean}): RecipeQualityIssue | null => {
  const ratio = totalPixels > 0 ? changedPixels / totalPixels : 0;
  if (ratio < 0.01) return {code: 'INSUFFICIENT_VISUAL_CHANGE', severity: 'blocker', message: `Motion ROI changed ${(ratio * 100).toFixed(2)}%.`};
  if (!transition && ratio > 0.7) return {code: 'EXCESSIVE_GLOBAL_MOTION', severity: 'warning', message: `Full-frame change reached ${(ratio * 100).toFixed(1)}%.`};
  return null;
};

export const analyzeRecipeQuality = ({planning, director, program}: {planning: PlanningBundleV2; director: DirectorSpecV2; program: MotionProgramV2}) => {
  const blockers: RecipeQualityIssue[] = [];
  const warnings: RecipeQualityIssue[] = [];
  const push = (issue: RecipeQualityIssue) => (issue.severity === 'blocker' ? blockers : warnings).push(issue);
  for (const issue of validateDirectorSpecV2(planning, director, program.inputs.planningHash)) {
    push({code: issue.code, severity: 'blocker', beatId: issue.beatId, message: issue.message});
  }
  if (program.inputs.planningHash !== director.planningHash) push({code: 'MOTION_INPUT_STALE', severity: 'blocker', message: 'MotionProgram planning Hash is stale.'});
  const beats: RecipeBeatQuality[] = planning.beats.map((beat, index) => {
    const compiled = program.beats[index];
    const direction = director.beats[index];
    if (!compiled || !direction || compiled.beatId !== beat.id) {
      push({code: 'MOTION_BEAT_MISMATCH', severity: 'blocker', beatId: beat.id, message: 'MotionProgram Beat is missing or out of order.'});
      return {beatId: beat.id, recipeId: direction?.recipe.recipeId ?? 'missing', visualStateCount: 0, maximumStaticGapSeconds: Number.POSITIVE_INFINITY, transitionCovered: false, qaFramesValid: false};
    }
    if (compiled.recipeId !== direction.recipe.recipeId) push({code: 'MOTION_RECIPE_MISMATCH', severity: 'blocker', beatId: beat.id, message: 'Compiled recipe does not match DirectorSpec.'});
    const visualStateCount = new Set(compiled.stateFrames).size;
    if (visualStateCount < 4) push({code: 'INSUFFICIENT_VISUAL_STATES', severity: 'blocker', beatId: beat.id, message: `Beat has ${visualStateCount} visual states; four are required.`});
    const intervals: Array<[number, number]> = [
      ...compiled.tracks.anchor.map((track) => [track.startFrame, track.endFrame] as [number, number]),
      ...compiled.tracks.camera.map((track) => [track.startFrame, track.endFrame] as [number, number]),
      ...compiled.tracks.overlay.map((track) => [track.startFrame, track.endFrame] as [number, number]),
      ...compiled.tracks.path.map((track) => [track.startFrame, track.endFrame] as [number, number]),
    ];
    const maximumStaticGapFrames = maximumGap(compiled.startFrame, compiled.endFrame, intervals);
    const maximumStaticGapSeconds = maximumStaticGapFrames / program.fps;
    if (maximumStaticGapSeconds > 1.5 && direction.intentionalHolds.length === 0) push({code: 'UNPLANNED_STATIC_GAP', severity: 'blocker', beatId: beat.id, message: `Static gap is ${maximumStaticGapSeconds.toFixed(2)} seconds.`});
    const transitionCovered = compiled.tracks.transition.length > 0;
    if (!transitionCovered) push({code: 'TRANSITION_COVERAGE', severity: 'blocker', beatId: beat.id, message: 'Beat boundary has no transition track.'});
    const qaFramesValid = compiled.qaFrames.every((frame) => frame >= compiled.startFrame && frame < compiled.endFrame) && compiled.qaFrames[0] < compiled.qaFrames[1];
    if (!qaFramesValid) push({code: 'QA_FRAME_OUT_OF_BOUNDS', severity: 'blocker', beatId: beat.id, message: 'QA frames must be ordered inside the Beat.'});
    const cueIds = new Set(beat.narrationCues.map((cue) => cue.id));
    if (direction.soundPattern.events.some((event) => event.narrationCueId && !cueIds.has(event.narrationCueId))) push({code: 'CUE_BINDING_INCOMPLETE', severity: 'blocker', beatId: beat.id, message: 'Sound event references an unknown narration cue.'});
    const definition = getRecipe(direction.recipe.recipeId);
    if ((direction.recipe.parameters as Record<string, unknown>).focusScale && Number((direction.recipe.parameters as Record<string, unknown>).focusScale) > 1.1) push({code: 'CAMERA_BOUNDS_EXCEEDED', severity: 'blocker', beatId: beat.id, message: 'Recipe focus scale exceeds bounds.'});
    if (!definition) push({code: 'UNKNOWN_RECIPE', severity: 'blocker', beatId: beat.id, message: 'Recipe is unavailable.'});
    return {beatId: beat.id, recipeId: compiled.recipeId, visualStateCount, maximumStaticGapSeconds, transitionCovered, qaFramesValid};
  });
  return {schemaVersion: 1 as const, status: blockers.length > 0 ? 'blocked' as const : warnings.length > 0 ? 'warning' as const : 'passed' as const, blockers, warnings, beats};
};
