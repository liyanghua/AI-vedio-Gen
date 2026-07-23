import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {getNarrationTempo} from './lib/brand-audio.mjs';
import {validateNarrationBatchDirectory} from './lib/brand-narration-batch.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const narrationDir = path.join(root, 'public/brand-operations/audio/narration');
const rawDir = path.join(narrationDir, 'raw');
const sourceDir = path.join(narrationDir, 'source');
const finalDir = path.join(narrationDir, 'final');
const metadataPath = path.join(narrationDir, 'metadata.json');
const sourceMetadataPath = path.join(sourceDir, 'metadata.source.json');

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
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Invalid duration returned for ${filePath}.`);
  }
  return Number(duration.toFixed(3));
};

const run = async () => {
  const originalMetadata = await validateNarrationBatchDirectory(rawDir);
  const scenes = await loadScenes();
  if (!Array.isArray(originalMetadata.scenes) || originalMetadata.scenes.length !== 11) {
    throw new Error('Narration metadata must contain exactly 11 scenes.');
  }

  await mkdir(sourceDir, {recursive: true});
  await mkdir(finalDir, {recursive: true});
  await writeFile(sourceMetadataPath, `${JSON.stringify(originalMetadata, null, 2)}\n`);

  const normalizedScenes = [];
  for (const entry of originalMetadata.scenes) {
    const fileName = path.basename(entry.file);
    const sourceFile = path.join(sourceDir, fileName);
    const rawFile = path.join(rawDir, fileName);
    const finalFile = path.join(finalDir, fileName);
    await copyFile(rawFile, sourceFile);

    const tempo = getNarrationTempo(entry.sceneId);
    if (tempo === 1) {
      await copyFile(sourceFile, finalFile);
    } else {
      await execFileAsync('ffmpeg', [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        sourceFile,
        '-filter:a',
        `atempo=${tempo}`,
        '-c:a',
        'libmp3lame',
        '-q:a',
        '2',
        finalFile,
      ]);
    }

    const sourceBuffer = await readFile(sourceFile);
    const finalBuffer = await readFile(finalFile);
    const sourceDurationSeconds = await measureDuration(sourceFile);
    const finalDurationSeconds = await measureDuration(finalFile);
    normalizedScenes.push({
      ...entry,
      file: `final/${fileName}`,
      sourceFile: `source/${fileName}`,
      sourceDurationSeconds,
      tempo,
      finalDurationSeconds,
      sourceBytes: sourceBuffer.length,
      finalBytes: finalBuffer.length,
      bytes: finalBuffer.length,
      sourceSha256: sha256(sourceBuffer),
      finalSha256: sha256(finalBuffer),
      durationSeconds: finalDurationSeconds,
      sha256: sha256(finalBuffer),
      normalizedAt: new Date().toISOString(),
    });
    process.stdout.write(
      `${entry.sceneId}: ${sourceDurationSeconds}s @ ${tempo}x -> ${finalDurationSeconds}s\n`,
    );
  }

  const metadata = {
    ...originalMetadata,
    schemaVersion: 2,
    normalization: {
      method:
        'Light pitch-preserving ffmpeg atempo normalization (maximum 1.1x) for measured overruns caused by fixed model pacing; byte-preserving copy otherwise.',
      tempoByScene: Object.fromEntries(
        normalizedScenes.map((entry) => [entry.sceneId, entry.tempo]),
      ),
      sourceArchive: 'source/',
      finalDirectory: 'final/',
    },
    totalSourceDurationSeconds: Number(
      normalizedScenes
        .reduce((sum, entry) => sum + entry.sourceDurationSeconds, 0)
        .toFixed(3),
    ),
    totalDurationSeconds: Number(
      normalizedScenes
        .reduce((sum, entry) => sum + entry.finalDurationSeconds, 0)
        .toFixed(3),
    ),
    normalizedAt: new Date().toISOString(),
    scenes: normalizedScenes,
  };
  let cursor = 0;
  const timelineScenes = scenes.map((scene) => {
    const narration = normalizedScenes.find((entry) => entry.sceneId === scene.id);
    if (!narration) throw new Error(`Missing normalized narration for ${scene.id}.`);
    const storyboardDurationInFrames = Math.round(
      (scene.endSeconds - scene.startSeconds) * 30,
    );
    const narrationDurationInFrames = Math.ceil(
      narration.finalDurationSeconds * 30,
    );
    const durationInFrames = Math.max(
      storyboardDurationInFrames,
      narrationDurationInFrames + 12,
    );
    const entry = {
      sceneId: scene.id,
      startFrame: cursor,
      endFrame: cursor + durationInFrames,
      durationInFrames,
      storyboardDurationInFrames,
      narrationDurationInFrames,
      narrationTailFrames: durationInFrames - narrationDurationInFrames,
    };
    cursor = entry.endFrame;
    return entry;
  });
  metadata.timeline = {
    fps: 30,
    narrationTailBufferFrames: 12,
    compositionDurationInFrames: cursor,
    compositionDurationSeconds: Number((cursor / 30).toFixed(3)),
    scenes: timelineScenes,
  };
  await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
  process.stdout.write(`Updated ${path.relative(root, metadataPath)}.\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
