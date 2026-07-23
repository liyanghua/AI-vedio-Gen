import {interpolate, spring} from 'remotion';
import {resolveSceneCue, scaleFrameToReference} from '../cues';
import {
  ASSETS_REFERENCE_DURATION,
  OPERATING_ASSETS,
  type OperatingAssetData,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';

export const ASSET_GRID_LAYOUT = {
  gridWidth: 1160,
  gridHeight: 580,
  channelWidth: 360,
  gap: 44,
} as const;

export const getVisibleOperatingAssets = (
  frame: number,
  durationInFrames: number,
) =>
  OPERATING_ASSETS.filter(
    (asset) => frame >= resolveSceneCue(asset.revealAtRatio, durationInFrames),
  );

type AssetCardProps = {
  asset: OperatingAssetData;
  frame: number;
  durationInFrames: number;
  fps: number;
  eyebrow: string;
};

export const AssetCard = ({
  asset,
  frame,
  durationInFrames,
  fps,
  eyebrow,
}: AssetCardProps) => {
  const designFrame = scaleFrameToReference(
    frame,
    durationInFrames,
    ASSETS_REFERENCE_DURATION,
  );
  const revealFrame = resolveSceneCue(
    asset.revealAtRatio,
    ASSETS_REFERENCE_DURATION,
  );
  const entrance = spring({
    frame: designFrame - revealFrame,
    fps,
    config: {damping: 18, stiffness: 135, mass: 0.75},
  });
  const light = interpolate(designFrame, [revealFrame, revealFrame + 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        minHeight: 238,
        padding: '24px 26px',
        boxSizing: 'border-box',
        border: `2px solid ${light > 0.4 ? asset.color : brandOperationsTheme.colors.line}`,
        borderTop: `7px solid ${asset.color}`,
        borderRadius: 6,
        backgroundColor: brandOperationsTheme.colors.white,
        boxShadow: `0 16px 38px rgba(11, 31, 58, ${0.04 + light * 0.09})`,
        opacity: entrance,
        transform: `translateY(${(1 - entrance) * 26}px)`,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 18,
        }}
      >
        <span
          style={{
            color: brandOperationsTheme.colors.muted,
            fontSize: 17,
            fontWeight: 750,
          }}
        >
          {eyebrow}
        </span>
        <span style={{color: asset.color, fontSize: 19, fontWeight: 850}}>
          {asset.sequence}
        </span>
      </div>
      <div
        style={{
          color: brandOperationsTheme.colors.deepBlue,
          fontSize: 37,
          fontWeight: 850,
          marginBottom: 14,
        }}
      >
        {asset.label}
      </div>
      <div
        style={{
          color: brandOperationsTheme.colors.muted,
          fontSize: 21,
          fontWeight: 650,
          lineHeight: 1.45,
        }}
      >
        {asset.description}
      </div>
    </div>
  );
};
