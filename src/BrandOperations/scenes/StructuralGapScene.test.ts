import {describe, expect, it} from 'vitest';
import {STRUCTURAL_COLUMNS, getStructuralGapPhase} from './StructuralGapScene';

describe('STRUCTURAL_COLUMNS', () => {
  it('keeps each traditional service attached to its local objective', () => {
    expect(
      STRUCTURAL_COLUMNS.map(({service, objective}) => ({service, objective})),
    ).toEqual([
      {service: '广告代投', objective: '消耗 / 订单 / 平台 ROI'},
      {service: '渠道代运营', objective: '渠道 GMV'},
      {service: '经营咨询', objective: '策略建议'},
    ]);
  });
});

describe('getStructuralGapPhase', () => {
  it('preserves the approved 179/180 and 509/510 boundaries', () => {
    expect(getStructuralGapPhase(179, 630)).toBe('local-objectives');
    expect(getStructuralGapPhase(180, 630)).toBe('responsibility-gap');
    expect(getStructuralGapPhase(509, 630)).toBe('responsibility-gap');
    expect(getStructuralGapPhase(510, 630)).toBe('thesis');
  });

  it('repositions both phase boundaries when the scene is extended', () => {
    expect(getStructuralGapPhase(359, 1260)).toBe('local-objectives');
    expect(getStructuralGapPhase(360, 1260)).toBe('responsibility-gap');
    expect(getStructuralGapPhase(1019, 1260)).toBe('responsibility-gap');
    expect(getStructuralGapPhase(1020, 1260)).toBe('thesis');
  });
});
