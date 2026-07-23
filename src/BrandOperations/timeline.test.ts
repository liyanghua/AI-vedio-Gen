import {describe, expect, it} from 'vitest';
import {
  BRAND_OPERATIONS_FPS,
  buildBrandOperationsTimeline,
  constrainSubtitleCueToScene,
  secondsToFrames,
} from './timeline';

describe('secondsToFrames', () => {
  it('converts source timecodes at 30fps', () => {
    expect(secondsToFrames(0)).toBe(0);
    expect(secondsToFrames(9)).toBe(270);
    expect(secondsToFrames(250, BRAND_OPERATIONS_FPS)).toBe(7500);
  });
});

describe('buildBrandOperationsTimeline', () => {
  it('builds 11 continuous scenes totaling 7500 frames by default', () => {
    const timeline = buildBrandOperationsTimeline();

    expect(timeline.scenes).toHaveLength(11);
    expect(timeline.durationInFrames).toBe(7500);
    expect(timeline.scenes[0]?.startFrame).toBe(0);
    expect(timeline.scenes.at(-1)?.endFrame).toBe(7500);

    for (let index = 1; index < timeline.scenes.length; index++) {
      expect(timeline.scenes[index]?.startFrame).toBe(
        timeline.scenes[index - 1]?.endFrame,
      );
    }
  });

  it('keeps the source duration when measured narration fits', () => {
    const timeline = buildBrandOperationsTimeline({
      narrationDurationsSeconds: {S01: 8},
    });

    expect(timeline.scenes[0]?.durationInFrames).toBe(270);
    expect(timeline.durationInFrames).toBe(7500);
  });

  it('extends a near-boundary narration to preserve the 12-frame tail', () => {
    const timeline = buildBrandOperationsTimeline({
      narrationDurationsSeconds: {S01: 8.8},
    });

    expect(timeline.scenes[0]?.durationInFrames).toBe(276);
  });

  it('extends an overlong narration with a 12-frame tail and shifts later scenes', () => {
    const timeline = buildBrandOperationsTimeline({
      narrationDurationsSeconds: {S01: 9.1},
    });

    expect(timeline.scenes[0]).toMatchObject({
      startFrame: 0,
      endFrame: 285,
      durationInFrames: 285,
    });
    expect(timeline.scenes[1]?.startFrame).toBe(285);
    expect(timeline.durationInFrames).toBe(7515);
  });
});

describe('constrainSubtitleCueToScene', () => {
  it('clips a cue to its scene without producing an empty interval', () => {
    const scene = buildBrandOperationsTimeline().scenes[1]!;

    expect(
      constrainSubtitleCueToScene(scene, {
        text: '局部最优不等于品牌整体最优',
        startFrame: 250,
        endFrame: 950,
      }),
    ).toEqual({
      text: '局部最优不等于品牌整体最优',
      startFrame: 270,
      endFrame: 900,
    });
  });
});
