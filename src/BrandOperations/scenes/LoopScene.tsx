import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {OperatingLoop, OPERATING_LOOP_LAYOUT, getOperatingLoopState} from '../components/OperatingLoop';
import {Subtitle} from '../components/Subtitle';
import {loopSceneData} from '../sceneData';
import {resolveSceneCue} from '../cues';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const LoopScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getOperatingLoopState(frame, durationInFrames);
  const headingEntranceEndFrame = resolveSceneCue(
    loopSceneData.cues.headingEntranceEnd,
    durationInFrames,
  );
  const headingOpacity = interpolate(
    frame,
    [0, headingEntranceEndFrame],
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
      missingAssets={loopSceneData.missingAssets}
    >
      <AbsoluteFill style={{padding: `${OPERATING_LOOP_LAYOUT.sceneTopPadding}px 38px ${OPERATING_LOOP_LAYOUT.subtitleClearance}px`, boxSizing: 'border-box'}}>
        <div
          style={{
            color: primaryColor,
            fontSize: 47,
            fontWeight: 850,
            margin: `0 22px ${OPERATING_LOOP_LAYOUT.headingMarginBottom}px`,
            opacity: headingOpacity,
            minHeight: OPERATING_LOOP_LAYOUT.headingHeight,
          }}
        >
          {loopSceneData.heading}
        </div>
        <OperatingLoop
          frame={frame}
          durationInFrames={durationInFrames}
          accentColor={accentColor}
          primaryColor={primaryColor}
        />
      </AbsoluteFill>
      <Subtitle
        text={
          state.feedbackVisible
            ? loopSceneData.subtitles.feedback
            : loopSceneData.subtitles.cycle
        }
        accentColor={
          state.feedbackVisible
            ? brandOperationsTheme.colors.positive
            : accentColor
        }
      />
    </BrandFrame>
  );
};
