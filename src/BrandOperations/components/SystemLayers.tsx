import {interpolate} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  SYSTEM_FLOWS,
  SYSTEM_LAYERS,
  SYSTEM_REFERENCE_DURATION,
  systemSceneData,
  type SystemLayerId,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';
import {SUBTITLE_LAYOUT} from './Subtitle';

export const SYSTEM_LAYERS_LAYOUT = {
  width: 1640,
  height: 570,
  sceneTopPadding: 38,
  headingHeight: 70,
  headingMarginBottom: 18,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
  stackWidth: 1280,
  layerHeight: 108,
  layerGap: 18,
  flowLabelWidth: 32,
  flowLabelHeight: 210,
  flowLeftX: 66,
  flowRightX: 1574,
  flowDataLabelX: 110,
  flowDecisionLabelX: 1530,
  flowArrowStrokeWidth: 8,
} as const;

export type SystemFlowLabelBounds = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export const getSystemFlowLabelBounds = (
  flowId: 'data' | 'decision',
): SystemFlowLabelBounds => {
  const centerX =
    flowId === 'data'
      ? SYSTEM_LAYERS_LAYOUT.flowDataLabelX
      : SYSTEM_LAYERS_LAYOUT.flowDecisionLabelX;
  const centerY = SYSTEM_LAYERS_LAYOUT.height / 2;

  return {
    left: centerX - SYSTEM_LAYERS_LAYOUT.flowLabelWidth / 2,
    right: centerX + SYSTEM_LAYERS_LAYOUT.flowLabelWidth / 2,
    top: centerY - SYSTEM_LAYERS_LAYOUT.flowLabelHeight / 2,
    bottom: centerY + SYSTEM_LAYERS_LAYOUT.flowLabelHeight / 2,
  };
};

export const getSystemFlowArrowLaneBounds = (
  flowId: 'data' | 'decision',
) => {
  const centerX =
    flowId === 'data'
      ? SYSTEM_LAYERS_LAYOUT.flowLeftX
      : SYSTEM_LAYERS_LAYOUT.flowRightX;
  const halfStroke = SYSTEM_LAYERS_LAYOUT.flowArrowStrokeWidth / 2;
  return {left: centerX - halfStroke, right: centerX + halfStroke};
};

export type SystemLayerState = {
  visibleLayerIds: readonly SystemLayerId[];
  topReady: boolean;
  dataFlowVisible: boolean;
  decisionFlowVisible: boolean;
};

export const getSystemLayerState = (
  frame: number,
  durationInFrames = SYSTEM_REFERENCE_DURATION,
): SystemLayerState => {
  const visibleLayerIds = SYSTEM_LAYERS.filter(
    (layer) =>
      frame >= resolveSceneCue(layer.revealAtRatio, durationInFrames),
  ).map((layer) => layer.id);

  return {
    visibleLayerIds,
    topReady: visibleLayerIds.includes('workbench'),
    dataFlowVisible:
      frame >= resolveSceneCue(systemSceneData.cues.dataFlow, durationInFrames),
    decisionFlowVisible:
      frame >=
      resolveSceneCue(systemSceneData.cues.decisionFlow, durationInFrames),
  };
};

type SystemLayersProps = {
  frame: number;
  durationInFrames: number;
  primaryColor: string;
  accentColor: string;
};

export const SystemLayers = ({
  frame,
  durationInFrames,
  primaryColor,
  accentColor,
}: SystemLayersProps) => {
  const state = getSystemLayerState(frame, durationInFrames);
  const stackLeft =
    (SYSTEM_LAYERS_LAYOUT.width - SYSTEM_LAYERS_LAYOUT.stackWidth) / 2;
  const flowColor = (id: 'data' | 'decision') =>
    id === 'data' ? accentColor : primaryColor;

  return (
    <div
      style={{
        position: 'relative',
        width: SYSTEM_LAYERS_LAYOUT.width,
        height: SYSTEM_LAYERS_LAYOUT.height,
      }}
    >
      <svg
        width={SYSTEM_LAYERS_LAYOUT.width}
        height={SYSTEM_LAYERS_LAYOUT.height}
        style={{position: 'absolute', inset: 0}}
      >
        <defs>
          {SYSTEM_FLOWS.map((flow) => (
            <marker
              key={flow.id}
              id={`system-${flow.id}-arrow`}
              markerWidth="12"
              markerHeight="12"
              refX="10"
              refY="6"
              orient="auto"
            >
              <path d="M 0 0 L 12 6 L 0 12 z" fill={flowColor(flow.id)} />
            </marker>
          ))}
        </defs>
        {SYSTEM_FLOWS.map((flow) => {
          const visible =
            flow.id === 'data'
              ? state.dataFlowVisible
              : state.decisionFlowVisible;
          const x =
            flow.id === 'data'
              ? SYSTEM_LAYERS_LAYOUT.flowLeftX
              : SYSTEM_LAYERS_LAYOUT.flowRightX;
          const labelX =
            flow.id === 'data'
              ? SYSTEM_LAYERS_LAYOUT.flowDataLabelX
              : SYSTEM_LAYERS_LAYOUT.flowDecisionLabelX;
          const startY = flow.direction === 'up' ? 510 : 58;
          const endY = flow.direction === 'up' ? 58 : 510;
          const cue =
            flow.id === 'data'
              ? systemSceneData.cues.dataFlow
              : systemSceneData.cues.decisionFlow;
          const cueFrame = resolveSceneCue(cue, durationInFrames);
          const progress = interpolate(
            frame,
            [cueFrame, cueFrame + 30],
            [0, 1],
            {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
          );
          const currentEndY = startY + (endY - startY) * progress;

          return (
            <g key={flow.id} opacity={visible ? 1 : 0.18}>
              <line
                x1={x}
                y1={startY}
                x2={x}
                y2={currentEndY}
                stroke={flowColor(flow.id)}
                strokeWidth={SYSTEM_LAYERS_LAYOUT.flowArrowStrokeWidth}
                strokeLinecap="round"
                strokeDasharray={flow.dash}
                markerEnd={`url(#system-${flow.id}-arrow)`}
              />
              <text
                x={labelX}
                y={SYSTEM_LAYERS_LAYOUT.height / 2}
                textAnchor="middle"
                transform={`rotate(${flow.id === 'data' ? -90 : 90} ${labelX} ${SYSTEM_LAYERS_LAYOUT.height / 2})`}
                fill={flowColor(flow.id)}
                fontSize={21}
                fontWeight={850}
              >
                {flow.label}
              </text>
            </g>
          );
        })}
      </svg>

      {SYSTEM_LAYERS.map((layer, index) => {
        const visible = state.visibleLayerIds.includes(layer.id);
        const revealFrame = resolveSceneCue(
          layer.revealAtRatio,
          durationInFrames,
        );
        const entrance = interpolate(
          frame,
          [revealFrame, revealFrame + 24],
          [0, 1],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        );
        const bottom =
          18 +
          index *
            (SYSTEM_LAYERS_LAYOUT.layerHeight + SYSTEM_LAYERS_LAYOUT.layerGap);
        const layerColor = index === SYSTEM_LAYERS.length - 1 ? primaryColor : accentColor;

        return (
          <div
            key={layer.id}
            style={{
              position: 'absolute',
              left: stackLeft,
              bottom,
              width: SYSTEM_LAYERS_LAYOUT.stackWidth,
              height: SYSTEM_LAYERS_LAYOUT.layerHeight,
              display: 'grid',
              gridTemplateColumns: '410px 1fr',
              alignItems: 'center',
              padding: '18px 28px',
              boxSizing: 'border-box',
              border: `3px solid ${visible ? layerColor : brandOperationsTheme.colors.line}`,
              borderLeft: `10px solid ${visible ? layerColor : brandOperationsTheme.colors.line}`,
              borderRadius: 6,
              color: primaryColor,
              backgroundColor: brandOperationsTheme.colors.white,
              boxShadow: '0 12px 30px rgba(11, 31, 58, 0.08)',
              opacity: entrance,
              transform: `translateY(${(1 - entrance) * 24}px)`,
            }}
          >
            <div>
              <div
                style={{
                  color: layerColor,
                  fontSize: 17,
                  fontWeight: 900,
                  marginBottom: 5,
                }}
              >
                {layer.sequence}
              </div>
              <div style={{fontSize: 28, fontWeight: 900}}>{layer.label}</div>
            </div>
            <div>
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 18,
                  fontWeight: 700,
                  marginBottom: 8,
                }}
              >
                {layer.detail}
              </div>
              <div style={{display: 'flex', flexWrap: 'wrap', gap: 8}}>
                {layer.examples.map((example) => (
                  <span
                    key={example}
                    style={{
                      padding: '5px 10px',
                      border: `1px solid ${brandOperationsTheme.colors.line}`,
                      borderRadius: 4,
                      color: primaryColor,
                      backgroundColor: brandOperationsTheme.colors.surface,
                      fontSize: 16,
                      fontWeight: 700,
                    }}
                  >
                    {example}
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
