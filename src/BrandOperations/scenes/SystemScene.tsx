import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle} from '../components/Subtitle';
import {
  SYSTEM_LAYERS_LAYOUT,
  SystemLayers,
  getSystemLayerState,
} from '../components/SystemLayers';
import {resolveSceneCue} from '../cues';
import {systemSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTimeline} from '../timeline';

export const SystemScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getSystemLayerState(frame, durationInFrames);
  const headingEntranceEndFrame = resolveSceneCue(
    systemSceneData.cues.headingEntranceEnd,
    durationInFrames,
  );
  const headingOpacity = interpolate(
    frame,
    [0, headingEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const subtitleText = state.decisionFlowVisible
    ? systemSceneData.subtitles.decisions
    : state.dataFlowVisible
      ? systemSceneData.subtitles.models
      : systemSceneData.subtitles.foundation;

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={accentColor}
      missingAssets={systemSceneData.missingAssets}
    >
      <AbsoluteFill
        style={{
          padding: `${SYSTEM_LAYERS_LAYOUT.sceneTopPadding}px 34px ${SYSTEM_LAYERS_LAYOUT.subtitleClearance}px`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            minHeight: SYSTEM_LAYERS_LAYOUT.headingHeight,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            margin: `0 26px ${SYSTEM_LAYERS_LAYOUT.headingMarginBottom}px`,
            opacity: headingOpacity,
          }}
        >
          <div style={{color: primaryColor, fontSize: 46, fontWeight: 850}}>
            {systemSceneData.heading}
          </div>
          <div
            style={{color: accentColor, fontSize: 21, fontWeight: 850}}
          >
            {systemSceneData.headingEyebrow}
          </div>
        </div>
        <SystemLayers
          frame={frame}
          durationInFrames={durationInFrames}
          primaryColor={primaryColor}
          accentColor={accentColor}
        />
      </AbsoluteFill>
      <Subtitle text={subtitleText} accentColor={accentColor} />
    </BrandFrame>
  );
};
