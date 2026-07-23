import {describe, expect, it} from 'vitest';
import {
  ROADMAP_REFERENCE_DURATION,
  ROADMAP_STAGES,
} from '../sceneData';
import {resolveSceneCue} from '../cues';
import {
  ROADMAP_LAYOUT,
  getRoadmapStageGeometry,
  getRoadmapPresentationState,
} from './Roadmap';
import {brandOperationsTheme} from '../theme';

describe('implementation roadmap', () => {
  it('preserves the approved four stages and measurable outcomes', () => {
    expect(ROADMAP_STAGES.map((stage) => stage.label)).toEqual([
      '统一利润口径',
      '单一经营单元试托管',
      '接管新增可变预算',
      '多模型 / 多 Agent / 动态授权',
    ]);
    expect(ROADMAP_STAGES.every((stage) => stage.outcome.length > 0)).toBe(true);
  });

  it('reveals stages sequentially using duration-relative cues', () => {
    for (const [index, stage] of ROADMAP_STAGES.entries()) {
      const revealFrame = resolveSceneCue(
        stage.revealAtRatio,
        ROADMAP_REFERENCE_DURATION,
      );
      expect(
        getRoadmapPresentationState(revealFrame, ROADMAP_REFERENCE_DURATION)
          .visibleStageIds,
      ).toEqual(ROADMAP_STAGES.slice(0, index + 1).map((item) => item.id));
    }
  });

  it('fits inside the production safe area above centralized subtitles', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;
    expect(ROADMAP_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
    expect(
      ROADMAP_LAYOUT.sceneTopPadding +
        ROADMAP_LAYOUT.headingHeight +
        ROADMAP_LAYOUT.headingMarginBottom +
        ROADMAP_LAYOUT.height,
    ).toBeLessThanOrEqual(safeHeight - ROADMAP_LAYOUT.subtitleClearance);
  });

  it('uses a common baseline with each successive stage visibly higher', () => {
    const geometries = ROADMAP_STAGES.map((_, index) =>
      getRoadmapStageGeometry(index),
    );
    expect(new Set(geometries.map((geometry) => geometry.bottom)).size).toBe(1);
    expect(
      geometries.slice(1).every(
        (geometry, index) => geometry.height > geometries[index]!.height,
      ),
    ).toBe(true);
    expect(
      geometries.slice(1).every(
        (geometry, index) => geometry.top < geometries[index]!.top,
      ),
    ).toBe(true);
    expect(geometries.at(-1)!.top).toBeLessThan(geometries[0]!.top);
  });
});
