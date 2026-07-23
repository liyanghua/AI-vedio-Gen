import {describe, expect, it} from 'vitest';

describe('single-process browser wrapper', () => {
  it('adds the macOS sandbox workaround exactly once', async () => {
    const browserModule = await import('./brand-browser.mjs').catch(() => null);

    expect(browserModule, 'brand-browser.mjs should exist').not.toBeNull();
    if (!browserModule) return;

    expect(
      browserModule.buildSingleProcessBrowserArgs([
        '--headless=old',
        '--remote-debugging-port=0',
      ]),
    ).toEqual([
      '--headless=old',
      '--remote-debugging-port=0',
      '--single-process',
    ]);
    expect(
      browserModule.buildSingleProcessBrowserArgs([
        '--headless=old',
        '--single-process',
      ]),
    ).toEqual(['--headless=old', '--single-process']);

    expect(
      browserModule.getBundledHeadlessShellPath({
        root: '/project',
        platform: 'darwin',
        arch: 'arm64',
      }),
    ).toBe(
      '/project/node_modules/.remotion/chrome-headless-shell/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell',
    );
    expect(browserModule.wrapSingleProcessBrowserLaunch({
      browserExecutable: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      wrapperPath: '/project/scripts/remotion-browser-single-process.mjs',
    })).toEqual({
      executable: '/project/scripts/remotion-browser-single-process.mjs',
      environment: {REMOTION_REAL_BROWSER_EXECUTABLE: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'},
    });
  });
});
