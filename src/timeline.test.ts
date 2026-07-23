import {describe, expect, it} from 'vitest';
import {getScene, getTimelineProgress} from './timeline';

describe('getTimelineProgress', () => {
  it('clamps progress to the composition bounds', () => {
    expect(getTimelineProgress(-10, 180)).toBe(0);
    expect(getTimelineProgress(90, 180)).toBe(0.5);
    expect(getTimelineProgress(200, 180)).toBe(1);
  });
});

describe('getScene', () => {
  it('maps frames to the intro, feature, and outro scenes', () => {
    expect(getScene(0)).toBe('intro');
    expect(getScene(54)).toBe('intro');
    expect(getScene(55)).toBe('feature');
    expect(getScene(139)).toBe('feature');
    expect(getScene(140)).toBe('outro');
  });
});
