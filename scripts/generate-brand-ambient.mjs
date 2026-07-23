import {execFile} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {
  AMBIENT_NOISE_SEED,
  AMBIENT_NARRATION_DELTA_DB,
  AMBIENT_TAIL_SECONDS,
  generateBrandAmbient,
  measureIntegratedLoudness,
  sha256File,
} from './lib/brand-ambient.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(root, 'public/brand-operations/audio/music');
const outputPath = path.join(outputDir, 'ambient-bed.mp3');
const metadataPath = path.join(outputDir, 'metadata.json');

const run = async () => {
  const narrationMetadata = JSON.parse(
    await readFile(
      path.join(
        root,
        'public/brand-operations/audio/narration/metadata.json',
      ),
      'utf8',
    ),
  );
  const compositionDurationSeconds =
    narrationMetadata.timeline.compositionDurationInFrames /
    narrationMetadata.timeline.fps;
  const bedDurationSeconds = Number(
    (compositionDurationSeconds + AMBIENT_TAIL_SECONDS).toFixed(3),
  );
  const narrationPaths = Array.from({length: 11}, (_, index) =>
    path.join(
      root,
      'public/brand-operations/audio/narration/final',
      `s${String(index + 1).padStart(2, '0')}.mp3`,
    ),
  );
  const narrationLoudness = await measureIntegratedLoudness(narrationPaths);
  const targetIntegratedLufs = Number(
    (narrationLoudness.integratedLufs - AMBIENT_NARRATION_DELTA_DB).toFixed(2),
  );
  await generateBrandAmbient(
    outputPath,
    targetIntegratedLufs,
    bedDurationSeconds,
  );
  const ambientLoudness = await measureIntegratedLoudness([outputPath]);
  const {stdout} = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    outputPath,
  ]);
  const metadata = {
    schemaVersion: 1,
    file: 'ambient-bed.mp3',
    source: 'ffmpeg lavfi procedural ambient bed',
    license: 'Project-generated original procedural audio; no external recording used.',
    noiseSeed: AMBIENT_NOISE_SEED,
    narrationIntegratedLufs: narrationLoudness.integratedLufs,
    targetNarrationDeltaDb: AMBIENT_NARRATION_DELTA_DB,
    targetIntegratedLufs,
    measuredIntegratedLufs: ambientLoudness.integratedLufs,
    measuredNarrationDeltaDb: Number(
      (
        narrationLoudness.integratedLufs - ambientLoudness.integratedLufs
      ).toFixed(2),
    ),
    defaultMusicVolume: 1,
    s09DuckDb: -5,
    compositionDurationSeconds: Number(compositionDurationSeconds.toFixed(3)),
    tailSeconds: AMBIENT_TAIL_SECONDS,
    loopRequired: false,
    durationSeconds: Number(Number(stdout.trim()).toFixed(3)),
    sha256: await sha256File(outputPath),
  };
  await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
  process.stdout.write(
    `Wrote ${path.relative(root, outputPath)} and hash metadata from seeded ffmpeg lavfi sources.\n`,
  );
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
