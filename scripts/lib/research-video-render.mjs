import {writeFile} from 'node:fs/promises';
import {createCanvas, GlobalFonts, loadImage} from '@napi-rs/canvas';

const parseFrameRate = (value) => {
  const [numerator, denominator = '1'] = String(value ?? '').split('/');
  const rate = Number(numerator) / Number(denominator);
  return Number.isFinite(rate) ? rate : 0;
};

const renderStageRanges = {
  bundling: [2, 10],
  rendering: [10, 65],
  encoding: [65, 70],
};

export const mapRenderStageProgress = ({stage, completed, total}) => {
  const range = renderStageRanges[stage];
  if (!range) throw new Error(`Unknown render progress stage: ${stage}.`);
  const ratio = total > 0 ? Math.min(1, Math.max(0, completed / total)) : 0;
  return range[0] + ratio * (range[1] - range[0]);
};

export const renderMediaStage = ({stitchStage}) =>
  stitchStage === 'encoding' || stitchStage === 'muxing' ? 'encoding' : 'rendering';

export const buildStepProgress = ({stage, percent, startedAt, now = Date.now()}) => ({
  stage,
  completed: 1,
  total: 1,
  unit: 'steps',
  percent,
  elapsedMs: Math.max(0, now - startedAt),
});

export const createRenderProgressTracker = ({
  clock = () => Date.now(),
  minimumIntervalMs = 500,
  minimumPercentDelta = 1,
} = {}) => {
  const startedAt = clock();
  let lastEmissionAt = -Infinity;
  let lastPercent = 0;
  let lastSample = null;
  return {
    update({stage, completed, total, unit, percent: providedPercent}) {
      const now = clock();
      const measured = Number.isFinite(providedPercent)
        ? Math.min(100, Math.max(0, providedPercent))
        : total > 0 ? Math.min(100, Math.max(0, completed / total * 100)) : 0;
      const percent = Math.max(lastPercent, measured);
      if (
        lastEmissionAt !== -Infinity &&
        now - lastEmissionAt < minimumIntervalMs &&
        percent - lastPercent < minimumPercentDelta
      ) return null;
      let estimatedRemainingMs;
      if (lastSample?.stage === stage && percent > lastSample.percent && now > lastSample.at) {
        const millisecondsPerPercent = (now - lastSample.at) / (percent - lastSample.percent);
        estimatedRemainingMs = Math.max(0, Math.round((100 - percent) * millisecondsPerPercent));
      }
      lastEmissionAt = now;
      lastPercent = percent;
      lastSample = {stage, percent, at: now};
      return {
        stage,
        completed,
        total,
        unit,
        percent,
        elapsedMs: Math.max(0, now - startedAt),
        ...(estimatedRemainingMs === undefined ? {} : {estimatedRemainingMs}),
      };
    },
  };
};

export const buildResearchStudioArgs = ({propsPath, publicDir}) => [
  'studio',
  'src/index.ts',
  `--props=${propsPath}`,
  `--public-dir=${publicDir}`,
  '--webpack-poll=500',
];

export const determineRenderTransitions = ({mode, status}) => {
  if (mode === 'preview' && status === 'assets_ready') {
    return ['preview_ready', 'technical_qc_passed', 'awaiting_preview_approval'];
  }
  if (mode === 'final' && status === 'qc_passed') return ['final_ready'];
  throw new Error(
    mode === 'final'
      ? `Final render requires state qc_passed, received ${status}.`
      : `Preview render requires state assets_ready, received ${status}.`,
  );
};

export const buildResearchRenderArgs = ({mode, outputPath, propsPath, publicDir, browserExecutable}) => {
  if (!['preview', 'final'].includes(mode)) throw new Error(`Unknown render mode: ${mode}.`);
  const args = [
    'render', 'src/index.ts', 'ResearchVideo', outputPath,
    '--codec=h264', '--audio-codec=aac', '--pixel-format=yuv420p',
    '--chrome-mode=headless-shell', mode === 'final' ? '--crf=18' : '--crf=28',
    `--props=${propsPath}`, `--public-dir=${publicDir}`,
  ];
  if (mode === 'preview') args.push('--scale=0.5');
  if (browserExecutable) args.push(`--browser-executable=${browserExecutable}`);
  return args;
};

export const validateResearchRenderProbe = ({probe, mode, expectedDurationSeconds}) => {
  const issues = [];
  const video = probe.streams?.find((stream) => stream.codec_type === 'video');
  const audio = probe.streams?.find((stream) => stream.codec_type === 'audio');
  if (video?.codec_name !== 'h264') issues.push('Render must use H264 video.');
  if (mode === 'final' && (video?.width !== 1920 || video?.height !== 1080)) issues.push('Final render must be 1920x1080.');
  const frameRate = parseFrameRate(video?.avg_frame_rate ?? video?.r_frame_rate);
  if (frameRate < 29.9 || frameRate > 30.1) issues.push('Render frame rate must be approximately 30fps.');
  if (audio?.codec_name !== 'aac') issues.push('Render must contain an AAC audio stream.');
  const duration = Number(probe.format?.duration);
  if (!Number.isFinite(duration) || Math.abs(duration - expectedDurationSeconds) > 1.5) issues.push('Render duration is outside the expected tolerance.');
  if (Number(probe.format?.size) <= 1024) issues.push('Render file must be larger than 1KB.');
  return issues;
};

export const parseBlackFrameReport = (stderr, blockingDurationSeconds = 1) => {
  const intervals = [...String(stderr).matchAll(
    /black_start:(-?\d+(?:\.\d+)?)\s+black_end:(-?\d+(?:\.\d+)?)\s+black_duration:(\d+(?:\.\d+)?)/gu,
  )].map((match) => ({
    start: Number(match[1]),
    end: Number(match[2]),
    duration: Number(match[3]),
  }));
  return {
    intervals,
    blocking: intervals.filter((interval) => interval.duration >= blockingDurationSeconds),
  };
};

export const parseBlankFrameReport = (stderr, minimumLuminanceRange = 8) => {
  const samples = [];
  const lines = String(stderr).split(/\r?\n/u);
  let current = null;
  for (const line of lines) {
    const frameMatch = line.match(/frame:(\d+)/u);
    if (frameMatch) current = {frame: Number(frameMatch[1])};
    const yminMatch = line.match(/lavfi\.signalstats\.YMIN=(\d+(?:\.\d+)?)/u);
    if (yminMatch && current) current.ymin = Number(yminMatch[1]);
    const ymaxMatch = line.match(/lavfi\.signalstats\.YMAX=(\d+(?:\.\d+)?)/u);
    if (ymaxMatch && current) {
      current.ymax = Number(ymaxMatch[1]);
      if (Number.isFinite(current.ymin)) {
        samples.push({...current, range: current.ymax - current.ymin});
      }
      current = null;
    }
  }
  return {samples, blocking: samples.filter((sample) => sample.range < minimumLuminanceRange)};
};

export const buildBeatReviewSamples = ({fps, scenes, entries, motionProgram}) => entries.flatMap((entry, index) => {
  const scene = scenes[index];
  const duration = entry.endFrame - entry.startFrame;
  const compiled = motionProgram?.beats?.find((beat) => beat.beatId === scene.id);
  const base = {
    beatId: scene.id,
    startSeconds: entry.startFrame / fps,
    endSeconds: entry.endFrame / fps,
    claimIds: scene.sourceClaimIds,
    visualStrategy: scene.visualBeat?.visualStrategy ?? 'infographic',
    ...(compiled?.recipeId ? {recipeId: compiled.recipeId} : {}),
  };
  return [
    {...base, phase: 'stable', frame: compiled?.qaFrames?.[0] ?? entry.startFrame + Math.floor(duration * 0.45)},
    {...base, phase: 'emphasis', frame: compiled?.qaFrames?.[1] ?? entry.startFrame + Math.floor(duration * 0.85)},
  ];
});

export const measureFramePixelChange = async ({
  firstPath,
  secondPath,
  threshold = 18,
  roi = {leftRatio: 0.02, rightRatio: 0.98, topRatio: 0.02, bottomRatio: 0.8},
}) => {
  const [first, second] = await Promise.all([loadImage(firstPath), loadImage(secondPath)]);
  if (first.width !== second.width || first.height !== second.height) {
    throw new Error('QA frames must have matching dimensions.');
  }
  const canvas = createCanvas(first.width, first.height);
  const context = canvas.getContext('2d');
  context.drawImage(first, 0, 0);
  const before = context.getImageData(0, 0, first.width, first.height).data;
  context.clearRect(0, 0, first.width, first.height);
  context.drawImage(second, 0, 0);
  const after = context.getImageData(0, 0, first.width, first.height).data;
  const left = Math.max(0, Math.floor(first.width * roi.leftRatio));
  const right = Math.min(first.width, Math.ceil(first.width * roi.rightRatio));
  const top = Math.max(0, Math.floor(first.height * roi.topRatio));
  const bottom = Math.min(first.height, Math.ceil(first.height * roi.bottomRatio));
  let changedPixels = 0;
  let totalPixels = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const offset = (y * first.width + x) * 4;
      const difference = (Math.abs(before[offset] - after[offset]) + Math.abs(before[offset + 1] - after[offset + 1]) + Math.abs(before[offset + 2] - after[offset + 2])) / 3;
      if (difference >= threshold) changedPixels += 1;
      totalPixels += 1;
    }
  }
  return {changedPixels, totalPixels, ratio: totalPixels > 0 ? changedPixels / totalPixels : 0, roi};
};

export const classifyFramePixelChange = ({changedPixels, totalPixels, ratio = totalPixels > 0 ? changedPixels / totalPixels : 0, transition = false}) => {
  if (ratio < 0.01) return {severity: 'blocker', code: 'INSUFFICIENT_VISUAL_CHANGE', message: `Motion ROI changed ${(ratio * 100).toFixed(2)}%.`};
  if (!transition && ratio > 0.7) return {severity: 'warning', code: 'EXCESSIVE_GLOBAL_MOTION', message: `Motion ROI changed ${(ratio * 100).toFixed(1)}%.`};
  return null;
};

const contactSheetTile = {width: 480, videoHeight: 270, minimumLabelHeight: 60};

const wrapLabel = (value, maximumLength = 62) => {
  const tokens = String(value).split(' ');
  const lines = [];
  let current = '';
  for (const token of tokens) {
    const candidate = current ? `${current} ${token}` : token;
    if (candidate.length <= maximumLength || !current) current = candidate;
    else { lines.push(current); current = token; }
  }
  if (current) lines.push(current);
  return lines;
};

export const buildBeatContactSheetLayout = ({samples, columns = 4}) => {
  if (!samples.length) throw new Error('Beat contact sheet requires at least one sample.');
  const labels = samples.map((sample) => [
    ...wrapLabel(`${sample.beatId} | ${sample.phase} | ${sample.visualStrategy}${sample.recipeId ? ` | ${sample.recipeId}` : ''}`),
    ...wrapLabel(`${sample.claimIds.join(' + ') || 'no-claim'} | ${sample.startSeconds.toFixed(2)}-${sample.endSeconds.toFixed(2)}s`),
  ]);
  const rows = Math.ceil(samples.length / columns);
  const maximumLines = Math.max(...labels.map((lines) => lines.length));
  const labelHeight = Math.max(contactSheetTile.minimumLabelHeight, 14 + maximumLines * 23);
  const tileHeight = contactSheetTile.videoHeight + labelHeight;
  return {
    columns,
    rows,
    width: columns * contactSheetTile.width,
    height: rows * tileHeight,
    tileWidth: contactSheetTile.width,
    videoHeight: contactSheetTile.videoHeight,
    tileHeight,
    tiles: samples.map((sample, index) => ({
      sample,
      x: index % columns * contactSheetTile.width,
      y: Math.floor(index / columns) * tileHeight,
      labelLines: labels[index],
    })),
  };
};

export const renderBeatContactSheet = async ({
  samples,
  framePaths,
  outputPath,
  fontFile,
  columns = 4,
}) => {
  if (framePaths.length !== samples.length) {
    throw new Error(`Beat contact sheet expected ${samples.length} frames, received ${framePaths.length}.`);
  }
  if (fontFile && !GlobalFonts.has('ResearchVideoContactSheet')) {
    GlobalFonts.registerFromPath(fontFile, 'ResearchVideoContactSheet');
  }
  const layout = buildBeatContactSheetLayout({samples, columns});
  const canvas = createCanvas(layout.width, layout.height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#e9edf2';
  context.fillRect(0, 0, layout.width, layout.height);
  context.font = `15px ${fontFile ? 'ResearchVideoContactSheet' : 'sans-serif'}`;
  context.textBaseline = 'top';
  for (let index = 0; index < layout.tiles.length; index += 1) {
    const tile = layout.tiles[index];
    const frame = await loadImage(framePaths[index]);
    context.drawImage(frame, tile.x, tile.y, layout.tileWidth, layout.videoHeight);
    context.fillStyle = '#f4f5f7';
    context.fillRect(tile.x, tile.y + layout.videoHeight, layout.tileWidth, layout.tileHeight - layout.videoHeight);
    context.fillStyle = '#18202a';
    tile.labelLines.forEach((line, lineIndex) => {
      context.fillText(line, tile.x + 12, tile.y + layout.videoHeight + 8 + lineIndex * 23);
    });
  }
  await writeFile(outputPath, await canvas.encode('jpeg', 88));
  return layout;
};
