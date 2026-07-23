import {staticFile} from 'remotion';

export type BundledBrandFontAsset = {
  family: string;
  fileName: string;
  format: 'truetype' | 'woff2';
};

export const brandFontConfig = {
  recommendedFamily: 'Noto Sans SC',
  recommendedFileName: 'NotoSansSC-VariableFont_wght.ttf',
  bundledAsset: {
    family: 'BrandOperationsCJK',
    fileName: 'NotoSansSC-VariableFont_wght.ttf',
    format: 'truetype',
  } as BundledBrandFontAsset | null,
  fallbackFamily:
    '"Noto Sans CJK SC", "Microsoft YaHei", Arial, sans-serif',
} as const;

type FontFaceInput = {
  family: string;
  source: string;
  format?: BundledBrandFontAsset['format'];
};

export const createBrandFontFaceCss = ({
  family,
  source,
  format = 'truetype',
}: FontFaceInput) =>
  `@font-face { font-family: '${family}'; src: url('${source}') format('${format}'); font-style: normal; font-weight: 100 900; font-display: block; }`;

export const getBrandFontFamily = () => {
  const asset = brandFontConfig.bundledAsset;
  return asset
    ? `'${asset.family}', ${brandFontConfig.fallbackFamily}`
    : brandFontConfig.fallbackFamily;
};

export const BrandFontLoader = () => {
  const asset = brandFontConfig.bundledAsset;

  if (asset === null) {
    return null;
  }

  const source = staticFile(`fonts/${asset.fileName}`);
  return (
    <style>
      {createBrandFontFaceCss({
        family: asset.family,
        source,
        format: asset.format,
      })}
    </style>
  );
};
