import {describe, expect, it} from 'vitest';
import {
  SYSTEM_LAYERS_LAYOUT,
  getSystemFlowArrowLaneBounds,
  getSystemFlowLabelBounds,
  getSystemLayerState,
} from './SystemLayers';
import {
  SYSTEM_FLOWS,
  SYSTEM_LAYERS,
  SYSTEM_REFERENCE_DURATION,
  systemSceneData,
} from '../sceneData';
import {brandOperationsSceneCopy} from '../content';
import {resolveSceneCue} from '../cues';
import {brandOperationsTheme} from '../theme';

describe('system layers', () => {
  it('preserves the approved bottom-up system order', () => {
    expect(SYSTEM_LAYERS.map((layer) => layer.label)).toEqual([
      '经营事实层',
      '统一指标与资产层',
      '模型与反事实层',
      '工作台与风控层',
    ]);
  });

  it('distinguishes upward data flow from downward decisions', () => {
    expect(SYSTEM_FLOWS).toEqual([
      expect.objectContaining({id: 'data', direction: 'up', tone: 'accent'}),
      expect.objectContaining({
        id: 'decision',
        direction: 'down',
        tone: 'primary',
      }),
    ]);
    expect(SYSTEM_FLOWS[0].dash).not.toBe(SYSTEM_FLOWS[1].dash);
  });

  it('reveals layers from the fact base upward using duration-relative cues', () => {
    for (const [index, layer] of SYSTEM_LAYERS.entries()) {
      const revealFrame = resolveSceneCue(
        layer.revealAtRatio,
        SYSTEM_REFERENCE_DURATION,
      );
      expect(
        getSystemLayerState(revealFrame, SYSTEM_REFERENCE_DURATION)
          .visibleLayerIds,
      ).toEqual(SYSTEM_LAYERS.slice(0, index + 1).map((item) => item.id));
    }

    const doubledDuration = SYSTEM_REFERENCE_DURATION * 2;
    const topLayer = SYSTEM_LAYERS.at(-1)!;
    const revealFrame = resolveSceneCue(topLayer.revealAtRatio, doubledDuration);
    expect(getSystemLayerState(revealFrame - 1, doubledDuration).topReady).toBe(
      false,
    );
    expect(getSystemLayerState(revealFrame, doubledDuration).topReady).toBe(true);
  });

  it('fits inside the production safe area above centralized subtitles', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;
    expect(SYSTEM_LAYERS_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
    expect(
      SYSTEM_LAYERS_LAYOUT.sceneTopPadding +
        SYSTEM_LAYERS_LAYOUT.headingHeight +
        SYSTEM_LAYERS_LAYOUT.headingMarginBottom +
        SYSTEM_LAYERS_LAYOUT.height,
    ).toBeLessThanOrEqual(safeHeight - SYSTEM_LAYERS_LAYOUT.subtitleClearance);
  });

  it('keeps rotated flow labels fully outside the central layer stack', () => {
    const data = getSystemFlowLabelBounds('data');
    const decision = getSystemFlowLabelBounds('decision');
    const stackLeft =
      (SYSTEM_LAYERS_LAYOUT.width - SYSTEM_LAYERS_LAYOUT.stackWidth) / 2;
    const stackRight = stackLeft + SYSTEM_LAYERS_LAYOUT.stackWidth;

    expect(data.left).toBeGreaterThanOrEqual(0);
    expect(data.right).toBeLessThanOrEqual(stackLeft);
    expect(decision.left).toBeGreaterThanOrEqual(stackRight);
    expect(decision.right).toBeLessThanOrEqual(SYSTEM_LAYERS_LAYOUT.width);
  });

  it('offsets every rotated flow label away from its arrow shaft', () => {
    for (const flowId of ['data', 'decision'] as const) {
      const label = getSystemFlowLabelBounds(flowId);
      const arrow = getSystemFlowArrowLaneBounds(flowId);
      const separated = label.right < arrow.left || label.left > arrow.right;
      expect(separated).toBe(true);
    }
  });

  it('derives every S08 visible payload from the centralized content copy', () => {
    expect(systemSceneData.sourceCopy).toBe(brandOperationsSceneCopy.S08);
    expect(systemSceneData.headingEyebrow).toBe(
      brandOperationsSceneCopy.S08.screenText,
    );
    expect(systemSceneData.subtitles).toBe(
      brandOperationsSceneCopy.S08.subtitles,
    );
  });
});
