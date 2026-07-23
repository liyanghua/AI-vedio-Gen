export const BRAND_RENDER_INPUT_PROPS = Object.freeze({
  narrationEnabled: true,
  musicEnabled: true,
  narrationVolume: 1,
  musicVolume: 1,
});

export const buildBrandRenderArgs = ({
  mode,
  outputPath,
  browserExecutable,
}) => {
  if (mode !== 'preview' && mode !== 'final') {
    throw new Error(`Unknown brand render mode: ${mode}`);
  }

  const args = [
    'render',
    'src/index.ts',
    'BrandOperationsWhitepaper',
    outputPath,
    '--codec=h264',
    '--audio-codec=aac',
    '--pixel-format=yuv420p',
    '--chrome-mode=headless-shell',
    mode === 'final' ? '--crf=18' : '--crf=28',
    `--props=${JSON.stringify(BRAND_RENDER_INPUT_PROPS)}`,
  ];
  if (mode === 'preview') args.push('--scale=0.5');
  if (browserExecutable) {
    args.push(`--browser-executable=${browserExecutable}`);
  }
  return args;
};
