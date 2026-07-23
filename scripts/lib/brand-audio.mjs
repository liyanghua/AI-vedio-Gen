export const BRAND_NARRATION_TEMPO = Object.freeze({
  S01: 1.1,
  S07: 1.1,
  S09: 1.1,
  S11: 1.1,
});

export const getNarrationTempo = (sceneId) =>
  BRAND_NARRATION_TEMPO[sceneId] ?? 1;

export const normalizedDuration = (sourceDurationSeconds, tempo) =>
  Number((sourceDurationSeconds / tempo).toFixed(3));
