import {describe, expect, it} from 'vitest';
import {
  brandFontConfig,
  createBrandFontFaceCss,
  getBrandFontFamily,
} from './font';

describe('brand font boundary', () => {
  it('uses the bundled license-safe CJK font instead of a system-only font', () => {
    expect(brandFontConfig.bundledAsset).toMatchObject({
      family: 'BrandOperationsCJK',
      fileName: 'NotoSansSC-VariableFont_wght.ttf',
      format: 'truetype',
    });
    expect(brandFontConfig.recommendedFamily).toBe('Noto Sans SC');
    expect(getBrandFontFamily()).toContain('BrandOperationsCJK');
    expect(getBrandFontFamily()).not.toContain('PingFang');
  });

  it('creates deterministic font-face CSS when a licensed asset is supplied', () => {
    expect(
      createBrandFontFaceCss({
        family: 'BrandOperationsCJK',
        source: '/fonts/NotoSansSC-VariableFont_wght.ttf',
      }),
    ).toContain("url('/fonts/NotoSansSC-VariableFont_wght.ttf')");
  });
});
