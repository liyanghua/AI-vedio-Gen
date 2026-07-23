import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle, SUBTITLE_LAYOUT} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {
  CONCLUSION_CONDITIONS,
  CONCLUSION_REFERENCE_DURATION,
  conclusionSceneData,
  type ConclusionConditionId,
} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const CONCLUSION_SCENE_LAYOUT = {
  width: 1640,
  height: 700,
  subtitleClearance: SUBTITLE_LAYOUT.requiredClearance,
} as const;

export const CTA_LAYOUT = {
  width: 1728,
  horizontalPadding: 72,
  maxLines: 2,
} as const;

export const getCtaTypography = (cta: string) => {
  const characterCount = [...cta].length;
  const fontSize = characterCount <= 22 ? 66 : characterCount <= 44 ? 56 : 48;
  const lineHeight = 1.25;

  return {
    fontSize,
    lineHeight,
    maxHeight: fontSize * lineHeight * CTA_LAYOUT.maxLines,
  } as const;
};

export type ConclusionPresentationState = {
  phase: 'conditions' | 'destination' | 'cta';
  visibleConditionIds: readonly ConclusionConditionId[];
  ctaOnly: boolean;
};

export const getConclusionPresentationState = (
  frame: number,
  durationInFrames = CONCLUSION_REFERENCE_DURATION,
): ConclusionPresentationState => {
  const destinationFrame = resolveSceneCue(
    conclusionSceneData.cues.destination,
    durationInFrames,
  );
  const ctaFrame = resolveSceneCue(
    conclusionSceneData.cues.cta,
    durationInFrames,
  );
  const phase =
    frame >= ctaFrame
      ? 'cta'
      : frame >= destinationFrame
        ? 'destination'
        : 'conditions';

  return {
    phase,
    visibleConditionIds: CONCLUSION_CONDITIONS.filter(
      (condition) =>
        frame >= resolveSceneCue(condition.revealAtRatio, durationInFrames),
    ).map((condition) => condition.id),
    ctaOnly: phase === 'cta',
  };
};

export const ConclusionScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  cta,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getConclusionPresentationState(frame, durationInFrames);
  const destinationFrame = resolveSceneCue(
    conclusionSceneData.cues.destination,
    durationInFrames,
  );
  const ctaFrame = resolveSceneCue(
    conclusionSceneData.cues.cta,
    durationInFrames,
  );
  const destinationEntrance = interpolate(
    frame,
    [destinationFrame, destinationFrame + 28],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const ctaEntrance = interpolate(frame, [ctaFrame, ctaFrame + 28], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ctaTypography = getCtaTypography(cta);

  if (state.ctaOnly) {
    return (
      <AbsoluteFill
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          color: primaryColor,
          backgroundColor: brandOperationsTheme.colors.surface,
          fontFamily: brandOperationsTheme.fonts.sans,
        }}
      >
        <div
          style={{
            width: CTA_LAYOUT.width,
            maxWidth: `calc(100% - ${brandOperationsTheme.safeArea.horizontal * 2}px)`,
            padding: `54px ${CTA_LAYOUT.horizontalPadding}px`,
            boxSizing: 'border-box',
            border: `5px solid ${accentColor}`,
            borderRadius: 6,
            color: primaryColor,
            backgroundColor: brandOperationsTheme.colors.white,
            boxShadow: '0 28px 70px rgba(11, 31, 58, 0.14)',
            fontSize: ctaTypography.fontSize,
            fontWeight: 950,
            lineHeight: ctaTypography.lineHeight,
            textAlign: 'center',
            wordBreak: 'break-all',
            maxHeight:
              ctaTypography.maxHeight + 108,
            overflow: 'hidden',
            opacity: ctaEntrance,
            transform: `scale(${0.97 + ctaEntrance * 0.03})`,
          }}
        >
          {cta}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={accentColor}
      missingAssets={conclusionSceneData.missingAssets}
    >
      <AbsoluteFill
        style={{
          padding: `38px 34px ${CONCLUSION_SCENE_LAYOUT.subtitleClearance}px`,
          boxSizing: 'border-box',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: CONCLUSION_SCENE_LAYOUT.width,
            height: CONCLUSION_SCENE_LAYOUT.height,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              color: accentColor,
              fontSize: 20,
              fontWeight: 850,
              marginBottom: 12,
            }}
          >
            {conclusionSceneData.eyebrow}
          </div>
          <div
            style={{
              color: primaryColor,
              fontSize: 43,
              fontWeight: 900,
              marginBottom: 42,
            }}
          >
            {conclusionSceneData.heading}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            {CONCLUSION_CONDITIONS.map((condition, index) => {
              const revealFrame = resolveSceneCue(
                condition.revealAtRatio,
                durationInFrames,
              );
              const entrance = interpolate(
                frame,
                [revealFrame, revealFrame + 24],
                [0, 1],
                {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
              );

              return (
                <div
                  key={condition.id}
                  style={{display: 'flex', alignItems: 'center', gap: 18}}
                >
                  <div
                    style={{
                      width: 260,
                      minHeight: 136,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '24px 22px',
                      boxSizing: 'border-box',
                      border: `3px solid ${accentColor}`,
                      borderRadius: 6,
                      color: primaryColor,
                      backgroundColor: brandOperationsTheme.colors.white,
                      fontSize: 25,
                      fontWeight: 850,
                      lineHeight: 1.35,
                      textAlign: 'center',
                      opacity: entrance,
                      transform: `translateY(${(1 - entrance) * 18}px)`,
                    }}
                  >
                    {condition.label}
                  </div>
                  {index < CONCLUSION_CONDITIONS.length - 1 ? (
                    <div
                      style={{
                        color: accentColor,
                        fontSize: 30,
                        fontWeight: 900,
                        opacity: entrance,
                      }}
                    >
                      +
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div
            style={{
              marginTop: 54,
              padding: '26px 64px',
              borderTop: `5px solid ${brandOperationsTheme.colors.positive}`,
              color: primaryColor,
              backgroundColor: brandOperationsTheme.colors.white,
              boxShadow: '0 18px 46px rgba(11, 31, 58, 0.11)',
              fontSize: 52,
              fontWeight: 950,
              opacity:
                state.phase === 'destination' ? destinationEntrance : 0,
              transform: `translateY(${(1 - destinationEntrance) * 20}px)`,
            }}
          >
            {conclusionSceneData.destination}
          </div>
        </div>
      </AbsoluteFill>
      <Subtitle
        text={
          state.phase === 'destination'
            ? conclusionSceneData.subtitles.destination
            : conclusionSceneData.subtitles.conditions
        }
        accentColor={accentColor}
      />
    </BrandFrame>
  );
};
