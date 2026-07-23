declare const sceneCueRatioBrand: unique symbol;

export type SceneCueRatio = number & {
  readonly [sceneCueRatioBrand]: 'SceneCueRatio';
};

export const defineSceneCue = (
  referenceFrame: number,
  referenceDurationInFrames: number,
): SceneCueRatio => {
  if (
    referenceDurationInFrames <= 0 ||
    referenceFrame < 0 ||
    referenceFrame > referenceDurationInFrames
  ) {
    throw new Error('Scene cues must fall within a positive reference duration.');
  }

  return (referenceFrame / referenceDurationInFrames) as SceneCueRatio;
};

export const resolveSceneCue = (
  ratio: SceneCueRatio,
  durationInFrames: number,
) => Math.round(ratio * durationInFrames);

export const scaleFrameToReference = (
  frame: number,
  durationInFrames: number,
  referenceDurationInFrames: number,
) => (frame * referenceDurationInFrames) / Math.max(1, durationInFrames);
