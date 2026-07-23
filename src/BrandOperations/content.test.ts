import {describe, expect, it} from 'vitest';
import {
  BRAND_OPERATIONS_CTA,
  brandOperationsSceneCopy,
  brandOperationsScenes,
  caseMetrics,
  formatCac,
  formatWan,
} from './content';

describe('brandOperationsScenes', () => {
  it('contains exactly S01 through S11', () => {
    expect(brandOperationsScenes.map((scene) => scene.id)).toEqual(
      Array.from({length: 11}, (_, index) =>
        `S${String(index + 1).padStart(2, '0')}`,
      ),
    );
  });

  it('preserves continuous source timecodes from 0 to 250 seconds', () => {
    expect(brandOperationsScenes[0]?.startSeconds).toBe(0);
    expect(brandOperationsScenes.at(-1)?.endSeconds).toBe(250);

    for (let index = 1; index < brandOperationsScenes.length; index++) {
      expect(brandOperationsScenes[index]?.startSeconds).toBe(
        brandOperationsScenes[index - 1]?.endSeconds,
      );
    }
  });

  it('has nonempty narration for every scene', () => {
    expect(
      brandOperationsScenes.every((scene) => scene.narration.trim().length > 0),
    ).toBe(true);
  });

  it('uses one CTA, only in the conclusion scene', () => {
    const ctaScenes = brandOperationsScenes.filter((scene) => scene.cta);

    expect(ctaScenes).toHaveLength(1);
    expect(ctaScenes[0]).toMatchObject({id: 'S11', cta: BRAND_OPERATIONS_CTA});
  });

  it('derives S09 through S11 screen copy and CTA from centralized source objects', () => {
    const sceneById = Object.fromEntries(
      brandOperationsScenes.map((scene) => [scene.id, scene]),
    );
    expect(sceneById.S09?.screenText).toBe(
      brandOperationsSceneCopy.S09.screenText,
    );
    expect(sceneById.S10?.screenText).toBe(
      brandOperationsSceneCopy.S10.screenText,
    );
    expect(sceneById.S11?.screenText).toBe(
      brandOperationsSceneCopy.S11.screenText,
    );
    expect(sceneById.S11?.cta).toBe(brandOperationsSceneCopy.S11.cta);
  });
});

describe('caseMetrics', () => {
  it('stores case inputs as numbers and derives the approved calculations', () => {
    expect(caseMetrics.actualPreAdContributionWan).toBe(72);
    expect(caseMetrics.counterfactualProfitWan).toBe(38);
    expect(caseMetrics.incrementalPreAdProfitWan).toBe(34);
    expect(caseMetrics.incrementalCostWan).toBe(22);
    expect(caseMetrics.incrementalContributionWan).toBe(12);
    expect(caseMetrics.conservativeLowerBoundWan).toBe(8.5);
    expect(caseMetrics.nextBudgetYuan).toBe(50_000);
    expect(caseMetrics.newCustomers).toBe(320);
    expect(caseMetrics.marginalCacYuan).toBe(156.25);
    expect(caseMetrics.safeCacLimitYuan).toBe(138.46);
    expect(caseMetrics.marginalCacYuan).toBeGreaterThan(
      caseMetrics.safeCacLimitYuan,
    );
  });

  it('formats numeric case values at the presentation boundary', () => {
    expect(formatWan(8.5)).toBe('8.5 万元');
    expect(formatWan(12)).toBe('12 万元');
    expect(formatCac(156.25)).toBe('156.25 元');
  });
});
