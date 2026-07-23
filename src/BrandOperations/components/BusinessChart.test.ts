import {describe, expect, it} from 'vitest';
import {
  BUSINESS_CHART_LAYOUT,
  BUSINESS_SERIES_STYLES,
  getObjectivePhase,
} from './BusinessChart';
import {
  OBJECTIVE_METRICS,
  OBJECTIVE_REFERENCE_DURATION,
  objectiveSceneData,
} from '../sceneData';
import {resolveSceneCue} from '../cues';
import {brandOperationsTheme} from '../theme';

describe('unified objective chart', () => {
  it('shows GMV rising while operating constraints deteriorate', () => {
    const [gmv, ...constraints] = OBJECTIVE_METRICS;
    expect(gmv?.values.at(-1)).toBeGreaterThan(gmv?.values[0] ?? Infinity);
    expect(
      constraints.every(
        (metric) =>
          (metric.values.at(-1) ?? Infinity) < (metric.values[0] ?? -Infinity),
      ),
    ).toBe(true);
    expect(constraints.every((metric) => metric.tone === 'risk')).toBe(true);
  });

  it('keeps the native formula and plain-language counterfactual in typed data', () => {
    expect(objectiveSceneData.formula).toBe(
      '真实增量利润 = 实际结果 − 反事实结果 − 新增成本',
    );
    expect(objectiveSceneData.counterfactualExplanation).toContain(
      '如果不执行，本来会发生什么',
    );
  });

  it('holds the formula for at least 45 reference frames', () => {
    const formulaFrame = resolveSceneCue(
      objectiveSceneData.cues.formula,
      OBJECTIVE_REFERENCE_DURATION,
    );
    const counterfactualFrame = resolveSceneCue(
      objectiveSceneData.cues.counterfactual,
      OBJECTIVE_REFERENCE_DURATION,
    );
    expect(counterfactualFrame - formulaFrame).toBeGreaterThanOrEqual(45);
    expect(getObjectivePhase(0)).toBe('divergence');
    expect(getObjectivePhase(formulaFrame)).toBe('formula');
    expect(getObjectivePhase(counterfactualFrame)).toBe('counterfactual');
  });

  it('fits the chart inside the safe area and uses risk orange only for pressure', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    expect(BUSINESS_CHART_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
    expect(
      OBJECTIVE_METRICS.filter((metric) => metric.tone === 'risk').map(
        (metric) => metric.id,
      ),
    ).toEqual(['profit', 'customer-quality', 'cash-safety']);
  });

  it('uses one shared plot area with aligned series', () => {
    expect(BUSINESS_CHART_LAYOUT.plotWidth).toBeGreaterThan(1000);
    expect(BUSINESS_CHART_LAYOUT.plotHeight).toBeGreaterThan(400);
    expect(new Set(OBJECTIVE_METRICS.map((metric) => metric.values.length))).toEqual(
      new Set([6]),
    );
  });

  it('gives each pressure series a unique visual identifier', () => {
    const riskStyles = OBJECTIVE_METRICS.filter((metric) => metric.tone === 'risk').map(
      (metric) => BUSINESS_SERIES_STYLES[metric.id],
    );
    expect(new Set(riskStyles.map((style) => `${style.dash}:${style.marker}`)).size).toBe(3);
  });

  it('routes endpoint labels far enough apart to avoid overlap', () => {
    const endpointYs = OBJECTIVE_METRICS.map((metric) =>
      45 + BUSINESS_CHART_LAYOUT.plotHeight * (1 - (metric.values.at(-1) ?? 0) / 100) +
      BUSINESS_SERIES_STYLES[metric.id].labelOffsetY,
    ).sort((a, b) => a - b);
    expect(endpointYs.slice(1).every((value, index) => value - endpointYs[index] >= 24)).toBe(true);
  });
});
