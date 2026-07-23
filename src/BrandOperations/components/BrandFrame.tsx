import type {ReactNode} from 'react';
import {
  AbsoluteFill,
  getRemotionEnvironment,
  interpolate,
  useCurrentFrame,
} from 'remotion';
import type {BrandOperationsSceneId} from '../content';
import {BrandFontLoader} from '../font';
import {brandOperationsTheme} from '../theme';

type BrandFrameProps = {
  sceneId: BrandOperationsSceneId;
  sceneTitle: string;
  globalStartFrame: number;
  sceneDurationInFrames: number;
  totalDurationInFrames: number;
  primaryColor: string;
  accentColor: string;
  missingAssets?: readonly string[];
  children: ReactNode;
};

export const BrandFrame = ({
  sceneId,
  sceneTitle,
  globalStartFrame,
  sceneDurationInFrames,
  totalDurationInFrames,
  primaryColor,
  accentColor,
  missingAssets = [],
  children,
}: BrandFrameProps) => {
  const frame = useCurrentFrame();
  const sceneProgress = interpolate(
    frame,
    [0, Math.max(1, sceneDurationInFrames - 1)],
    [0, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const globalProgress = Math.min(
    1,
    (globalStartFrame + frame) / totalDurationInFrames,
  );
  const {isStudio} = getRemotionEnvironment();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: brandOperationsTheme.colors.surface,
        color: primaryColor,
        fontFamily: brandOperationsTheme.fonts.sans,
      }}
    >
      <BrandFontLoader />
      <div
        style={{
          position: 'absolute',
          inset: `${brandOperationsTheme.safeArea.top}px ${brandOperationsTheme.safeArea.horizontal}px ${brandOperationsTheme.safeArea.bottom}px`,
          borderTop: `2px solid ${brandOperationsTheme.colors.line}`,
        }}
      >
        {children}
      </div>

      <div
        style={{
          position: 'absolute',
          top: 30,
          left: brandOperationsTheme.safeArea.horizontal,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          fontSize: 24,
          fontWeight: 700,
        }}
      >
        <span style={{color: accentColor}}>{sceneId}</span>
        <span>{sceneTitle}</span>
        <span style={{color: brandOperationsTheme.colors.muted, fontWeight: 500}}>
          {Math.round(sceneProgress * 100)}%
        </span>
      </div>

      {isStudio && missingAssets.length > 0 ? (
        <div
          style={{
            position: 'absolute',
            top: 24,
            right: brandOperationsTheme.safeArea.horizontal,
            padding: '9px 14px',
            border: `2px solid ${brandOperationsTheme.colors.risk}`,
            borderRadius: 5,
            color: brandOperationsTheme.colors.ink,
            backgroundColor: brandOperationsTheme.colors.white,
            fontSize: 19,
            fontWeight: 600,
          }}
        >
          待接入资产：{missingAssets.join('、')}
        </div>
      ) : null}

      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 12,
          backgroundColor: brandOperationsTheme.colors.line,
        }}
      >
        <div
          style={{
            width: `${globalProgress * 100}%`,
            height: '100%',
            backgroundColor: accentColor,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
