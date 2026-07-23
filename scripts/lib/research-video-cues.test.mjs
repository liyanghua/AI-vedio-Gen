import {describe, expect, it} from 'vitest';
import {buildCuePlan, finalizeCuePlan, summarizeNarrationFailures} from './research-video-cues.mjs';

describe('research video narration cues', () => {
  it('uses V2 narration cues and falls back to one cue for V1 scenes', () => {
    expect(buildCuePlan({scene: {id: 'b1', narration: '合并旁白', subtitleSegments: [{text: '字幕'}]}, beat: {
      narrationCues: [{id: 'c1', spokenText: '第一句', captionText: '第一句'}, {id: 'c2', spokenText: '第二句', captionText: '第二句'}],
    }})).toEqual([
      {id: 'c1', spokenText: '第一句', captionText: '第一句'},
      {id: 'c2', spokenText: '第二句', captionText: '第二句'},
    ]);
    expect(buildCuePlan({scene: {id: 's1', narration: '旧版旁白', subtitleSegments: [{text: '旧版字幕'}]}})).toEqual([
      {id: 's1-c1', spokenText: '旧版旁白', captionText: '旧版字幕'},
    ]);
  });

  it('finalizes cue timing and blocks a beat that exceeds the fifteen percent limit', () => {
    const result = finalizeCuePlan({
      beatId: 'b1', plannedSeconds: 6,
      cues: [{id: 'c1', spokenText: '第一句', captionText: '第一句'}, {id: 'c2', spokenText: '第二句', captionText: '第二句'}],
      sourceDurations: [3, 5], finalDurations: [2.857, 4.762], tempo: 1.05,
    });
    expect(result.blocked).toBe(true);
    expect(result.cueSegments.at(-1)).toMatchObject({cueId: 'c2', endSeconds: 7.619});
    expect(result.code).toBe('NARRATION_OVERFLOW');
  });

  it('blocks a cue plan that is more than fifteen percent shorter than its beat', () => {
    const result = finalizeCuePlan({
      beatId: 'b1', plannedSeconds: 6,
      cues: [{id: 'c1', spokenText: '短旁白', captionText: '短旁白'}],
      sourceDurations: [4], finalDurations: [4], tempo: 1,
    });
    expect(result).toMatchObject({blocked: true, code: 'NARRATION_UNDERFLOW'});
  });

  it('summarizes every timing failure after a narration batch', () => {
    const error = summarizeNarrationFailures([
      {beatId: 'b1', code: 'NARRATION_UNDERFLOW', overflowRatio: -0.2},
      {beatId: 'b2', code: 'NARRATION_OVERFLOW', overflowRatio: 0.18, suggestedMaximumCharacters: 20},
    ]);
    expect(error).toMatchObject({code: 'NARRATION_TIMING_INVALID'});
    expect(error.message).toMatch(/b1.*under plan/);
    expect(error.message).toMatch(/b2.*over plan.*20/);
  });
});
