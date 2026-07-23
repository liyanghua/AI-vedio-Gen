import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {
  HOOK_METRIC_SIGNALS,
  MetricSignal,
  shouldHoldCoreQuestion,
} from '../components/MetricSignal';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {hookSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';
import {getHookTitleLayout} from '../titleLayout';

export const HookScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
  title,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const questionVisible = shouldHoldCoreQuestion(frame, durationInFrames);
  const titleLayout = getHookTitleLayout(title);
  const questionRevealFrame = resolveSceneCue(
    hookSceneData.cues.questionReveal,
    durationInFrames,
  );
  const questionEntranceEndFrame = resolveSceneCue(
    hookSceneData.cues.questionEntranceEnd,
    durationInFrames,
  );
  const metricFadeStartFrame = resolveSceneCue(
    hookSceneData.cues.metricFadeStart,
    durationInFrames,
  );
  const metricFadeEndFrame = resolveSceneCue(
    hookSceneData.cues.metricFadeEnd,
    durationInFrames,
  );
  const questionEntrance = interpolate(
    frame,
    [questionRevealFrame, questionEntranceEndFrame],
    [0, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );
  const metricOpacity = interpolate(
    frame,
    [metricFadeStartFrame, metricFadeEndFrame],
    [1, 0.16],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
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
      missingAssets={hookSceneData.missingAssets}
    >
      <AbsoluteFill style={{overflow: 'hidden'}}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.7,
            backgroundImage: `linear-gradient(${brandOperationsTheme.colors.line} 1px, transparent 1px), linear-gradient(90deg, ${brandOperationsTheme.colors.line} 1px, transparent 1px)`,
            backgroundSize: '72px 72px',
          }}
        />

        <div
          style={{
            position: 'absolute',
            left: 58,
            right: 58,
            top: 56,
            opacity: metricOpacity,
          }}
        >
          <div
            style={{
              color: brandOperationsTheme.colors.muted,
              fontSize: 22,
              fontWeight: 750,
              marginBottom: 10,
            }}
          >
            {hookSceneData.heading}
          </div>
          <div
            style={{
              color: primaryColor,
              fontSize: titleLayout.fontSize,
              lineHeight: 1.16,
              fontWeight: 800,
              maxWidth: titleLayout.maxWidth,
              marginBottom: 30,
              display: '-webkit-box',
              WebkitBoxOrient: 'vertical',
              WebkitLineClamp: titleLayout.lineClamp,
              overflow: 'hidden',
              overflowWrap: 'anywhere',
            }}
          >
            {title}
          </div>
          <div style={{display: 'flex', gap: 24}}>
            {HOOK_METRIC_SIGNALS.map((signal) => (
              <MetricSignal
                key={signal.id}
                signal={signal}
                frame={frame}
                durationInFrames={durationInFrames}
                accentColor={accentColor}
                riskColor={riskColor}
              />
            ))}
          </div>
        </div>

        {questionVisible ? (
          <div
            style={{
              position: 'absolute',
              left: 112,
              right: 112,
              top: 210,
              minHeight: 310,
              padding: '54px 72px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              border: `3px solid ${accentColor}`,
              borderRadius: 6,
              backgroundColor: brandOperationsTheme.colors.white,
              boxShadow: '0 22px 60px rgba(11, 31, 58, 0.18)',
              opacity: questionEntrance,
              transform: `translateY(${(1 - questionEntrance) * 26}px)`,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                color: accentColor,
                fontSize: 24,
                fontWeight: 800,
                marginBottom: 24,
              }}
            >
              {hookSceneData.questionEyebrow}
            </div>
            <div
              style={{
                color: primaryColor,
                fontSize: 76,
                lineHeight: 1.22,
                fontWeight: 850,
              }}
            >
              {content.screenText}
            </div>
          </div>
        ) : null}
      </AbsoluteFill>

      <Subtitle
        text={
          questionVisible
            ? content.screenText
            : hookSceneData.openingSubtitle
        }
        accentColor={questionVisible ? accentColor : riskColor}
      />
    </BrandFrame>
  );
};
