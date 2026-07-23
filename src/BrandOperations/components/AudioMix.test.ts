import {describe, expect, it} from 'vitest';
import {brandOperationsTimeline} from '../timeline';
import {AMBIENT_BED_CONFIG, getAmbientBedVolume} from './AudioMix';

describe('getAmbientBedVolume', () => {
  it('uses one full-composition ambient bed without looping', () => {
    expect(AMBIENT_BED_CONFIG.loop).toBe(false);
  });

  it('ducks the ambient bed by 5dB during S09 and fades out at the end', () => {
    const s09 = brandOperationsTimeline.scenes.find(
      (scene) => scene.content.id === 'S09',
    )!;
    const base = 1;
    const ducked = base * 10 ** (-5 / 20);

    expect(getAmbientBedVolume(s09.startFrame - 30, base)).toBeCloseTo(base, 6);
    expect(getAmbientBedVolume(s09.startFrame + 30, base)).toBeCloseTo(ducked, 6);
    expect(
      getAmbientBedVolume(brandOperationsTimeline.durationInFrames - 1, base),
    ).toBeLessThan(base * 0.02);
  });
});
