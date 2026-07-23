import {describe, expect, it} from 'vitest';
import {
  createResearchFontFaceCss,
  getResearchFontFamily,
  loadResearchFont,
  researchFontConfig,
} from './font';
import {researchTheme} from './theme';

describe('ResearchVideo font boundary', () => {
  it('uses the bundled Noto Sans SC asset deterministically', () => {
    expect(researchFontConfig).toMatchObject({
      family: 'ResearchVideoCJK',
      fileName: 'NotoSansSC-VariableFont_wght.ttf',
      format: 'truetype',
    });
    expect(getResearchFontFamily()).toContain('ResearchVideoCJK');
    expect(researchTheme.fontFamily).toBe(getResearchFontFamily());
  });

  it('creates blocking font-face CSS for the bundled public asset', () => {
    expect(
      createResearchFontFaceCss('/fonts/NotoSansSC-VariableFont_wght.ttf'),
    ).toContain("font-display: block");
  });

  it('waits for the bundled family to load before rendering continues', async () => {
    const descriptors: string[] = [];
    await loadResearchFont({
      load: async (descriptor: string) => {
        descriptors.push(descriptor);
        return [];
      },
    });
    expect(descriptors).toEqual(["700 1em 'ResearchVideoCJK'"]);
  });
});
