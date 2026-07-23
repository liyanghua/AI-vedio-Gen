# Chinese font asset

The repository does not bundle or copy a proprietary system font.

The OFL-licensed **Noto Sans SC** variable font is bundled here for
deterministic Chinese rendering:

`NotoSansSC-VariableFont_wght.ttf`

`brandFontConfig.bundledAsset` in `src/BrandOperations/font.tsx` is configured as:

```ts
{
  family: 'BrandOperationsCJK',
  fileName: 'NotoSansSC-VariableFont_wght.ttf',
  format: 'truetype',
}
```

The matching `OFL.txt` license is kept beside the font asset.
