import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {
  AMBIENT_NOISE_SEED,
  AMBIENT_NARRATION_DELTA_DB,
  buildAmbientFfmpegArgs,
  generateBrandAmbient,
} from './brand-ambient.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

describe('brand ambient generator', () => {
  it('uses an explicit fixed anoisesrc seed', () => {
    const args = buildAmbientFfmpegArgs('/tmp/ambient.mp3', -43.5, 266);
    expect(AMBIENT_NOISE_SEED).toBe(20260716);
    expect(AMBIENT_NARRATION_DELTA_DB).toBe(20);
    expect(args.join(' ')).toContain(`seed=${AMBIENT_NOISE_SEED}`);
    expect(args.join(' ')).toContain('loudnorm=I=-43.5');
    expect(args.filter((arg) => arg.includes('duration=266'))).toHaveLength(3);
  });

  it('produces byte-identical MP3s across repeated runs', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'brand-ambient-'));
    const first = path.join(directory, 'first.mp3');
    const second = path.join(directory, 'second.mp3');

    try {
      await generateBrandAmbient(first, -43.5, 2);
      await generateBrandAmbient(second, -43.5, 2);
      expect(sha256(await readFile(first))).toBe(sha256(await readFile(second)));
    } finally {
      await rm(directory, {recursive: true, force: true});
    }
  }, 20_000);
});
