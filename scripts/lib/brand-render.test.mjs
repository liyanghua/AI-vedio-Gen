import {describe, expect, it} from 'vitest';
import {
  BRAND_RENDER_INPUT_PROPS,
  buildBrandRenderArgs,
} from './brand-render.mjs';

describe('brand render arguments', () => {
  it.each(['preview', 'final'])(
    'explicitly enables narration and music for %s renders',
    (mode) => {
      const args = buildBrandRenderArgs({
        mode,
        outputPath: `/tmp/${mode}.mp4`,
        browserExecutable: null,
      });

      expect(BRAND_RENDER_INPUT_PROPS).toEqual({
        narrationEnabled: true,
        musicEnabled: true,
        narrationVolume: 1,
        musicVolume: 1,
      });
      expect(args).toContain(
        `--props=${JSON.stringify(BRAND_RENDER_INPUT_PROPS)}`,
      );
      expect(args).toContain('--chrome-mode=headless-shell');
    },
  );
});
