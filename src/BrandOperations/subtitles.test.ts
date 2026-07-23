import {describe, expect, it} from 'vitest';
import {brandOperationsScenes} from './content';
import {
  buildBrandOperationsSubtitles,
  countSubtitleCharacters,
  getSubtitleSegments,
  subtitleTimingOverrides,
} from './subtitles';
import {brandOperationsTimeline} from './timeline';

describe('brand operations subtitles', () => {
  it('splits every narration into meaningful 8-24 character cues', () => {
    for (const scene of brandOperationsScenes) {
      const segments = getSubtitleSegments(scene);
      expect(segments.length).toBeGreaterThan(0);

      for (const segment of segments) {
        expect(segment.trim()).not.toBe('');
        expect(segment.split('\n')).toHaveLength(
          segment.includes('\n') ? 2 : 1,
        );
        const minimumCharacters =
          scene.id === 'S11' && segment === '品牌经营共同体' ? 7 : 8;
        expect(countSubtitleCharacters(segment)).toBeGreaterThanOrEqual(
          minimumCharacters,
        );
        expect(countSubtitleCharacters(segment)).toBeLessThanOrEqual(24);
      }
    }
  });

  it('keeps cues increasing, non-overlapping, and inside each scene', () => {
    const subtitles = buildBrandOperationsSubtitles(brandOperationsTimeline);

    for (const scene of brandOperationsTimeline.scenes) {
      const cues = subtitles[scene.content.id];
      expect(cues.length).toBeGreaterThan(0);
      expect(cues[0]?.startFrame).toBe(scene.startFrame);

      for (const [index, cue] of cues.entries()) {
        expect(cue.text.trim()).not.toBe('');
        expect(cue.startFrame).toBeGreaterThanOrEqual(scene.startFrame);
        expect(cue.endFrame).toBeLessThanOrEqual(scene.endFrame - 12);
        expect(cue.endFrame).toBeGreaterThan(cue.startFrame);
        if (index > 0) {
          expect(cue.startFrame).toBeGreaterThanOrEqual(cues[index - 1]!.endFrame);
        }
      }
    }
  });

  it('hand-corrects the case formulas and keeps the audio subtitles spoken-only', () => {
    const s09 = getSubtitleSegments(brandOperationsScenes[8]!);
    const s11 = getSubtitleSegments(brandOperationsScenes[10]!);

    expect(s09).toContain('72 万元减去 38 万元，\n得到 34 万元增量广告前利润');
    expect(s09).toContain('再扣除 22 万元新增成本，\n增量贡献利润为 12 万元');
    expect(s11.at(-1)).toBe('品牌经营共同体');
    expect(s11).not.toContain('下载《品牌经营托管白皮书》');
  });

  it('pins formula, threshold, and CTA cues to reviewed audio timestamps', () => {
    const subtitles = buildBrandOperationsSubtitles(brandOperationsTimeline);
    const s09Scene = brandOperationsTimeline.scenes[8]!;
    const s11Scene = brandOperationsTimeline.scenes[10]!;

    expect(subtitleTimingOverrides.S09).toHaveLength(10);
    expect(subtitles.S09[2]).toMatchObject({
      startFrame: s09Scene.startFrame + 197,
      endFrame: s09Scene.startFrame + 395,
    });
    expect(subtitles.S09[3]).toMatchObject({
      startFrame: s09Scene.startFrame + 395,
      endFrame: s09Scene.startFrame + 570,
    });
    expect(subtitles.S09[7]).toMatchObject({
      startFrame: s09Scene.startFrame + 833,
      endFrame: s09Scene.startFrame + 932,
    });
    expect(subtitles.S11.at(-1)).toMatchObject({
      text: '品牌经营共同体',
      startFrame: s11Scene.startFrame + 601,
      endFrame: s11Scene.startFrame + 668,
    });
  });
});
