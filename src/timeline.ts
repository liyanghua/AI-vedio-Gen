export type Scene = 'intro' | 'feature' | 'outro';

export const getTimelineProgress = (frame: number, durationInFrames: number) => {
  if (durationInFrames <= 0) {
    return 0;
  }

  return Math.min(1, Math.max(0, frame / durationInFrames));
};

export const getScene = (frame: number): Scene => {
  if (frame < 55) {
    return 'intro';
  }

  if (frame < 140) {
    return 'feature';
  }

  return 'outro';
};
