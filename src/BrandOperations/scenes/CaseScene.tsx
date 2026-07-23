import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {
  NumberEquation,
  getCasePresentationState,
} from '../components/NumberEquation';
import {Subtitle, SUBTITLE_LAYOUT} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {caseSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTimeline} from '../timeline';

export const CASE_SCENE_LAYOUT = {
  topPadding: 38,
  headingHeight: 70,
  headingMarginBottom: 18,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
} as const;

export const getCaseHeaderPresentation = (
  frame: number,
  durationInFrames: number,
) => {
  const headingEnd = resolveSceneCue(
    caseSceneData.cues.headingEntranceEnd,
    durationInFrames,
  );

  return {
    headingOpacity: interpolate(frame, [0, headingEnd], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }),
    exampleLabelOpacity: 1,
  } as const;
};

export const getCaseSubtitleText = (
  frame: number,
  durationInFrames: number,
) => {
  const state = getCasePresentationState(frame, durationInFrames);

  return state.decision === 'HOLD / TEST'
    ? caseSceneData.subtitles.hold
    : state.phase === 'threshold'
      ? caseSceneData.subtitles.threshold
      : state.visibleEquationIds.includes('conservative-lower-bound')
        ? caseSceneData.subtitles.lowerBound
        : caseSceneData.subtitles.validated;
};

export const CaseScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getCasePresentationState(frame, durationInFrames);
  const header = getCaseHeaderPresentation(frame, durationInFrames);
  const subtitle = getCaseSubtitleText(frame, durationInFrames);

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={state.decision === 'HOLD / TEST' ? riskColor : accentColor}
      missingAssets={caseSceneData.missingAssets}
    >
      <AbsoluteFill
        style={{
          padding: `${CASE_SCENE_LAYOUT.topPadding}px 34px ${CASE_SCENE_LAYOUT.subtitleClearance}px`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            minHeight: CASE_SCENE_LAYOUT.headingHeight,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            margin: `0 26px ${CASE_SCENE_LAYOUT.headingMarginBottom}px`,
          }}
        >
          <div
            style={{
              color: primaryColor,
              fontSize: 46,
              fontWeight: 850,
              opacity: header.headingOpacity,
            }}
          >
            {caseSceneData.heading}
          </div>
          <div
            style={{
              color: accentColor,
              fontSize: 21,
              fontWeight: 900,
              padding: '8px 14px',
              border: `2px solid ${accentColor}`,
              borderRadius: 4,
              opacity: header.exampleLabelOpacity,
            }}
          >
            {caseSceneData.exampleLabel}
          </div>
        </div>
        <NumberEquation
          frame={frame}
          durationInFrames={durationInFrames}
          primaryColor={primaryColor}
          accentColor={accentColor}
          riskColor={riskColor}
        />
      </AbsoluteFill>
      <Subtitle
        text={subtitle}
        accentColor={state.decision === 'HOLD / TEST' ? riskColor : accentColor}
      />
    </BrandFrame>
  );
};
