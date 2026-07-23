import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {
  ROADMAP_LAYOUT,
  Roadmap,
  getRoadmapPresentationState,
} from '../components/Roadmap';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {roadmapSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTimeline} from '../timeline';

export const RoadmapScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const state = getRoadmapPresentationState(frame, durationInFrames);
  const headingEnd = resolveSceneCue(
    roadmapSceneData.cues.headingEntranceEnd,
    durationInFrames,
  );
  const headingOpacity = interpolate(frame, [0, headingEnd], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const count = state.visibleStageIds.length;
  const subtitle =
    count >= 4
      ? roadmapSceneData.subtitles.system
      : count >= 3
        ? roadmapSceneData.subtitles.scale
        : count >= 2
          ? roadmapSceneData.subtitles.pilot
          : roadmapSceneData.subtitles.foundation;

  return (
    <BrandFrame
      sceneId={content.id}
      sceneTitle={content.title}
      globalStartFrame={globalStartFrame}
      sceneDurationInFrames={durationInFrames}
      totalDurationInFrames={brandOperationsTimeline.durationInFrames}
      primaryColor={primaryColor}
      accentColor={accentColor}
      missingAssets={roadmapSceneData.missingAssets}
    >
      <AbsoluteFill
        style={{
          padding: `${ROADMAP_LAYOUT.sceneTopPadding}px 34px ${ROADMAP_LAYOUT.subtitleClearance}px`,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            minHeight: ROADMAP_LAYOUT.headingHeight,
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            margin: `0 26px ${ROADMAP_LAYOUT.headingMarginBottom}px`,
            opacity: headingOpacity,
          }}
        >
          <div style={{color: primaryColor, fontSize: 46, fontWeight: 850}}>
            {roadmapSceneData.heading}
          </div>
          <div style={{color: accentColor, fontSize: 21, fontWeight: 850}}>
            {roadmapSceneData.eyebrow}
          </div>
        </div>
        <Roadmap
          frame={frame}
          durationInFrames={durationInFrames}
          primaryColor={primaryColor}
          accentColor={accentColor}
        />
      </AbsoluteFill>
      <Subtitle text={subtitle} accentColor={accentColor} />
    </BrandFrame>
  );
};
