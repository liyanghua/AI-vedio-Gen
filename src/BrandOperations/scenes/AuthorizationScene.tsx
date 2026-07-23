import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {
  AUTHORIZATION_LADDER_LAYOUT,
  AuthorizationLadder,
  getAuthorizationState,
} from '../components/AuthorizationLadder';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {authorizationSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const AuthorizationScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getAuthorizationState(frame, durationInFrames);
  const headingEntranceEndFrame = resolveSceneCue(
    authorizationSceneData.cues.headingEntranceEnd,
    durationInFrames,
  );
  const headingOpacity = interpolate(
    frame,
    [0, headingEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const subtitleAccent =
    state.phase === 'expanding'
      ? brandOperationsTheme.colors.positive
      : state.phase === 'contracting'
        ? riskColor
        : accentColor;

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={subtitleAccent}
      missingAssets={authorizationSceneData.missingAssets}
    >
      <AbsoluteFill
        style={{
          padding: `${AUTHORIZATION_LADDER_LAYOUT.sceneTopPadding}px 34px ${AUTHORIZATION_LADDER_LAYOUT.subtitleClearance}px`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            minHeight: AUTHORIZATION_LADDER_LAYOUT.headingHeight,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            margin: `0 26px ${AUTHORIZATION_LADDER_LAYOUT.headingMarginBottom}px`,
            opacity: headingOpacity,
          }}
        >
          <div style={{color: primaryColor, fontSize: 46, fontWeight: 850}}>
            {authorizationSceneData.heading}
          </div>
          <div
            style={{
              color: brandOperationsTheme.colors.muted,
              fontSize: 19,
              fontWeight: 750,
            }}
          >
            {authorizationSceneData.headingEyebrow}
          </div>
        </div>
        <AuthorizationLadder
          frame={frame}
          durationInFrames={durationInFrames}
          primaryColor={primaryColor}
          accentColor={accentColor}
          positiveColor={brandOperationsTheme.colors.positive}
          riskColor={riskColor}
        />
      </AbsoluteFill>
      <Subtitle
        text={authorizationSceneData.subtitles[state.phase]}
        accentColor={subtitleAccent}
      />
    </BrandFrame>
  );
};
