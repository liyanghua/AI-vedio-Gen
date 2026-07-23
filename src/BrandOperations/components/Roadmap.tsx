import {interpolate} from 'remotion';
import {resolveSceneCue} from '../cues';
import {
  ROADMAP_REFERENCE_DURATION,
  ROADMAP_STAGES,
  type RoadmapStageId,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';
import {SUBTITLE_LAYOUT} from './Subtitle';

export const ROADMAP_LAYOUT = {
  width: 1640,
  height: 560,
  sceneTopPadding: 38,
  headingHeight: 70,
  headingMarginBottom: 18,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
  stageWidth: 386,
  stageBaseHeight: 280,
  stageRise: 55,
  stageBaseline: 52,
  stageGap: 32,
} as const;

export const getRoadmapStageGeometry = (index: number) => {
  const height =
    ROADMAP_LAYOUT.stageBaseHeight + index * ROADMAP_LAYOUT.stageRise;
  const bottom = ROADMAP_LAYOUT.stageBaseline;

  return {
    height,
    bottom,
    top: ROADMAP_LAYOUT.height - bottom - height,
  } as const;
};

export const getRoadmapPresentationState = (
  frame: number,
  durationInFrames = ROADMAP_REFERENCE_DURATION,
) => ({
  visibleStageIds: ROADMAP_STAGES.filter(
    (stage) =>
      frame >= resolveSceneCue(stage.revealAtRatio, durationInFrames),
  ).map((stage) => stage.id) as readonly RoadmapStageId[],
});

type RoadmapProps = {
  frame: number;
  durationInFrames: number;
  primaryColor: string;
  accentColor: string;
};

export const Roadmap = ({
  frame,
  durationInFrames,
  primaryColor,
  accentColor,
}: RoadmapProps) => {
  const state = getRoadmapPresentationState(frame, durationInFrames);

  return (
    <div
      style={{
        position: 'relative',
        width: ROADMAP_LAYOUT.width,
        height: ROADMAP_LAYOUT.height,
        display: 'flex',
        alignItems: 'flex-end',
        gap: ROADMAP_LAYOUT.stageGap,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 70,
          right: 70,
          bottom: 52,
          height: 8,
          backgroundColor: brandOperationsTheme.colors.line,
        }}
      />
      {ROADMAP_STAGES.map((stage, index) => {
        const revealFrame = resolveSceneCue(
          stage.revealAtRatio,
          durationInFrames,
        );
        const entrance = interpolate(
          frame,
          [revealFrame, revealFrame + 28],
          [0, 1],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        );
        const visible = state.visibleStageIds.includes(stage.id);
        const geometry = getRoadmapStageGeometry(index);

        return (
          <div
            key={stage.id}
            style={{
              position: 'relative',
              zIndex: 1,
              width: ROADMAP_LAYOUT.stageWidth,
              height: geometry.height,
              marginBottom: geometry.bottom,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '30px 28px',
              boxSizing: 'border-box',
              border: `3px solid ${visible ? accentColor : brandOperationsTheme.colors.line}`,
              borderTop: `10px solid ${visible ? accentColor : brandOperationsTheme.colors.line}`,
              borderRadius: 6,
              color: primaryColor,
              backgroundColor: brandOperationsTheme.colors.white,
              boxShadow: '0 18px 42px rgba(11, 31, 58, 0.1)',
              opacity: entrance,
              transform: `translateY(${(1 - entrance) * 28}px)`,
            }}
          >
            <div>
              <div
                style={{
                  color: accentColor,
                  fontSize: 22,
                  fontWeight: 900,
                  marginBottom: 22,
                }}
              >
                {stage.sequence}
              </div>
              <div style={{fontSize: 31, fontWeight: 900, lineHeight: 1.3}}>
                {stage.label}
              </div>
            </div>
            <div
              style={{
                paddingTop: 22,
                borderTop: `2px solid ${brandOperationsTheme.colors.line}`,
                color: brandOperationsTheme.colors.muted,
                fontSize: 20,
                fontWeight: 720,
                lineHeight: 1.45,
              }}
            >
              {stage.outcome}
            </div>
          </div>
        );
      })}
    </div>
  );
};
