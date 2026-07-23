import {useState, type CSSProperties, type ReactNode} from 'react';
import {AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import type {SceneSpec} from './schema';
import {formatClaimReferences, getSceneImageLayout, getSceneTitleLayout} from './layout';
import {researchTheme} from './theme';
import {compileAnchorVisualStyleCss, resolveAnchorVisualStyle, resolveSceneSurfaceMode} from './visual-style';

export const enter = (frame: number, delay = 0) =>
  interpolate(frame, [delay, delay + 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

export const panelStyle: CSSProperties = {
  border: `2px solid ${researchTheme.colors.line}`,
  borderRadius: 6,
  backgroundColor: researchTheme.colors.white,
  boxSizing: 'border-box',
};

export const Panel = ({children, style, anchor}: {children: ReactNode; style?: CSSProperties; anchor?: string}) => (
  <div data-director-anchor={anchor} style={{...panelStyle, ...style}}>{children}</div>
);

export const Label = ({children}: {children: ReactNode}) => (
  <div
    style={{
      color: researchTheme.colors.blue,
      fontSize: 22,
      fontWeight: 750,
      lineHeight: 1.2,
    }}
  >
    {children}
  </div>
);

export const getVisibleSceneLabel = (scene: SceneSpec) =>
  scene.visualBeat?.chapterTitle ?? scene.visualBeat?.displayTitle ?? scene.title;

export const SceneFrame = ({scene, children}: {scene: SceneSpec; children: ReactNode}) => {
  const frame = useCurrentFrame();
  const [imageFailed, setImageFailed] = useState(false);
  const opacity = enter(frame);
  const titleLayout = getSceneTitleLayout(scene.title);
  const imageLayout = getSceneImageLayout(scene.visualBeat?.visualStrategy);
  const surfaceMode = resolveSceneSurfaceMode({
    visualStrategy: scene.visualBeat?.visualStrategy,
    imageAsset: scene.imageAsset,
    imageFailed,
  });
  const immersiveImage = surfaceMode === 'image';
  const titleTreatment = resolveAnchorVisualStyle(scene.visualStyle?.title ?? {textTone: 'auto'}, {surfaceMode, role: 'body'});
  const primaryTreatment = resolveAnchorVisualStyle(scene.visualStyle?.['primary-value'] ?? {textTone: 'auto'}, {surfaceMode, role: 'title'});
  const anchorStyles = compileAnchorVisualStyleCss(scene.visualStyle, {surfaceMode});
  const primaryScale = scene.visualStyle?.['primary-value']?.textScale ?? 1;

  return (
    <AbsoluteFill
      data-surface-mode={surfaceMode}
      style={{
        backgroundColor: researchTheme.colors.surface,
        color: researchTheme.colors.ink,
        fontFamily: researchTheme.fontFamily,
      }}
    >
      {anchorStyles ? <style>{anchorStyles}</style> : null}
      <div
        data-director-anchor="title"
        style={{
          position: 'absolute',
          top: 42,
          left: 92,
          right: 92,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `2px solid ${researchTheme.colors.line}`,
          paddingBottom: 18,
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 18}}>
          <div style={{width: 42, height: 8, backgroundColor: researchTheme.colors.brightBlue}} />
          <span style={{fontSize: 24, fontWeight: 750}}>{getVisibleSceneLabel(scene)}</span>
        </div>
        <span
          style={{
            maxWidth: 620,
            flexShrink: 0,
            overflow: 'hidden',
            color: titleTreatment.color,
            backgroundColor: titleTreatment.backgroundColor,
            padding: titleTreatment.backgroundColor ? '6px 10px' : undefined,
            borderRadius: titleTreatment.backgroundColor ? 4 : undefined,
            fontSize: 20,
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {formatClaimReferences(scene.sourceClaimIds)}
        </span>
      </div>

      {scene.imageAsset && !imageFailed ? (
        <>
          <Img src={staticFile(scene.imageAsset)} onError={() => setImageFailed(true)} style={{position: 'absolute', ...imageLayout, objectFit: 'cover'}} />
          {immersiveImage ? <AbsoluteFill style={{background: 'linear-gradient(90deg, rgba(10,24,34,0.84) 0%, rgba(10,24,34,0.5) 58%, rgba(10,24,34,0.18) 100%)'}} /> : null}
        </>
      ) : null}

      <div
        data-director-anchor="primary-value"
        style={{
          position: 'absolute',
          top: 132,
          left: 92,
          right: 92,
          opacity,
          transform: `translateY(${(1 - opacity) * 20}px)`,
          ...primaryTreatment,
        }}
      >
        <h1
          style={{
            margin: 0,
            maxWidth: 1500,
            fontSize: titleLayout.fontSize * primaryScale,
            lineHeight: titleLayout.lineHeight,
            fontWeight: 780,
            maxHeight:
              titleLayout.fontSize *
              titleLayout.lineHeight *
              titleLayout.maxLines,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: titleLayout.maxLines,
          }}
        >
          {scene.title}
        </h1>
      </div>

      <div
        style={{
          position: 'absolute',
          top: 255,
          left: 92,
          right: 92,
          bottom: 190,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

export const ValueText = ({value, unit}: {value: number; unit?: string}) => (
  <span style={{fontVariantNumeric: 'tabular-nums'}}>
    {new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2}).format(value)}
    {unit ? <span style={{fontSize: '0.5em', marginLeft: 8}}>{unit}</span> : null}
  </span>
);
