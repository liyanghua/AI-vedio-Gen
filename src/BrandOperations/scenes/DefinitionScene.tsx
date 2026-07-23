import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {BrandFrame} from '../components/BrandFrame';
import {ResourceNetwork} from '../components/ResourceNetwork';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {definitionSceneData} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const DefinitionScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
  riskColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const definitionEntranceEndFrame = resolveSceneCue(
    definitionSceneData.cues.definitionEntranceEnd,
    durationInFrames,
  );
  const decisionSubtitleFrame = resolveSceneCue(
    definitionSceneData.cues.decisionSubtitle,
    durationInFrames,
  );
  const definitionOpacity = interpolate(
    frame,
    [0, definitionEntranceEndFrame],
    [0, 1],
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
      missingAssets={definitionSceneData.missingAssets}
    >
      <AbsoluteFill style={{padding: '40px 42px 178px', boxSizing: 'border-box'}}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 40,
            padding: '0 28px',
            opacity: definitionOpacity,
          }}
        >
          <div style={{color: primaryColor, fontSize: 48, fontWeight: 840}}>
            {definitionSceneData.heading}
          </div>
          <div
            style={{
              color: brandOperationsTheme.colors.muted,
              fontSize: 21,
              fontWeight: 650,
            }}
          >
            {definitionSceneData.formula}
          </div>
        </div>

        <div style={{marginTop: 8}}>
          <ResourceNetwork
            frame={frame}
            durationInFrames={durationInFrames}
            primaryColor={primaryColor}
            accentColor={accentColor}
            riskColor={riskColor}
          />
        </div>
      </AbsoluteFill>

      <Subtitle
        text={
          frame < decisionSubtitleFrame
            ? definitionSceneData.subtitles.setup
            : definitionSceneData.subtitles.decisions
        }
        accentColor={accentColor}
      />
    </BrandFrame>
  );
};
