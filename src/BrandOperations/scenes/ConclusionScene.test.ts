import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';
import {
  BRAND_OPERATIONS_CTA,
  brandOperationsSceneCopy,
  brandOperationsScenes,
} from '../content';
import {
  CONCLUSION_REFERENCE_DURATION,
  CONCLUSION_CONDITIONS,
  conclusionSceneData,
} from '../sceneData';
import {resolveSceneCue} from '../cues';
import {
  CTA_LAYOUT,
  CONCLUSION_SCENE_LAYOUT,
  ConclusionScene,
  getCtaTypography,
  getConclusionPresentationState,
} from './ConclusionScene';
import {brandOperationsTheme} from '../theme';
import {brandOperationsDefaults} from '../schema';

const {remotionState} = vi.hoisted(() => ({
  remotionState: {frame: 0},
}));

vi.mock('remotion', async (importOriginal) => {
  const original = await importOriginal<typeof import('remotion')>();
  return {
    ...original,
    getRemotionEnvironment: () => ({isStudio: false}),
    useCurrentFrame: () => remotionState.frame,
  };
});

describe('conclusion scene', () => {
  it('aggregates exactly five approved conditions into the partnership', () => {
    expect(CONCLUSION_CONDITIONS.map((condition) => condition.label)).toEqual([
      '真实经营数据',
      '品牌决策授权',
      '可验证反事实',
      '供应链协同',
      '增量利润利益共享',
    ]);
    expect(conclusionSceneData.destination).toBe('品牌经营共同体');
  });

  it('ends with the single approved CTA and no QR or URL copy', () => {
    expect(conclusionSceneData.cta).toBe(BRAND_OPERATIONS_CTA);
    expect(brandOperationsSceneCopy.S11.cta).toBe(BRAND_OPERATIONS_CTA);
    expect(JSON.stringify(brandOperationsSceneCopy.S11)).not.toMatch(
      /二维码|QR|https?:\/\//i,
    );
  });

  it('hides all prior messages when the CTA phase begins', () => {
    const ctaFrame = resolveSceneCue(
      conclusionSceneData.cues.cta,
      CONCLUSION_REFERENCE_DURATION,
    );
    expect(
      getConclusionPresentationState(ctaFrame - 1, CONCLUSION_REFERENCE_DURATION)
        .phase,
    ).not.toBe('cta');
    expect(
      getConclusionPresentationState(ctaFrame, CONCLUSION_REFERENCE_DURATION),
    ).toMatchObject({phase: 'cta', ctaOnly: true});
  });

  it('renders the public CTA prop on a literal CTA-only canvas', () => {
    const scene = brandOperationsScenes.find((item) => item.id === 'S11')!;
    const ctaFrame = resolveSceneCue(
      conclusionSceneData.cues.cta,
      CONCLUSION_REFERENCE_DURATION,
    );
    const publicCta = '获取自定义经营白皮书';
    remotionState.frame = ctaFrame;

    const markup = renderToStaticMarkup(
      createElement(ConclusionScene, {
        ...brandOperationsDefaults,
        cta: publicCta,
        content: scene,
        globalStartFrame: 0,
        durationInFrames: CONCLUSION_REFERENCE_DURATION,
      }),
    );

    expect(markup).toContain(publicCta);
    expect(markup).not.toContain(BRAND_OPERATIONS_CTA);
    expect(markup).not.toContain('S11');
    expect(markup).not.toContain(scene.title);
    expect(markup).not.toContain(conclusionSceneData.subtitles.conditions);
    expect(markup).not.toContain(conclusionSceneData.subtitles.destination);
  });

  it('fits inside the production safe area above centralized subtitles', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;
    expect(CONCLUSION_SCENE_LAYOUT.width).toBeLessThanOrEqual(safeWidth);
    expect(CONCLUSION_SCENE_LAYOUT.height).toBeLessThanOrEqual(
      safeHeight - CONCLUSION_SCENE_LAYOUT.subtitleClearance,
    );
  });

  it('fits the maximum 60-character Chinese CTA into two safe-area lines', () => {
    const maxCta = '品牌经营托管白皮书'.repeat(6) + '立即下载全文';
    expect([...maxCta]).toHaveLength(60);
    const typography = getCtaTypography(maxCta);
    const usableWidth = CTA_LAYOUT.width - CTA_LAYOUT.horizontalPadding * 2;
    const charactersPerLine = Math.floor(usableWidth / typography.fontSize);

    expect(CTA_LAYOUT.width).toBeLessThanOrEqual(
      1920 - brandOperationsTheme.safeArea.horizontal * 2,
    );
    expect(charactersPerLine * CTA_LAYOUT.maxLines).toBeGreaterThanOrEqual(60);
    expect(typography.maxHeight).toBe(
      typography.fontSize * typography.lineHeight * CTA_LAYOUT.maxLines,
    );
  });
});
