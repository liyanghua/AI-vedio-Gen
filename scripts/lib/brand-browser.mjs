import path from 'node:path';

export const buildSingleProcessBrowserArgs = (args) =>
  args.includes('--single-process') ? args : [...args, '--single-process'];

export const wrapSingleProcessBrowserLaunch = ({browserExecutable, wrapperPath}) => ({
  executable: wrapperPath,
  environment: {REMOTION_REAL_BROWSER_EXECUTABLE: browserExecutable},
});

export const getBundledHeadlessShellPath = ({
  root,
  platform = process.platform,
  arch = process.arch,
}) => {
  if (platform !== 'darwin') return null;
  const remotionPlatform =
    arch === 'arm64' ? 'mac-arm64' : arch === 'x64' ? 'mac-x64' : null;
  if (!remotionPlatform) return null;

  return path.join(
    root,
    'node_modules',
    '.remotion',
    'chrome-headless-shell',
    remotionPlatform,
    `chrome-headless-shell-${remotionPlatform}`,
    'chrome-headless-shell',
  );
};
