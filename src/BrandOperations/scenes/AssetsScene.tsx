import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {AssetCard, ASSET_GRID_LAYOUT} from '../components/AssetCard';
import {BrandFrame} from '../components/BrandFrame';
import {Subtitle} from '../components/Subtitle';
import {resolveSceneCue} from '../cues';
import {assetsSceneData, OPERATING_ASSETS} from '../sceneData';
import type {BrandOperationsSceneProps} from '../sceneTypes';
import {brandOperationsTheme} from '../theme';
import {brandOperationsTimeline} from '../timeline';

export const AssetsScene = ({
  content,
  globalStartFrame,
  durationInFrames,
  primaryColor,
  accentColor,
}: BrandOperationsSceneProps) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const channelRevealFrame = resolveSceneCue(
    assetsSceneData.cues.channelReveal,
    durationInFrames,
  );
  const channelEntranceEndFrame = resolveSceneCue(
    assetsSceneData.cues.channelEntranceEnd,
    durationInFrames,
  );
  const channelProgress = interpolate(
    frame,
    [channelRevealFrame, channelEntranceEndFrame],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const headingEntranceEndFrame = resolveSceneCue(
    assetsSceneData.cues.headingEntranceEnd,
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
      missingAssets={assetsSceneData.missingAssets}
    >
      <AbsoluteFill style={{padding: '42px 42px 178px', boxSizing: 'border-box'}}>
        <div
          style={{
            color: primaryColor,
            fontSize: 48,
            fontWeight: 850,
            marginBottom: 28,
            opacity: headingOpacity,
          }}
        >
          {assetsSceneData.heading}
        </div>
        <div style={{display: 'flex', gap: ASSET_GRID_LAYOUT.gap}}>
          <div
            style={{
              width: ASSET_GRID_LAYOUT.gridWidth,
              minHeight: ASSET_GRID_LAYOUT.gridHeight,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 20,
            }}
          >
            {OPERATING_ASSETS.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                frame={frame}
                durationInFrames={durationInFrames}
                fps={fps}
                eyebrow={assetsSceneData.assetEyebrow}
              />
            ))}
          </div>
          <div
            style={{
              width: ASSET_GRID_LAYOUT.channelWidth,
              minHeight: ASSET_GRID_LAYOUT.gridHeight,
              padding: '34px 30px',
              boxSizing: 'border-box',
              border: `3px dashed ${accentColor}`,
              borderRadius: 6,
              backgroundColor: 'rgba(255, 255, 255, 0.7)',
              opacity: channelProgress,
              transform: `translateX(${(1 - channelProgress) * 28}px)`,
            }}
          >
            <div
              style={{
                color: brandOperationsTheme.colors.muted,
                fontSize: 19,
                fontWeight: 750,
                marginBottom: 14,
              }}
            >
              {assetsSceneData.channel.role}
            </div>
            <div style={{color: accentColor, fontSize: 46, fontWeight: 900}}>
              {assetsSceneData.channel.label}
            </div>
            <div
              style={{
                height: 2,
                backgroundColor: brandOperationsTheme.colors.line,
                margin: '28px 0',
              }}
            />
            {assetsSceneData.channel.examples.map((example) => (
              <div
                key={example}
                style={{
                  padding: '16px 18px',
                  marginBottom: 14,
                  border: `2px solid ${brandOperationsTheme.colors.line}`,
                  borderRadius: 5,
                  color: primaryColor,
                  backgroundColor: brandOperationsTheme.colors.white,
                  fontSize: 22,
                  fontWeight: 750,
                }}
              >
                {example}
              </div>
            ))}
            <div
              style={{
                color: accentColor,
                fontSize: 20,
                fontWeight: 750,
                lineHeight: 1.45,
                marginTop: 26,
              }}
            >
              {assetsSceneData.centerStatement}
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <Subtitle
        text={
          frame >= channelRevealFrame
            ? assetsSceneData.subtitles.channel
            : assetsSceneData.subtitles.assets
        }
        accentColor={accentColor}
      />
    </BrandFrame>
  );
};
