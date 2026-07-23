import {describe, expect, it} from 'vitest';
import {
  HOOK_METRIC_SIGNALS,
  shouldHoldCoreQuestion,
} from './MetricSignal';

describe('HOOK_METRIC_SIGNALS', () => {
  it('encodes four ordered beats with orange reserved for pressure signals', () => {
    expect(HOOK_METRIC_SIGNALS.map((signal) => signal.id)).toEqual([
      'budget',
      'gmv',
      'profit-cash',
      'inventory',
    ]);
    expect(HOOK_METRIC_SIGNALS.map((signal) => signal.revealAtRatio)).toEqual([
      0,
      36 / 270,
      78 / 270,
      126 / 270,
    ]);
    expect(
      HOOK_METRIC_SIGNALS.filter((signal) => signal.tone === 'risk').map(
        (signal) => signal.id,
      ),
    ).toEqual(['profit-cash', 'inventory']);
  });

  it('moves the core-question beat when narration extends the scene', () => {
    expect(shouldHoldCoreQuestion(209, 270)).toBe(false);
    expect(shouldHoldCoreQuestion(210, 270)).toBe(true);
    expect(shouldHoldCoreQuestion(419, 540)).toBe(false);
    expect(shouldHoldCoreQuestion(420, 540)).toBe(true);
  });
});
