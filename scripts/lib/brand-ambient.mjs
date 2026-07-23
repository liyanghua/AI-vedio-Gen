import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);

export const AMBIENT_NOISE_SEED = 20260716;
export const AMBIENT_NARRATION_DELTA_DB = 20;
export const AMBIENT_TAIL_SECONDS = 2;

export const buildAmbientFfmpegArgs = (
  outputPath,
  targetIntegratedLufs,
  durationSeconds,
) => [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-f',
  'lavfi',
  '-i',
  `anoisesrc=color=pink:amplitude=0.02:duration=${durationSeconds}:sample_rate=48000:seed=${AMBIENT_NOISE_SEED}`,
  '-f',
  'lavfi',
  '-i',
  `sine=frequency=55:duration=${durationSeconds}:sample_rate=48000`,
  '-f',
  'lavfi',
  '-i',
  `sine=frequency=82.41:duration=${durationSeconds}:sample_rate=48000`,
  '-filter_complex',
  [
    '[0:a]highpass=f=70,lowpass=f=1100,volume=0.18[n]',
    "[1:a]volume='0.018*(0.78+0.22*sin(2*PI*t/16))':eval=frame[a]",
    "[2:a]volume='0.012*(0.78+0.22*sin(2*PI*t/21))':eval=frame[b]",
    '[n][a][b]amix=inputs=3:normalize=0,alimiter=limit=0.4,pan=stereo|c0=c0|c1=c0[mix]',
    `[mix]loudnorm=I=${targetIntegratedLufs}:LRA=7:TP=-3[out]`,
  ].join(';'),
  '-map',
  '[out]',
  '-c:a',
  'libmp3lame',
  '-b:a',
  '128k',
  outputPath,
];

export const generateBrandAmbient = async (
  outputPath,
  targetIntegratedLufs,
  durationSeconds,
) => {
  await mkdir(path.dirname(outputPath), {recursive: true});
  await execFileAsync(
    'ffmpeg',
    buildAmbientFfmpegArgs(outputPath, targetIntegratedLufs, durationSeconds),
  );
};

export const sha256File = async (filePath) =>
  createHash('sha256').update(await readFile(filePath)).digest('hex');

const parseLoudnormMeasurement = (stderr) => {
  const blocks = stderr.match(/\{[\s\S]*?\}/gu) ?? [];
  const parsed = JSON.parse(blocks.at(-1) ?? '{}');
  const integratedLufs = Number(parsed.input_i);
  if (!Number.isFinite(integratedLufs)) {
    throw new Error('ffmpeg loudnorm did not return a valid integrated loudness.');
  }
  return {
    integratedLufs,
    truePeakDbfs: Number(parsed.input_tp),
    loudnessRangeLu: Number(parsed.input_lra),
    thresholdLufs: Number(parsed.input_thresh),
  };
};

export const measureIntegratedLoudness = async (filePaths) => {
  if (filePaths.length === 0) throw new Error('At least one audio file is required.');
  const directory = await mkdtemp(path.join(tmpdir(), 'brand-loudness-'));
  const concatPath = path.join(directory, 'concat.txt');
  try {
    await writeFile(
      concatPath,
      `${filePaths.map((filePath) => `file '${filePath.replaceAll("'", "'\\''")}'`).join('\n')}\n`,
    );
    const {stderr} = await execFileAsync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'info',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatPath,
      '-af',
      'loudnorm=I=-23:LRA=7:TP=-2:print_format=json',
      '-f',
      'null',
      '-',
    ]);
    return parseLoudnormMeasurement(stderr);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
};
