import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue, scaleFrameToReference} from '../cues';
import {
  STRUCTURAL_COLUMNS,
  STRUCTURAL_GAP_REFERENCE_DURATION,
  structuralGapSceneData,
} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export {STRUCTURAL_COLUMNS};

export type StructuralGapPhase =
  | 'local-objectives'
  | 'responsibility-gap'
  | 'thesis';

export const getStructuralGapPhase = (
  frame: number,
  durationInFrames = STRUCTURAL_GAP_REFERENCE_DURATION,
): StructuralGapPhase => {
  if (
    frame >= resolveSceneCue(structuralGapSceneData.cues.thesis, durationInFrames)
  ) {
    return 'thesis';
  }
  if (
    frame >=
    resolveSceneCue(
      structuralGapSceneData.cues.responsibilityGap,
      durationInFrames,
    )
  ) {
    return 'responsibility-gap';
  }
  return 'local-objectives';
};

export const StructuralGapScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const designFrame = scaleFrameToReference(
    frame,
    durationInFrames,
    STRUCTURAL_GAP_REFERENCE_DURATION,
  );
  const phase = getStructuralGapPhase(frame, durationInFrames);
  const thesisFrame = resolveSceneCue(
    structuralGapSceneData.cues.thesis,
    durationInFrames,
  );
  const thesisEntranceEndFrame = resolveSceneCue(
    structuralGapSceneData.cues.thesisEntranceEnd,
    durationInFrames,
  );
  const responsibilityFrame = resolveSceneCue(
    structuralGapSceneData.cues.responsibilityGap,
    durationInFrames,
  );
  const responsibilityEntranceEndFrame = resolveSceneCue(
    structuralGapSceneData.cues.responsibilityEntranceEnd,
    durationInFrames,
  );
  const thesisProgress = interpolate(
    frame,
    [thesisFrame, thesisEntranceEndFrame],
    [0, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );
  const columnsOpacity = phase === 'thesis' ? 0.18 : 1;

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={accentColor}
      missingAssets={structuralGapSceneData.missingAssets}
    >
      <AbsoluteFill style={{padding: '54px 60px 188px', boxSizing: 'border-box'}}>
        <div
          style={{
            color: primaryColor,
            fontSize: 49,
            fontWeight: 820,
            marginBottom: 32,
          }}
        >
          {structuralGapSceneData.heading}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 24,
            opacity: columnsOpacity,
          }}
        >
          {STRUCTURAL_COLUMNS.map((column, index) => {
            const entrance = spring({
              frame: designFrame - index * 36,
              fps,
              config: {damping: 19, stiffness: 135, mass: 0.8},
            });
            const barProgress = interpolate(
              designFrame - index * 36,
              [28, 128],
              [0.18, 1],
              {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
            );

            return (
              <div
                key={column.service}
                style={{
                  height: 330,
                  padding: '28px 30px',
                  boxSizing: 'border-box',
                  border: `2px solid ${brandOperationsTheme.colors.line}`,
                  borderTop: `7px solid ${accentColor}`,
                  borderRadius: 6,
                  backgroundColor: brandOperationsTheme.colors.white,
                  opacity: entrance,
                  transform: `translateY(${(1 - entrance) * 28}px)`,
                }}
              >
                <div
                  style={{
                    color: primaryColor,
                    fontSize: 34,
                    fontWeight: 820,
                    marginBottom: 24,
                  }}
                >
                  {column.service}
                </div>
                <div
                  style={{
                    color: brandOperationsTheme.colors.muted,
                    fontSize: 19,
                    fontWeight: 700,
                    marginBottom: 12,
                  }}
                >
                  {structuralGapSceneData.localObjectiveLabel}
                </div>
                <div
                  style={{
                    color: accentColor,
                    fontSize: 25,
                    fontWeight: 750,
                    minHeight: 62,
                    lineHeight: 1.35,
                  }}
                >
                  {column.objective}
                </div>
                <div
                  style={{
                    height: 68,
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 10,
                    marginTop: 14,
                  }}
                >
                  {[0.38, 0.54, 0.72, 1].map((height, barIndex) => (
                    <div
                      key={barIndex}
                      style={{
                        flex: 1,
                        height: `${height * barProgress * 100}%`,
                        borderRadius: '3px 3px 0 0',
                        backgroundColor: accentColor,
                        opacity: 0.28 + barIndex * 0.16,
                      }}
                    />
                  ))}
                </div>
                <div
                  style={{
                    color: brandOperationsTheme.colors.positive,
                    fontSize: 18,
                    fontWeight: 700,
                    marginTop: 10,
                  }}
                >
                  {'\u2191'} {column.result}
                </div>
              </div>
            );
          })}
        </div>

        {phase !== 'local-objectives' ? (
          <div
            style={{
              position: 'absolute',
              left: 310,
              right: 310,
              bottom: 178,
              minHeight: 128,
              padding: '24px 36px',
              boxSizing: 'border-box',
              border: `3px dashed ${riskColor}`,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 30,
              backgroundColor: brandOperationsTheme.colors.white,
              opacity: interpolate(
                frame,
                [responsibilityFrame, responsibilityEntranceEndFrame],
                [0, 1],
                {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
                },
              ),
            }}
          >
            <div>
              <div
                style={{
                  color: brandOperationsTheme.colors.muted,
                  fontSize: 19,
                  fontWeight: 700,
                  marginBottom: 7,
                }}
              >
                {structuralGapSceneData.responsibilityEyebrow}
              </div>
              <div style={{color: primaryColor, fontSize: 32, fontWeight: 820}}>
                {structuralGapSceneData.responsibilityLabel}
              </div>
            </div>
            <div style={{color: riskColor, fontSize: 42, fontWeight: 850}}>
              {structuralGapSceneData.responsibilityQuestion}
            </div>
          </div>
        ) : null}

        {phase === 'thesis' ? (
          <div
            style={{
              position: 'absolute',
              left: 154,
              right: 154,
              top: 216,
              height: 300,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 40,
              border: `3px solid ${accentColor}`,
              borderRadius: 6,
              backgroundColor: brandOperationsTheme.colors.white,
              boxShadow: '0 22px 60px rgba(11, 31, 58, 0.17)',
              opacity: thesisProgress,
              transform: `scale(${0.96 + thesisProgress * 0.04})`,
            }}
          >
            <span style={{color: primaryColor, fontSize: 70, fontWeight: 850}}>
              {structuralGapSceneData.thesisLeft}
            </span>
            <span style={{color: riskColor, fontSize: 82, fontWeight: 900}}>
              {structuralGapSceneData.thesisOperator}
            </span>
            <span style={{color: primaryColor, fontSize: 70, fontWeight: 850}}>
              {structuralGapSceneData.thesisRight}
            </span>
          </div>
        ) : null}
      </AbsoluteFill>

      <Subtitle
        text={
          phase === 'thesis'
            ? content.screenText
            : phase === 'responsibility-gap'
              ? structuralGapSceneData.subtitles.responsibilityGap
              : structuralGapSceneData.subtitles.localObjectives
        }
        accentColor={phase === 'local-objectives' ? accentColor : riskColor}
      />
    </BrandFrame>
  );
};
