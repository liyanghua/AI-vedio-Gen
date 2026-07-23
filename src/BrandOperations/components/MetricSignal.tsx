import {interpolate, spring, useVideoConfig} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  HOOK_METRIC_SIGNALS,
  hookSceneData,
  type MetricSignalData,
  type MetricSignalTone,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';

export {HOOK_METRIC_SIGNALS};

export const shouldHoldCoreQuestion = (
  frame: number,
  durationInFrames: number,
) =>
  frame >=
  resolveSceneCue(hookSceneData.cues.questionReveal, durationInFrames);

const getToneColor = (
  tone: MetricSignalTone,
  accentColor: string,
  riskColor: string,
) => {
  if (tone === 'risk') {
    return riskColor;
  }

  return tone === 'positive'
    ? brandOperationsTheme.colors.positive
    : accentColor;
};

type MetricSignalProps = {
  signal: MetricSignalData;
  frame: number;
  durationInFrames: number;
  accentColor: string;
  riskColor: string;
};

export const MetricSignal = ({
  signal,
  frame,
  durationInFrames,
  accentColor,
  riskColor,
}: MetricSignalProps) => {
  const {fps} = useVideoConfig();
  const revealAtFrame = resolveSceneCue(
    signal.revealAtRatio,
    durationInFrames,
  );
  const entrance = spring({
    frame: frame - revealAtFrame,
    fps,
    config: {damping: 18, stiffness: 150, mass: 0.8},
  });
  const color = getToneColor(signal.tone, accentColor, riskColor);
  const chartProgress = interpolate(
    frame - revealAtFrame,
    [5, 35],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return (
    <div
      style={{
        width: 360,
        height: 238,
        padding: '26px 28px',
        boxSizing: 'border-box',
        border: `2px solid ${color}`,
        borderRadius: 6,
        backgroundColor: brandOperationsTheme.colors.white,
        boxShadow: '0 12px 32px rgba(11, 31, 58, 0.08)',
        opacity: entrance,
        transform: `translateY(${(1 - entrance) * 26}px)`,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          color: brandOperationsTheme.colors.muted,
          fontSize: 19,
          fontWeight: 700,
          marginBottom: 8,
        }}
      >
        {signal.eyebrow}
      </div>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 16}}>
        <div
          style={{
            color: brandOperationsTheme.colors.ink,
            fontSize: 31,
            fontWeight: 750,
          }}
        >
          {signal.label}
        </div>
        <div style={{color, fontSize: 37, fontWeight: 800}}>{signal.value}</div>
      </div>
      <div
        style={{
          color: signal.tone === 'risk' ? color : brandOperationsTheme.colors.muted,
          fontSize: 18,
          fontWeight: 650,
          marginTop: 8,
        }}
      >
        {signal.detail}
      </div>
      <div
        style={{
          height: 66,
          display: 'flex',
          alignItems: 'flex-end',
          gap: 8,
          marginTop: 16,
        }}
      >
        {signal.bars.map((height, index) => (
          <div
            key={`${signal.id}-${index}`}
            style={{
              flex: 1,
              height: `${height * chartProgress}%`,
              minHeight: chartProgress === 0 ? 0 : 3,
              backgroundColor: color,
              opacity: 0.24 + index * 0.14,
              borderRadius: '3px 3px 0 0',
            }}
          />
        ))}
      </div>
    </div>
  );
};
