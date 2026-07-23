import {interpolate} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  OPERATING_LOOP_NODES,
  OPERATING_LOOP_REFERENCE_DURATION,
  loopSceneData,
  type OperatingLoopNodeId,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';
import {SUBTITLE_LAYOUT} from './Subtitle';

export const OPERATING_LOOP_LAYOUT = {
  loopWidth: 1110,
  loopHeight: 600,
  feedbackWidth: 430,
  gap: 44,
  headingHeight: 70,
  headingMarginBottom: 14,
  sceneTopPadding: 38,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
  centerY: 300,
  radiusY: 195,
  nodeHalfHeight: 62,
  activeScale: 1.05,
} as const;

export type OperatingLoopState = {
  activeNodeId: OperatingLoopNodeId;
  visitedNodeIds: readonly OperatingLoopNodeId[];
  feedbackVisible: boolean;
};

export type OperatingLoopNodeTone = 'accent' | 'neutral';
export const OPERATING_LOOP_FEEDBACK_TONE = 'positive' as const;

export const getOperatingLoopNodeTone = (
  nodeId: OperatingLoopNodeId,
  state: OperatingLoopState,
): OperatingLoopNodeTone =>
  state.activeNodeId === nodeId || state.visitedNodeIds.includes(nodeId)
    ? 'accent'
    : 'neutral';

export const getOperatingLoopState = (
  frame: number,
  durationInFrames = OPERATING_LOOP_REFERENCE_DURATION,
): OperatingLoopState => {
  const feedbackFrame = resolveSceneCue(
    loopSceneData.cues.feedback,
    durationInFrames,
  );
  const visited = OPERATING_LOOP_NODES.filter(
    (node) => frame >= resolveSceneCue(node.activateAtRatio, durationInFrames),
  );
  const feedbackVisible = frame >= feedbackFrame;

  return {
    activeNodeId: feedbackVisible
      ? 'target'
      : (visited.at(-1)?.id ?? OPERATING_LOOP_NODES[0].id),
    visitedNodeIds: visited.map((node) => node.id),
    feedbackVisible,
  };
};

type Point = {x: number; y: number};

const getNodePoint = (angle: number): Point => {
  const radians = (angle * Math.PI) / 180;
  return {
    x: 555 + Math.cos(radians) * 375,
    y:
      OPERATING_LOOP_LAYOUT.centerY +
      Math.sin(radians) * OPERATING_LOOP_LAYOUT.radiusY,
  };
};

export type OperatingLoopTraversal = {
  completedSegmentCount: number;
  segmentProgress: number;
  highlightPoint: Point | null;
  feedbackProgress: number;
};

export const getOperatingLoopTraversal = (
  frame: number,
  durationInFrames = OPERATING_LOOP_REFERENCE_DURATION,
): OperatingLoopTraversal => {
  const activationFrames = OPERATING_LOOP_NODES.map((node) =>
    resolveSceneCue(node.activateAtRatio, durationInFrames),
  );
  const feedbackFrame = resolveSceneCue(loopSceneData.cues.feedback, durationInFrames);
  const feedbackEnd = resolveSceneCue(loopSceneData.cues.feedbackEntranceEnd, durationInFrames);
  const completedSegmentCount = Math.min(5, Math.max(0, activationFrames.filter((beat) => frame >= beat).length - 1));
  const segmentIndex = Math.min(5, completedSegmentCount);
  const start = activationFrames[segmentIndex] ?? 0;
  const end = activationFrames[segmentIndex + 1] ?? feedbackFrame;
  const segmentProgress = segmentIndex >= 5 ? 0 : interpolate(frame, [start, end], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const from = getNodePoint(OPERATING_LOOP_NODES[segmentIndex]?.angle ?? -90);
  const to = getNodePoint(OPERATING_LOOP_NODES[Math.min(5, segmentIndex + 1)]?.angle ?? -90);
  return {
    completedSegmentCount,
    segmentProgress,
    highlightPoint: {x: from.x + (to.x - from.x) * segmentProgress, y: from.y + (to.y - from.y) * segmentProgress},
    feedbackProgress: interpolate(frame, [feedbackFrame, feedbackEnd], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
  };
};

type OperatingLoopProps = {
  frame: number;
  durationInFrames: number;
  accentColor: string;
  primaryColor: string;
};

export const OperatingLoop = ({
  frame,
  durationInFrames,
  accentColor,
  primaryColor,
}: OperatingLoopProps) => {
  const state = getOperatingLoopState(frame, durationInFrames);
  const traversal = getOperatingLoopTraversal(frame, durationInFrames);
  const points = OPERATING_LOOP_NODES.map((node) => getNodePoint(node.angle));
  const feedbackFrame = resolveSceneCue(
    loopSceneData.cues.feedback,
    durationInFrames,
  );
  const feedbackEntranceEndFrame = resolveSceneCue(
    loopSceneData.cues.feedbackEntranceEnd,
    durationInFrames,
  );
  const feedbackProgress = interpolate(
    frame,
    [feedbackFrame, feedbackEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return (
    <div style={{display: 'flex', gap: OPERATING_LOOP_LAYOUT.gap}}>
      <div
        style={{
          position: 'relative',
          width: OPERATING_LOOP_LAYOUT.loopWidth,
          height: OPERATING_LOOP_LAYOUT.loopHeight,
        }}
      >
        <svg
          width={OPERATING_LOOP_LAYOUT.loopWidth}
          height={OPERATING_LOOP_LAYOUT.loopHeight}
          style={{position: 'absolute', inset: 0}}
        >
          <polygon
            points={points.map((point) => `${point.x},${point.y}`).join(' ')}
            fill="none"
            stroke={brandOperationsTheme.colors.line}
            strokeWidth={8}
            strokeLinejoin="round"
          />
          {points.slice(0, -1).map((point, index) => {
            const nextPoint = points[(index + 1) % points.length];
            const node = OPERATING_LOOP_NODES[index];
            const completed = index < traversal.completedSegmentCount;
            return (
              <line
                key={node.id}
                x1={point.x}
                y1={point.y}
                x2={nextPoint.x}
                y2={nextPoint.y}
                stroke={completed ? accentColor : 'transparent'}
                strokeWidth={8}
                strokeLinecap="round"
              />
            );
          })}
          {traversal.completedSegmentCount < 5 && traversal.highlightPoint ? (
            <line
              x1={points[traversal.completedSegmentCount].x}
              y1={points[traversal.completedSegmentCount].y}
              x2={traversal.highlightPoint.x}
              y2={traversal.highlightPoint.y}
              stroke={accentColor}
              strokeWidth={8}
              strokeLinecap="round"
            />
          ) : null}
          {traversal.highlightPoint ? <circle cx={traversal.highlightPoint.x} cy={traversal.highlightPoint.y} r={13} fill={accentColor} stroke={brandOperationsTheme.colors.white} strokeWidth={5}/> : null}
          {state.feedbackVisible ? (
            <path
              d={`M ${points[5].x} ${points[5].y} C 100 20, 380 -20, ${points[0].x} ${points[0].y}`}
              fill="none"
              stroke={brandOperationsTheme.colors.positive}
              strokeWidth={8}
              strokeLinecap="round"
              strokeDasharray="18 14"
              markerEnd="url(#feedback-arrow)"
              opacity={feedbackProgress}
            />
          ) : null}
          <defs>
            <marker
              id="feedback-arrow"
              markerWidth="12"
              markerHeight="12"
              refX="10"
              refY="6"
              orient="auto"
            >
              <path
                d="M 0 0 L 12 6 L 0 12 z"
                fill={brandOperationsTheme.colors.positive}
              />
            </marker>
          </defs>
        </svg>

        <div
          style={{
            position: 'absolute',
            left: 377,
            top: OPERATING_LOOP_LAYOUT.centerY - 96,
            width: 356,
            height: 192,
            border: `3px solid ${accentColor}`,
            borderRadius: 6,
            backgroundColor: brandOperationsTheme.colors.white,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              color: brandOperationsTheme.colors.muted,
              fontSize: 19,
              fontWeight: 750,
              marginBottom: 12,
            }}
          >
            {loopSceneData.centerEyebrow}
          </div>
          <div style={{color: primaryColor, fontSize: 34, fontWeight: 850}}>
            {loopSceneData.centerTitle}
          </div>
        </div>

        {OPERATING_LOOP_NODES.map((node, index) => {
          const point = points[index];
          const active = state.activeNodeId === node.id;
          const visited = state.visitedNodeIds.includes(node.id);
          const tone = getOperatingLoopNodeTone(node.id, state);
          return (
            <div
              key={node.id}
              style={{
                position: 'absolute',
                left: point.x - 115,
                top: point.y - OPERATING_LOOP_LAYOUT.nodeHalfHeight,
                width: 230,
                minHeight: OPERATING_LOOP_LAYOUT.nodeHalfHeight * 2,
                padding: '15px 16px',
                boxSizing: 'border-box',
                border: `3px solid ${tone === 'accent' ? accentColor : brandOperationsTheme.colors.line}`,
                borderRadius: 6,
                backgroundColor: brandOperationsTheme.colors.white,
                boxShadow: active
                  ? '0 16px 38px rgba(47, 128, 237, 0.18)'
                  : '0 10px 26px rgba(11, 31, 58, 0.07)',
                opacity: visited ? 1 : 0.28,
                transform: `scale(${active ? OPERATING_LOOP_LAYOUT.activeScale : 1})`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{color: primaryColor, fontSize: 29, fontWeight: 850}}>
                  {node.label}
                </span>
                <span style={{color: accentColor, fontSize: 17, fontWeight: 850}}>
                  {node.sequence}
                </span>
              </div>
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 17,
                  fontWeight: 650,
                  lineHeight: 1.35,
                  marginTop: 8,
                }}
              >
                {node.detail}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          width: OPERATING_LOOP_LAYOUT.feedbackWidth,
          height: 470,
          marginTop: 90,
          padding: '34px 32px',
          boxSizing: 'border-box',
          border: `3px solid ${state.feedbackVisible ? brandOperationsTheme.colors.positive : brandOperationsTheme.colors.line}`,
          borderRadius: 6,
          backgroundColor: brandOperationsTheme.colors.white,
          opacity: state.feedbackVisible ? feedbackProgress : 0.3,
        }}
      >
        <div
          style={{
            color: brandOperationsTheme.colors.positive,
            fontSize: 20,
            fontWeight: 850,
            marginBottom: 22,
          }}
        >
          {loopSceneData.feedback.fromLabel} → {loopSceneData.feedback.toLabel}
        </div>
        <div
          style={{
            color: primaryColor,
            fontSize: 38,
            fontWeight: 850,
            lineHeight: 1.25,
            marginBottom: 26,
          }}
        >
          {loopSceneData.feedback.label}
        </div>
        <div
          style={{
            color: brandOperationsTheme.colors.muted,
            fontSize: 23,
            fontWeight: 650,
            lineHeight: 1.55,
          }}
        >
          {loopSceneData.feedback.detail}
        </div>
      </div>
    </div>
  );
};
