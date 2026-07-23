import {describe, expect, it} from 'vitest';
import {
  BRAND_NARRATION_TEMPO,
  getNarrationTempo,
  normalizedDuration,
} from './brand-audio.mjs';

describe('brand narration tempo policy', () => {
  it('only accelerates the four measured overruns', () => {
    expect(BRAND_NARRATION_TEMPO).toEqual({
      S01: 1.1,
      S07: 1.1,
      S09: 1.1,
      S11: 1.1,
    });
    expect(getNarrationTempo('S01')).toBe(1.1);
    expect(getNarrationTempo('S02')).toBe(1);
  });

  it('predicts normalized duration from the atempo factor', () => {
    expect(normalizedDuration(12.432, 1.1)).toBeCloseTo(11.302, 3);
    expect(normalizedDuration(18.192, 1)).toBe(18.192);
  });
});
