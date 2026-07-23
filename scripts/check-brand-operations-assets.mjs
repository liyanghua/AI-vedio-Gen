import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readdir, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {
  normalizeNarrationPronunciation,
  sha256 as sha256Text,
} from './lib/openrouter-assets.mjs';
import {
  AMBIENT_NARRATION_DELTA_DB,
  AMBIENT_NOISE_SEED,
  measureIntegratedLoudness,
} from './lib/brand-ambient.mjs';
import {validateNarrationBatchDirectory} from './lib/brand-narration-batch.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const narrationDir = path.join(root, 'public/brand-operations/audio/narration');

const exists = async (filePath) => {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
};

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const loadScenes = async () => {
  const sourcePath = path.join(root, 'src/BrandOperations/content.ts');
  const source = await readFile(sourcePath, 'utf8');
  const javascript = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: sourcePath,
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`;
  const module = await import(moduleUrl);
  return module.brandOperationsScenes;
};

const measureDuration = async (filePath) => {
  const {stdout} = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  return Number(stdout.trim());
};

const run = async () => {
  const issues = [];
  const metadataPath = path.join(narrationDir, 'metadata.json');
  const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
  const scenes = await loadScenes();
  const finalNarrationPaths = [];
  if (metadata.schemaVersion !== 2 || metadata.scenes?.length !== 11) {
    issues.push('Narration metadata must be normalized schemaVersion 2 with 11 scenes.');
  }
  try {
    await validateNarrationBatchDirectory(path.join(narrationDir, 'raw'));
  } catch (error) {
    issues.push(
      `Raw narration batch is invalid: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  for (const entry of metadata.scenes ?? []) {
    const scene = scenes.find((candidate) => candidate.id === entry.sceneId);
    if (!scene) {
      issues.push(`${entry.sceneId}: narration has no matching content scene.`);
      continue;
    }
    const finalPath = path.join(narrationDir, entry.file);
    const sourcePath = path.join(narrationDir, entry.sourceFile);
    const rawPath = path.join(narrationDir, 'raw', path.basename(entry.file));
    if (!(await exists(rawPath))) {
      issues.push(`${entry.sceneId}: missing raw narration batch file.`);
    }
    if (!(await exists(sourcePath))) {
      issues.push(`${entry.sceneId}: missing archived source ${entry.sourceFile}.`);
    } else {
      const sourceBuffer = await readFile(sourcePath);
      const sourceDuration = await measureDuration(sourcePath);
      if (sha256(sourceBuffer) !== entry.sourceSha256) {
        issues.push(`${entry.sceneId}: source narration hash differs from metadata.`);
      }
      if (Math.abs(sourceDuration - entry.sourceDurationSeconds) > 0.02) {
        issues.push(`${entry.sceneId}: source narration duration differs from metadata.`);
      }
    }
    if (!(await exists(finalPath))) {
      issues.push(`${entry.sceneId}: missing final narration ${entry.file}.`);
      continue;
    }

    const buffer = await readFile(finalPath);
    finalNarrationPaths.push(finalPath);
    const actualDuration = await measureDuration(finalPath);
    if (sha256(buffer) !== entry.finalSha256) {
      issues.push(`${entry.sceneId}: final narration hash differs from metadata.`);
    }
    if (Math.abs(actualDuration - entry.finalDurationSeconds) > 0.02) {
      issues.push(`${entry.sceneId}: final narration duration differs from metadata.`);
    }
    if (entry.tempo < 1 || entry.tempo > 1.1) {
      issues.push(`${entry.sceneId}: tempo ${entry.tempo}x exceeds light normalization bounds.`);
    }
    const storyboardDurationSeconds = scene.endSeconds - scene.startSeconds;
    if (entry.tempo > 1 && entry.sourceDurationSeconds <= storyboardDurationSeconds) {
      issues.push(`${entry.sceneId}: tempo normalization is applied without an overrun.`);
    }
    if (entry.originalTextSha256 !== sha256Text(scene.narration)) {
      issues.push(`${entry.sceneId}: narration originalTextSha256 is stale.`);
    }
    if (
      entry.spokenTextSha256 !==
      sha256Text(normalizeNarrationPronunciation(scene.narration))
    ) {
      issues.push(`${entry.sceneId}: narration spokenTextSha256 is stale.`);
    }
  }

  const timeline = metadata.timeline;
  if (!timeline || timeline.scenes?.length !== scenes.length) {
    issues.push('Narration metadata is missing the generated timeline manifest.');
  }
  let expectedCursor = 0;
  for (const scene of scenes) {
    const narration = metadata.scenes?.find((entry) => entry.sceneId === scene.id);
    const actual = timeline?.scenes?.find((entry) => entry.sceneId === scene.id);
    if (!narration || !actual) continue;
    const storyboardFrames = Math.round(
      (scene.endSeconds - scene.startSeconds) * timeline.fps,
    );
    const narrationFrames = Math.ceil(
      narration.finalDurationSeconds * timeline.fps,
    );
    const expectedDuration = Math.max(
      storyboardFrames,
      narrationFrames + timeline.narrationTailBufferFrames,
    );
    if (
      actual.startFrame !== expectedCursor ||
      actual.durationInFrames !== expectedDuration ||
      actual.endFrame !== expectedCursor + expectedDuration
    ) {
      issues.push(`${scene.id}: timeline manifest does not match content and audio.`);
    }
    if (
      actual.narrationTailFrames !== actual.durationInFrames - narrationFrames ||
      actual.narrationTailFrames < timeline.narrationTailBufferFrames
    ) {
      issues.push(`${scene.id}: timeline does not preserve the measured narration tail.`);
    }
    expectedCursor += expectedDuration;
  }
  if (timeline?.compositionDurationInFrames !== expectedCursor) {
    issues.push('Timeline composition duration does not match its scenes.');
  }
  const totalFrames = expectedCursor;
  const totalSeconds = totalFrames / (timeline?.fps || 30);
  if (totalSeconds < 235 || totalSeconds > 265) {
    issues.push(`Composition duration ${totalSeconds}s is outside the 235-265s gate.`);
  }

  const ambientPath = path.join(
    root,
    'public/brand-operations/audio/music/ambient-bed.mp3',
  );
  if (!(await exists(ambientPath))) {
    issues.push('Missing deterministic ambient music bed.');
  } else {
    const ambientMetadataPath = path.join(
      root,
      'public/brand-operations/audio/music/metadata.json',
    );
    if (!(await exists(ambientMetadataPath))) {
      issues.push('Missing ambient music hash metadata.');
    } else {
      const ambientMetadata = JSON.parse(
        await readFile(ambientMetadataPath, 'utf8'),
      );
      const ambientBuffer = await readFile(ambientPath);
      if (ambientMetadata.noiseSeed !== AMBIENT_NOISE_SEED) {
        issues.push('Ambient music metadata has an unexpected noise seed.');
      }
      if (ambientMetadata.sha256 !== sha256(ambientBuffer)) {
        issues.push('Ambient music hash differs from its metadata.');
      }
      if (!String(ambientMetadata.license).includes('no external recording')) {
        issues.push('Ambient music metadata must document its owned source.');
      }
      if (
        ambientMetadata.measuredNarrationDeltaDb < 18 ||
        ambientMetadata.measuredNarrationDeltaDb > 24 ||
        ambientMetadata.defaultMusicVolume !== 1 ||
        ambientMetadata.s09DuckDb !== -5
      ) {
        issues.push('Ambient music loudness metadata does not satisfy the mix policy.');
      }
      const [measuredNarration, measuredAmbient] = await Promise.all([
        measureIntegratedLoudness(finalNarrationPaths),
        measureIntegratedLoudness([ambientPath]),
      ]);
      const measuredDelta =
        measuredNarration.integratedLufs - measuredAmbient.integratedLufs;
      if (
        Math.abs(
          measuredNarration.integratedLufs -
            ambientMetadata.narrationIntegratedLufs,
        ) > 0.2 ||
        Math.abs(
          measuredAmbient.integratedLufs - ambientMetadata.measuredIntegratedLufs,
        ) > 0.2 ||
        measuredDelta < 18 ||
        measuredDelta > 24 ||
        ambientMetadata.targetNarrationDeltaDb !== AMBIENT_NARRATION_DELTA_DB
      ) {
        issues.push('Measured narration/music loudness does not satisfy metadata and mix policy.');
      }
      if (
        ambientMetadata.loopRequired !== false ||
        ambientMetadata.durationSeconds < totalSeconds ||
        ambientMetadata.durationSeconds >
          totalSeconds + ambientMetadata.tailSeconds + 0.2
      ) {
        issues.push('Ambient bed must cover the composition once without looping.');
      }
    }
  }

  const ledgerPath = path.join(root, 'public/brand-operations/assets.json');
  const ledger = JSON.parse(await readFile(ledgerPath, 'utf8'));
  if (ledger.imagePolicy?.fallback !== 'pure-infographic') {
    issues.push('Image ledger must declare the pure-infographic fallback.');
  }
  if (
    ledger.imagePolicy?.approval?.status !== 'approved' ||
    !String(ledger.imagePolicy?.approval?.spec).includes(
      'brand-operations-whitepaper-video-design.md',
    )
  ) {
    issues.push('Image fallback ledger is missing the approved specification record.');
  }
  if (!Array.isArray(ledger.attempts) || ledger.attempts.length < 2) {
    issues.push('Image fallback ledger must record all failed model attempts.');
  }

  const subtitleSource = await readFile(
    path.join(root, 'src/BrandOperations/subtitles.ts'),
    'utf8',
  );
  for (let scene = 1; scene <= 11; scene++) {
    const sceneId = `S${String(scene).padStart(2, '0')}`;
    if (!subtitleSource.includes(`${sceneId}: [`)) {
      issues.push(`Missing subtitle segment set for ${sceneId}.`);
    }
  }
  for (const requiredText of [
    '72 万元减去 38 万元',
    '增量贡献利润为 12 万元',
    '品牌经营共同体',
  ]) {
    if (!subtitleSource.includes(requiredText)) {
      issues.push(`Missing hand-corrected subtitle: ${requiredText}`);
    }
  }
  if (subtitleSource.includes("'下载《品牌经营托管白皮书》'")) {
    issues.push('Audio subtitle segments must not include the unspoken visual CTA.');
  }

  const fontDir = path.join(root, 'public/fonts');
  const fontFiles = (await readdir(fontDir)).filter((file) =>
    /\.(ttf|otf|woff2)$/iu.test(file),
  );
  if (fontFiles.length === 0) {
    issues.push(
      'No bundled license-safe font found in public/fonts (TTF, OTF, or WOFF2).',
    );
  }

  if (issues.length > 0) {
    console.error(`Brand operations asset check failed:\n- ${issues.join('\n- ')}`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Brand operations assets OK: 11 narration tracks, subtitles, ambient bed, fallback ledger, ${fontFiles.length} font asset(s), ${totalFrames} frames (${totalSeconds.toFixed(1)}s).`,
  );
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
