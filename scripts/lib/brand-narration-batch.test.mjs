import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import {
  replaceDirectorySafely,
  validateNarrationBatchDirectory,
} from './brand-narration-batch.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const makeMetadata = (entries) => ({
  schemaVersion: 1,
  scenes: entries.map(({sceneId, file, bytes}) => ({
    sceneId,
    file,
    bytes: bytes.length,
    sha256: sha256(bytes),
  })),
});

describe('narration batch validation', () => {
  it('rejects an incomplete 11-scene batch', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'narration-batch-'));
    const entries = Array.from({length: 11}, (_, index) => {
      const sceneId = `S${String(index + 1).padStart(2, '0')}`;
      const file = `s${String(index + 1).padStart(2, '0')}.mp3`;
      return {sceneId, file, bytes: Buffer.from(`audio-${sceneId}`)};
    });
    for (const entry of entries.slice(0, -1)) {
      await writeFile(path.join(directory, entry.file), entry.bytes);
    }
    await writeFile(
      path.join(directory, 'metadata.json'),
      JSON.stringify(makeMetadata(entries)),
    );

    await expect(validateNarrationBatchDirectory(directory)).rejects.toThrow(
      'S11 raw narration file is missing',
    );
    await rm(directory, {recursive: true, force: true});
  });

  it('rejects a file whose hash differs from raw metadata', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'narration-batch-'));
    const entries = Array.from({length: 11}, (_, index) => {
      const sceneId = `S${String(index + 1).padStart(2, '0')}`;
      const file = `s${String(index + 1).padStart(2, '0')}.mp3`;
      return {sceneId, file, bytes: Buffer.from(`audio-${sceneId}`)};
    });
    for (const entry of entries) {
      await writeFile(path.join(directory, entry.file), entry.bytes);
    }
    await writeFile(
      path.join(directory, 'metadata.json'),
      JSON.stringify(makeMetadata(entries)),
    );
    await writeFile(path.join(directory, 's07.mp3'), Buffer.from('xudio-S07'));

    await expect(validateNarrationBatchDirectory(directory)).rejects.toThrow(
      'S07 raw narration hash differs',
    );
    await rm(directory, {recursive: true, force: true});
  });

  it('replaces a target only after a staged directory exists', async () => {
    const parent = await mkdtemp(path.join(tmpdir(), 'narration-swap-'));
    const target = path.join(parent, 'raw');
    const staged = path.join(parent, 'staged');
    await mkdir(target);
    await mkdir(staged);
    await writeFile(path.join(target, 'version.txt'), 'old');
    await writeFile(path.join(staged, 'version.txt'), 'new');

    await replaceDirectorySafely({stagedDir: staged, targetDir: target});
    await expect(readFile(path.join(target, 'version.txt'), 'utf8')).resolves.toBe(
      'new',
    );
    await rm(parent, {recursive: true, force: true});
  });
});
