import {alignNarrationCues, assessNarrationTiming} from './research-video-quality.mjs';

export const buildCuePlan = ({scene, beat}) => {
  if (beat?.narrationCues?.length) return beat.narrationCues.map((cue) => ({...cue}));
  return [{
    id: `${scene.id}-c1`,
    spokenText: scene.narration,
    captionText: scene.subtitleSegments?.map((segment) => segment.text).join('，') || scene.narration,
  }];
};

export const finalizeCuePlan = ({beatId, plannedSeconds, cues, sourceDurations, finalDurations, tempo}) => {
  const sourceSeconds = sourceDurations.reduce((sum, value) => sum + value, 0);
  const finalSeconds = Number(finalDurations.reduce((sum, value) => sum + value, 0).toFixed(3));
  const timing = assessNarrationTiming({plannedSeconds, sourceSeconds: finalSeconds});
  const cueSegments = alignNarrationCues({cues, durations: finalDurations});
  return {
    beatId,
    sourceSeconds: Number(sourceSeconds.toFixed(3)),
    finalSeconds,
    tempo,
    cueSegments,
    overflowRatio: Number(((finalSeconds - plannedSeconds) / plannedSeconds).toFixed(3)),
    blocked: timing.blocked,
    ...(timing.code ? {code: timing.code, suggestedMaximumCharacters: timing.suggestedMaximumCharacters ?? Math.floor((plannedSeconds - 0.5) * 4)} : {}),
  };
};

export const summarizeNarrationFailures = (failures) => {
  if (!failures.length) return null;
  const lines = failures.map((failure) => failure.code === 'NARRATION_UNDERFLOW'
    ? `${failure.beatId} narration is ${Math.round(Math.abs(failure.overflowRatio) * 100)}% under plan; add sourced explanation or shorten the beat.`
    : `${failure.beatId} narration is ${Math.round(failure.overflowRatio * 100)}% over plan; reduce to about ${failure.suggestedMaximumCharacters} characters.`);
  return Object.assign(new Error(lines.join('\n')), {
    code: 'NARRATION_TIMING_INVALID',
    failures,
  });
};
