import {execFile} from 'node:child_process';
import {access, mkdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {getBundledHeadlessShellPath, wrapSingleProcessBrowserLaunch} from './lib/brand-browser.mjs';
import {measureIntegratedLoudness} from './lib/brand-ambient.mjs';
import {readJson, sha256Buffer, sha256Json, writeJsonAtomic} from './lib/research-video-files.mjs';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {advanceProjectState, recordProjectFailure, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {createRenderProgressTracker, determineRenderTransitions, parseBlankFrameReport, parseBlackFrameReport, validateResearchRenderProbe, buildBeatReviewSamples, classifyFramePixelChange, mapRenderStageProgress, measureFramePixelChange, renderBeatContactSheet, renderMediaStage, buildStepProgress} from './lib/research-video-render.mjs';
import {applyTechnicalMediaQuality} from './lib/research-video-quality.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valueAfter = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] ?? null;
};

const getBrowserLaunch = async () => {
  const bundled = getBundledHeadlessShellPath({root});
  const wrapper = path.join(root, 'scripts/remotion-browser-single-process.mjs');
  const wrapperAvailable = await access(wrapper).then(() => true).catch(() => false);
  const launch = (browserExecutable) => wrapperAvailable
    ? wrapSingleProcessBrowserLaunch({browserExecutable, wrapperPath: wrapper})
    : {executable: browserExecutable, environment: {}};
  if (process.env.REMOTION_BROWSER_EXECUTABLE) {
    return launch(process.env.REMOTION_BROWSER_EXECUTABLE);
  }
  if (bundled) {
    try {
      await access(bundled);
      return launch(bundled);
    } catch { /* Fall through to a system browser. */ }
  }
  for (const candidate of [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ]) {
    try { await access(candidate); return launch(candidate); } catch { /* Continue. */ }
  }
  return {executable: null, environment: {}};
};

const emitProgress = (payload) => process.stdout.write(`RV_RUN_PROGRESS ${JSON.stringify(payload)}\n`);

const runRemotion = async ({mode, outputPath, props, publicDir, browser}) => {
  const tracker = createRenderProgressTracker();
  const report = (input) => {
    const progress = tracker.update({...input, percent: mapRenderStageProgress(input)});
    if (progress) emitProgress(progress);
  };
  const previousEnvironment = new Map();
  for (const [key, value] of Object.entries(browser.environment)) {
    previousEnvironment.set(key, process.env[key]);
    process.env[key] = value;
  }
  let serveUrl;
  try {
    serveUrl = await bundle({
      entryPoint: path.join(root, 'src/index.ts'),
      publicDir,
      onProgress: (value) => report({stage: 'bundling', completed: value, total: 100, unit: 'percent'}),
    });
    const common = {
      serveUrl,
      id: 'ResearchVideo',
      inputProps: props,
      browserExecutable: browser.executable ?? undefined,
      chromeMode: 'headless-shell',
      logLevel: 'error',
    };
    const composition = await selectComposition(common);
    await renderMedia({
      ...common,
      composition,
      codec: 'h264',
      audioCodec: 'aac',
      pixelFormat: 'yuv420p',
      crf: mode === 'final' ? 18 : 28,
      scale: mode === 'preview' ? 0.5 : 1,
      outputLocation: outputPath,
      overwrite: true,
      onProgress: (value) => {
        const stage = renderMediaStage(value);
        const encoding = stage === 'encoding';
        report({
          stage,
          completed: encoding ? value.encodedFrames : value.renderedFrames,
          total: composition.durationInFrames,
          unit: 'frames',
        });
      },
    });
  } finally {
    if (serveUrl && path.isAbsolute(serveUrl)) await rm(serveUrl, {recursive: true, force: true});
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const probeMedia = async (filePath) => {
  const {stdout} = await execFileAsync('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', filePath,
  ]);
  return JSON.parse(stdout);
};

const inspectBlackFrames = async (filePath) => {
  try {
    const {stderr} = await execFileAsync('ffmpeg', [
      '-hide_banner', '-nostats', '-i', filePath,
      '-vf', 'blackdetect=d=0.1:pix_th=0.02', '-an', '-f', 'null', '-',
    ], {maxBuffer: 16 * 1024 * 1024});
    return parseBlackFrameReport(stderr);
  } catch (error) {
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : '';
    if (stderr.includes('black_start:')) return parseBlackFrameReport(stderr);
    throw error;
  }
};

const inspectBlankFrames = async (filePath, durationSeconds) => {
  const interval = Math.max(1, durationSeconds / 12);
  const metadataPath = `/private/tmp/research-video-signalstats-${process.pid}-${Date.now()}.txt`;
  try {
    await execFileAsync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', filePath,
      '-vf', `fps=1/${interval},signalstats,metadata=print:file=${metadataPath}`,
      '-an', '-f', 'null', '-',
    ]);
    return parseBlankFrameReport(await readFile(metadataPath, 'utf8'));
  } finally {
    await rm(metadataPath, {force: true});
  }
};

const createContactSheet = async ({inputPath, outputPath, renderProps, publicDir}) => {
  const samples = buildBeatReviewSamples({
    fps: renderProps.timeline.fps,
    scenes: renderProps.scenes,
    entries: renderProps.timeline.entries,
    motionProgram: renderProps.motionProgram,
  });
  const frameDirectory = path.join(path.dirname(outputPath), `.contact-sheet-frames-${process.pid}-${Date.now()}`);
  await mkdir(frameDirectory, {recursive: true});
  try {
    const framePattern = path.join(frameDirectory, 'frame-%03d.png');
    const selection = samples.map((sample) => `eq(n\\,${sample.frame})`).join('+');
    await execFileAsync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath,
      '-vf', `select=${selection},scale=480:270`,
      '-fps_mode', 'passthrough', framePattern,
    ], {maxBuffer: 32 * 1024 * 1024});
    const framePaths = samples.map((_, index) => path.join(frameDirectory, `frame-${String(index + 1).padStart(3, '0')}.png`));
    const visualMotion = [];
    if (renderProps.motionProgram?.schemaVersion === 2) {
      for (let index = 0; index < samples.length; index += 2) {
        const first = samples[index];
        const second = samples[index + 1];
        if (!first || !second || first.beatId !== second.beatId) throw new Error('V2 QA frames must be paired by Beat.');
        const measurement = await measureFramePixelChange({firstPath: framePaths[index], secondPath: framePaths[index + 1]});
        const issue = classifyFramePixelChange(measurement);
        visualMotion.push({
          beatId: first.beatId,
          recipeId: first.recipeId ?? null,
          frames: [first.frame, second.frame],
          changedPixels: measurement.changedPixels,
          totalPixels: measurement.totalPixels,
          ratio: measurement.ratio,
          ...(issue ?? {}),
        });
      }
    }
    await renderBeatContactSheet({
      samples,
      framePaths,
      outputPath,
      fontFile: path.join(publicDir, 'fonts/NotoSansSC-VariableFont_wght.ttf'),
    });
    return {samples, visualMotion};
  } finally {
    await rm(frameDirectory, {recursive: true, force: true});
  }
};

const writeQc = async ({directory, projectId, mode, probe, loudness, blackFrames, blankFrames, outputEntry}) => {
  const qcPath = path.join(directory, 'outputs/qc.md');
  const existing = await readFile(qcPath, 'utf8').catch(() => '# Research Video QC\n');
  const section = [
    '',
    `## ${mode === 'final' ? '正式成片' : '预览'}：${new Date().toISOString()}`,
    '',
    `- 项目：${projectId}`,
    `- 文件：${outputEntry.file}`,
    `- SHA-256：${outputEntry.sha256}`,
    `- 字节数：${outputEntry.bytes}`,
    `- 时长：${Number(probe.format.duration).toFixed(3)} 秒`,
    `- 音轨综合响度：${loudness.integratedLufs.toFixed(2)} LUFS`,
    `- 持续黑帧：${blackFrames.blocking.length}`,
    `- 抽样空白帧：${blankFrames.blocking.length}`,
    '- 媒体规格、资产哈希、claims 引用、字幕边界：通过',
    '- AI 配音披露：旁白由人工智能语音模型生成。',
    '',
  ].join('\n');
  await writeFile(qcPath, `${existing.trimEnd()}${section}`);
};

const run = async () => {
  const projectId = valueAfter('--project');
  const mode = process.argv.includes('--final') ? 'final' : 'preview';
  if (!projectId) throw new Error(`Usage: npm run video:${mode === 'final' ? 'render' : 'preview'} -- --project <id>`);
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory, formal: true});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  if (mode === 'preview' && [
    'preview_ready',
    'technical_qc_passed',
    'awaiting_preview_approval',
    'qc_passed',
    'final_ready',
  ].includes(checked.state.status)) {
    process.stdout.write(`Preview already completed for ${projectId}; no changes made.\n`);
    return;
  }
  if (mode === 'final' && checked.state.status === 'final_ready') {
    process.stdout.write(`Final render already completed for ${projectId}; no changes made.\n`);
    return;
  }
  const transitions = determineRenderTransitions({mode, status: checked.state.status});
  const renderStartedAt = Date.now();
  const emitStep = (stage, percent) => emitProgress(buildStepProgress({stage, percent, startedAt: renderStartedAt}));
  emitStep('preflight', 2);
  await execFileAsync(process.execPath, [path.join(root, 'scripts/research-video-check.mjs'), '--project', projectId, '--formal'], {cwd: root});
  const outputs = path.join(directory, 'outputs');
  await mkdir(outputs, {recursive: true});
  const finalName = mode === 'final' ? 'final-1080p.mp4' : 'preview.mp4';
  const outputPath = path.join(outputs, finalName);
  const temporaryOutput = path.join(outputs, `.${finalName}.tmp-${process.pid}.mp4`);
  const temporaryContactSheet = path.join(outputs, `.contact-sheet.tmp-${process.pid}.jpg`);
  try {
    const browser = await getBrowserLaunch();
    await runRemotion({mode, outputPath: temporaryOutput, props: checked.renderProps, publicDir: path.join(directory, 'public'), browser});
    const expectedDurationSeconds = checked.renderProps.timeline.entries.at(-1).endFrame / checked.renderProps.timeline.fps;
    emitStep('media-probe', 72);
    const probe = await probeMedia(temporaryOutput);
    const issues = validateResearchRenderProbe({probe, mode, expectedDurationSeconds});
    if (issues.length > 0) throw new Error(`Render postflight failed:\n- ${issues.join('\n- ')}`);
    emitStep('black-frames', 78);
    const blackFrames = await inspectBlackFrames(temporaryOutput);
    if (blackFrames.blocking.length > 0) {
      throw new Error(`Render contains ${blackFrames.blocking.length} black interval(s) of at least one second.`);
    }
    emitStep('blank-frames', 84);
    const blankFrames = await inspectBlankFrames(temporaryOutput, expectedDurationSeconds);
    if (blankFrames.blocking.length > 0) {
      throw new Error(`Render contains ${blankFrames.blocking.length} sampled blank or flat-color frame(s).`);
    }
    emitStep('loudness', 88);
    const loudness = await measureIntegratedLoudness([temporaryOutput]);
    emitStep('contact-sheet', 92);
    const contactSheet = await createContactSheet({
      inputPath: temporaryOutput,
      outputPath: temporaryContactSheet,
      renderProps: checked.renderProps,
      publicDir: path.join(directory, 'public'),
    });
    const buffer = await readFile(temporaryOutput);
    const outputStat = await stat(temporaryOutput);
    const outputEntry = {
      mode,
      file: finalName,
      bytes: outputStat.size,
      sha256: sha256Buffer(buffer),
      renderedAt: new Date().toISOString(),
      expectedDurationSeconds,
      probe,
      loudness,
      blackFrames,
      blankFrames,
      reviewSamples: contactSheet.samples,
      visualMotion: contactSheet.visualMotion,
    };
    const qualityPath = path.join(directory, 'quality-report.json');
    const qualityReport = await readJson(qualityPath).catch(() => null);
    if (qualityReport) {
      await writeJsonAtomic(qualityPath, applyTechnicalMediaQuality({
        report: qualityReport,
        probe,
        blackFrames,
        blankFrames,
        loudness,
        mode,
        visualMotion: contactSheet.visualMotion,
      }));
    }
    const visualMotionBlockers = contactSheet.visualMotion.filter((measurement) => measurement.severity === 'blocker');
    if (visualMotionBlockers.length > 0) {
      throw new Error(`Render failed visual motion QC:\n- ${visualMotionBlockers.map((measurement) => `${measurement.beatId}: ${measurement.message}`).join('\n- ')}`);
    }
    emitStep('ledger', 96);
    await rm(outputPath, {force: true});
    await rename(temporaryOutput, outputPath);
    await rm(path.join(outputs, 'contact-sheet.jpg'), {force: true});
    await rename(temporaryContactSheet, path.join(outputs, 'contact-sheet.jpg'));
    const rendersPath = path.join(outputs, 'render-ledger.json');
    const renderLedger = await readJson(rendersPath).catch(() => ({schemaVersion: 1, projectId, renders: []}));
    renderLedger.renders = (renderLedger.renders ?? []).filter((entry) => entry.mode !== mode);
    renderLedger.renders.push(outputEntry);
    await writeJsonAtomic(rendersPath, renderLedger);
    await writeQc({directory, projectId, mode, probe, loudness, blackFrames, blankFrames, outputEntry});
    if (mode === 'preview') await rm(path.join(directory, 'preview-review.json'), {force: true});

    let state = checked.state;
    for (const transition of transitions) {
      state = advanceProjectState(state, transition, {
        inputHash: sha256Json(checked.renderProps),
        outputHash: outputEntry.sha256,
        file: `outputs/${finalName}`,
      });
    }
    await writeJsonAtomic(path.join(directory, 'state.json'), state);
    emitStep('commit', 100);
    process.stdout.write(`${mode === 'final' ? 'Final render' : 'Preview and technical QC'} ready: ${path.relative(root, outputPath)}.\n`);
    if (mode === 'preview') {
      process.stdout.write(`Preview approval required: npm run video:approve-preview -- --project ${projectId}\n`);
    }
  } catch (error) {
    await Promise.all([rm(temporaryOutput, {force: true}), rm(temporaryContactSheet, {force: true})]);
    const state = await readJson(path.join(directory, 'state.json'));
    await writeJsonAtomic(path.join(directory, 'state.json'), recordProjectFailure(state, mode === 'final' ? 'final_ready' : 'preview_ready', error));
    throw error;
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
