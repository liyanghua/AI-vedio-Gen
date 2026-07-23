import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {
  BusinessChart,
  getObjectivePhase,
} from '../components/BusinessChart';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle} from '../components/Subtitle';
import {SUBTITLE_LAYOUT} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {objectiveSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const OBJECTIVE_SCENE_LAYOUT = {
  topPadding: 42,
  headingHeight: 78,
  headingMarginBottom: 24,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
  divergenceBottom: 200,
} as const;

export const ObjectiveScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const phase = getObjectivePhase(frame, durationInFrames);
  const formulaFrame = resolveSceneCue(
    objectiveSceneData.cues.formula,
    durationInFrames,
  );
  const formulaEntranceEndFrame = resolveSceneCue(
    objectiveSceneData.cues.formulaEntranceEnd,
    durationInFrames,
  );
  const counterfactualFrame = resolveSceneCue(
    objectiveSceneData.cues.counterfactual,
    durationInFrames,
  );
  const counterfactualEntranceEndFrame = resolveSceneCue(
    objectiveSceneData.cues.counterfactualEntranceEnd,
    durationInFrames,
  );
  const formulaProgress = interpolate(
    frame,
    [formulaFrame, formulaEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const counterfactualProgress = interpolate(
    frame,
    [counterfactualFrame, counterfactualEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const divergenceFrame = resolveSceneCue(
    objectiveSceneData.cues.divergence,
    durationInFrames,
  );
  const divergenceOpacity = interpolate(
    frame,
    [divergenceFrame, formulaFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={accentColor}
      missingAssets={objectiveSceneData.missingAssets}
    >
      <AbsoluteFill style={{padding: `${OBJECTIVE_SCENE_LAYOUT.topPadding}px 34px ${OBJECTIVE_SCENE_LAYOUT.subtitleClearance}px`, boxSizing: 'border-box'}}>
        {phase === 'divergence' ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                margin: `0 26px ${OBJECTIVE_SCENE_LAYOUT.headingMarginBottom}px`,
                minHeight: OBJECTIVE_SCENE_LAYOUT.headingHeight,
              }}
            >
              <div style={{color: primaryColor, fontSize: 46, fontWeight: 850}}>
                {objectiveSceneData.heading}
              </div>
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 19,
                  fontWeight: 700,
                }}
              >
                {objectiveSceneData.chartEyebrow}
              </div>
            </div>
            <BusinessChart
              frame={frame}
              durationInFrames={durationInFrames}
              accentColor={accentColor}
              riskColor={riskColor}
            />
            <div
              style={{
                position: 'absolute',
                left: 470,
                right: 470,
                bottom: OBJECTIVE_SCENE_LAYOUT.divergenceBottom,
                padding: '15px 24px',
                border: `3px solid ${riskColor}`,
                borderRadius: 5,
                color: riskColor,
                backgroundColor: brandOperationsTheme.colors.white,
                fontSize: 24,
                fontWeight: 850,
                textAlign: 'center',
                opacity: divergenceOpacity,
              }}
            >
              {objectiveSceneData.divergenceLabel}
            </div>
          </>
        ) : (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingBottom: 20,
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                color: brandOperationsTheme.colors.positive,
                fontSize: 21,
                fontWeight: 850,
                marginBottom: 16,
              }}
            >
              {objectiveSceneData.objectiveEyebrow}
            </div>
            <div
              style={{
                color: primaryColor,
                fontSize: 38,
                fontWeight: 780,
                marginBottom: 38,
              }}
            >
              {objectiveSceneData.objective}
            </div>
            <div
              style={{
                width: 1510,
                minHeight: 170,
                padding: '42px 48px',
                boxSizing: 'border-box',
                border: `4px solid ${accentColor}`,
                borderRadius: 6,
                color: primaryColor,
                backgroundColor: brandOperationsTheme.colors.white,
                boxShadow: '0 22px 55px rgba(11, 31, 58, 0.13)',
                fontSize: 48,
                fontWeight: 900,
                lineHeight: 1.35,
                textAlign: 'center',
                opacity: formulaProgress,
                transform: `scale(${0.97 + formulaProgress * 0.03})`,
              }}
            >
              {objectiveSceneData.formula}
            </div>
            <div
              style={{
                width: 1040,
                marginTop: 30,
                padding: '24px 32px',
                boxSizing: 'border-box',
                borderLeft: `8px solid ${accentColor}`,
                color: primaryColor,
                backgroundColor: brandOperationsTheme.colors.white,
                opacity: counterfactualProgress,
              }}
            >
              <span
                style={{
                  color: accentColor,
                  fontSize: 25,
                  fontWeight: 850,
                  marginRight: 24,
                }}
              >
                {objectiveSceneData.counterfactualLabel}
              </span>
              <span style={{fontSize: 30, fontWeight: 750}}>
                {objectiveSceneData.counterfactualExplanation}
              </span>
            </div>
          </div>
        )}
      </AbsoluteFill>
      <Subtitle
        text={
          phase === 'counterfactual'
            ? objectiveSceneData.subtitles.counterfactual
            : phase === 'formula'
              ? objectiveSceneData.subtitles.formula
              : objectiveSceneData.subtitles.divergence
        }
        accentColor={
          phase === 'divergence'
            ? riskColor
            : accentColor
        }
      />
    </BrandFrame>
  );
};
