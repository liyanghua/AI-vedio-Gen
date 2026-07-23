import {describe, expect, it} from 'vitest';
import {
  buildVisualAudit,
  compileAnchorVisualStyleCss,
  evaluateAnchorContrast,
  resolveAnchorVisualStyle,
  resolveSceneSurfaceMode,
} from './visual-style';

describe('visual style resolution', () => {
  it('resolves auto text on immersive images to a readable dark scrim treatment', () => {
    const resolved = resolveAnchorVisualStyle({textTone: 'auto'}, {immersive: true, role: 'body'});
    expect(resolved).toMatchObject({color: '#FFFFFF'});
    expect(String(resolved.backgroundColor)).toContain('0.72');
    expect(evaluateAnchorContrast({textTone: 'auto'}, {immersive: true, role: 'body'})).toMatchObject({status: 'passed'});
  });

  it('blocks explicit white text without a backdrop on an unknown image background', () => {
    expect(evaluateAnchorContrast({textTone: 'white', backdrop: 'none'}, {immersive: true, role: 'body'})).toMatchObject({status: 'blocked', minimum: 4.5});
  });

  it('uses the lower 3:1 threshold for large titles', () => {
    expect(evaluateAnchorContrast({textTone: 'white', backdrop: 'scrim-dark', scrimOpacity: 0.45}, {immersive: true, role: 'title'})).toMatchObject({minimum: 3, status: 'passed'});
  });

  it('treats a generated-image fallback as a light surface', () => {
    expect(resolveSceneSurfaceMode({visualStrategy: 'generated-image'})).toBe('light-surface');
    expect(resolveSceneSurfaceMode({visualStrategy: 'generated-image', imageAsset: 'images/beat.png'})).toBe('image');
    expect(resolveSceneSurfaceMode({visualStrategy: 'generated-image', imageAsset: 'images/beat.png', imageFailed: true})).toBe('light-surface');
    expect(resolveAnchorVisualStyle({textTone: 'auto'}, {surfaceMode: 'light-surface', role: 'body'})).toMatchObject({color: '#102A43'});
  });

  it('compiles bounded styles for arbitrary HTML and SVG semantic anchors', () => {
    const css = compileAnchorVisualStyleCss({
      message: {textTone: 'ink', emphasis: 'strong'},
      'node-agent': {textTone: 'white', backdrop: 'scrim-dark'},
    }, {surfaceMode: 'light-surface'});
    expect(css).toContain('[data-director-anchor="message"]');
    expect(css).toContain('[data-director-anchor="node-agent"] text');
    expect(css).toContain('fill:#FFFFFF!important');
  });

  it('builds a per-anchor visual audit from actual image availability', () => {
    const audit = buildVisualAudit({
      renderHash: 'a'.repeat(64),
      beats: [{id: 'b01_gap', visualStrategy: 'generated-image', anchors: ['title', 'message'], qaFrames: [12, 24]}],
      scenes: [{id: 'b01_gap'}],
      overrides: null,
    });
    expect(audit.beats[0]).toMatchObject({beatId: 'b01_gap', surfaceMode: 'light-surface', labelStatus: 'passed'});
    expect(audit.beats[0]?.anchors).toEqual(expect.arrayContaining([
      expect.objectContaining({anchorId: 'title', status: 'passed', qaFrame: 12}),
      expect.objectContaining({anchorId: 'message', status: 'passed', qaFrame: 12}),
    ]));
  });
});
