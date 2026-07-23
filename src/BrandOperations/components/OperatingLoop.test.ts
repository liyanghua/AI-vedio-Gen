import {describe, expect, it} from 'vitest';
import {
  OPERATING_LOOP_LAYOUT,
  OPERATING_LOOP_FEEDBACK_TONE,
  getOperatingLoopNodeTone,
  getOperatingLoopTraversal,
  getOperatingLoopState,
} from './OperatingLoop';
import {
  OPERATING_LOOP_NODES,
  OPERATING_LOOP_REFERENCE_DURATION,
  loopSceneData,
} from '../sceneData';
import {resolveSceneCue} from '../cues';
import {brandOperationsTheme} from '../theme';
import {SUBTITLE_LAYOUT} from './Subtitle';

describe('operating loop', () => {
  it('preserves the approved closed-loop order', () => {
    expect(OPERATING_LOOP_NODES.map((node) => node.label)).toEqual([
      '目标',
      '配置',
      '执行',
      '测量',
      '结算',
      '学习',
    ]);
    expect(loopSceneData.feedback.to).toBe('target');
  });

  it('completes all six nodes before visibly feeding learning back to target', () => {
    const feedbackFrame = resolveSceneCue(
      loopSceneData.cues.feedback,
      OPERATING_LOOP_REFERENCE_DURATION,
    );
    expect(getOperatingLoopState(0).activeNodeId).toBe('target');
    expect(
      getOperatingLoopState(feedbackFrame - 1).feedbackVisible,
    ).toBe(false);
    const feedback = getOperatingLoopState(feedbackFrame);
    expect(feedback.visitedNodeIds).toEqual([
      'target',
      'allocation',
      'execution',
      'measurement',
      'settlement',
      'learning',
    ]);
    expect(feedback.feedbackVisible).toBe(true);
    expect(feedback.activeNodeId).toBe('target');
  });

  it('scales loop beats with scene duration instead of global frames', () => {
    const extendedDuration = OPERATING_LOOP_REFERENCE_DURATION * 2;
    const feedbackFrame = resolveSceneCue(
      loopSceneData.cues.feedback,
      extendedDuration,
    );
    expect(
      getOperatingLoopState(feedbackFrame - 1, extendedDuration).feedbackVisible,
    ).toBe(false);
    expect(
      getOperatingLoopState(feedbackFrame, extendedDuration).feedbackVisible,
    ).toBe(true);
  });

  it('fits the loop and feedback panel inside the safe area', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;
    expect(
      OPERATING_LOOP_LAYOUT.loopWidth +
        OPERATING_LOOP_LAYOUT.feedbackWidth +
        OPERATING_LOOP_LAYOUT.gap,
    ).toBeLessThanOrEqual(safeWidth);
    expect(OPERATING_LOOP_LAYOUT.loopHeight).toBeLessThanOrEqual(safeHeight);
  });

  it('uses accent for ordinary active steps and reserves positive for feedback', () => {
    const executionState = getOperatingLoopState(220);
    expect(getOperatingLoopNodeTone('execution', executionState)).toBe('accent');
    expect(getOperatingLoopNodeTone('target', executionState)).toBe('accent');
    expect(getOperatingLoopNodeTone('learning', executionState)).toBe('neutral');
    expect(OPERATING_LOOP_FEEDBACK_TONE).toBe('positive');
  });

  it('moves a highlight progressively and keeps the closing edge neutral before feedback', () => {
    const moving = getOperatingLoopTraversal(165);
    expect(moving.completedSegmentCount).toBe(1);
    expect(moving.segmentProgress).toBeGreaterThan(0);
    expect(moving.segmentProgress).toBeLessThan(1);
    expect(moving.highlightPoint).not.toBeNull();
    expect(moving.feedbackProgress).toBe(0);

    const beforeFeedback = getOperatingLoopTraversal(689);
    expect(beforeFeedback.completedSegmentCount).toBe(5);
    expect(beforeFeedback.feedbackProgress).toBe(0);
    expect(getOperatingLoopTraversal(722).feedbackProgress).toBe(1);
  });

  it('leaves explicit vertical clearance for heading and subtitle', () => {
    const lowestActiveNodeBottom =
      OPERATING_LOOP_LAYOUT.sceneTopPadding +
      OPERATING_LOOP_LAYOUT.headingHeight +
      OPERATING_LOOP_LAYOUT.headingMarginBottom +
      OPERATING_LOOP_LAYOUT.centerY +
      OPERATING_LOOP_LAYOUT.radiusY +
      OPERATING_LOOP_LAYOUT.nodeHalfHeight * OPERATING_LOOP_LAYOUT.activeScale;
    expect(OPERATING_LOOP_LAYOUT.subtitleClearance).toBeGreaterThanOrEqual(
      SUBTITLE_LAYOUT.requiredClearance,
    );
    expect(lowestActiveNodeBottom).toBeLessThanOrEqual(
      896 - SUBTITLE_LAYOUT.requiredClearance,
    );
  });
});
