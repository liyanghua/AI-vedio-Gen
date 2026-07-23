import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access, mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {
  BRAND_RENDER_INPUT_PROPS,
  buildBrandRenderArgs,
} from './lib/brand-render.mjs';
import {getBundledHeadlessShellPath} from './lib/brand-browser.mjs';
import {validateBrandRenderProbe} from './lib/brand-postflight.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv.includes('--final') ? 'final' : 'preview';
const outputDir = path.join(root, 'outputs');
const outputPath = path.join(
  outputDir,
  mode === 'final'
    ? 'brand-operations-whitepaper-1080p.mp4'
    : 'brand-operations-whitepaper-preview.mp4',
);

const getBrowserLaunch = async () => {
  if (process.env.REMOTION_BROWSER_EXECUTABLE) {
    return {
      executable: process.env.REMOTION_BROWSER_EXECUTABLE,
      environment: {},
    };
  }

  const bundledHeadlessShell = getBundledHeadlessShellPath({root});
  const singleProcessWrapper = path.join(
    root,
    'scripts/remotion-browser-single-process.mjs',
  );
  if (bundledHeadlessShell) {
    try {
      await Promise.all([
        access(bundledHeadlessShell),
        access(singleProcessWrapper),
      ]);
      return {
        executable: singleProcessWrapper,
        environment: {
          REMOTION_REAL_BROWSER_EXECUTABLE: bundledHeadlessShell,
        },
      };
    } catch {
      // Fall through to a system browser or Remotion's browser download.
    }
  }

  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return {executable: candidate, environment: {}};
    } catch {
      // Continue to the next local candidate; Remotion may download its shell.
    }
  }
  return {executable: null, environment: {}};
};

const getRemotionCliEntry = () => {
  const packageJsonPath = require.resolve('@remotion/cli/package.json');
  return path.join(path.dirname(packageJsonPath), 'remotion-cli.js');
};

const probeRender = async (filePath) => {
  const {stdout} = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_streams',
    '-show_format',
    '-of',
    'json',
    filePath,
  ]);
  return JSON.parse(stdout);
};

const writePostflightArtifacts = async ({probe, expectedDurationSeconds}) => {
  const outputBuffer = await readFile(outputPath);
  const outputStat = await stat(outputPath);
  const inputLedgerPaths = [
    'public/brand-operations/audio/narration/metadata.json',
    'public/brand-operations/audio/music/metadata.json',
    'public/brand-operations/assets.json',
  ];
  const inputLedgers = await Promise.all(
    inputLedgerPaths.map(async (relativePath) => {
      const buffer = await readFile(path.join(root, relativePath));
      return {
        file: relativePath,
        sha256: createHash('sha256').update(buffer).digest('hex'),
      };
    }),
  );
  const ledgerPath = path.join(outputDir, 'brand-operations-assets.json');
  let ledger = {schemaVersion: 1, renders: []};
  try {
    ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  } catch {
    // Start a new output ledger after the first successful render.
  }
  const entry = {
    mode,
    file: path.basename(outputPath),
    bytes: outputStat.size,
    sha256: createHash('sha256').update(outputBuffer).digest('hex'),
    renderedAt: new Date().toISOString(),
    inputProps: BRAND_RENDER_INPUT_PROPS,
    expectedDurationSeconds,
    inputLedgers,
    probe,
  };
  ledger.renders = (ledger.renders ?? []).filter((render) => render.mode !== mode);
  ledger.renders.push(entry);
  await writeFile(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`);

  const qcPath = path.join(outputDir, 'brand-operations-qc.md');
  await writeFile(
    qcPath,
    [
      '# 品牌经营托管白皮书视频 QC',
      '',
      `- 自动检查时间：${entry.renderedAt}`,
      `- 输出模式：${mode}`,
      `- 文件：${entry.file}`,
      `- 时长目标：${expectedDurationSeconds.toFixed(3)} 秒`,
      '- 视频：H264，约 30fps',
      '- 音频：AAC，旁白与程序化音乐已启用',
      '- 资产检查：通过',
      '- 媒体 postflight：通过',
      '- AI 配音披露：本视频旁白由人工智能语音模型生成。',
      '- 待用户完成：发布前理解测试与最终主观视听验收。',
      '',
    ].join('\n'),
  );
};

const run = async () => {
  await execFileAsync(process.execPath, [
    path.join(root, 'scripts/check-brand-operations-assets.mjs'),
  ]);
  await mkdir(outputDir, {recursive: true});

  const browserLaunch = await getBrowserLaunch();
  const args = buildBrandRenderArgs({
    mode,
    outputPath,
    browserExecutable: browserLaunch.executable,
  });

  const child = execFile(process.execPath, [getRemotionCliEntry(), ...args], {
    cwd: root,
    env: {...process.env, ...browserLaunch.environment},
  });
  child.stdout?.pipe(process.stdout);
  child.stderr?.pipe(process.stderr);
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  if (exitCode !== 0) throw new Error(`Remotion render exited with code ${exitCode}.`);

  const metadata = JSON.parse(
    await readFile(
      path.join(root, 'public/brand-operations/audio/narration/metadata.json'),
      'utf8',
    ),
  );
  const expectedDurationSeconds =
    metadata.timeline.compositionDurationInFrames / metadata.timeline.fps;
  const probe = await probeRender(outputPath);
  const issues = validateBrandRenderProbe({probe, mode, expectedDurationSeconds});
  if (issues.length > 0) {
    throw new Error(`Render postflight failed:\n- ${issues.join('\n- ')}`);
  }
  await writePostflightArtifacts({probe, expectedDurationSeconds});
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
