import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  createAssetBuild,
  cueAssetInputHash,
  loadReusableNarrationCue,
  loadReusableNarration,
  sceneAssetInputHash,
  updateAssetBuild,
  writeNarrationCache,
  writeNarrationCueCache,
} from './research-video-asset-progress.mjs';

const roots = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, {recursive: true}))));

describe('research video asset progress', () => {
  it('creates and advances persistent scene progress', () => {
    const scene = {
      id: 's1',
      title: '开场',
      narration: '这是旁白',
      subtitleSegments: [{text: '字幕'}],
      sourceClaimIds: ['c1'],
    };
    const build = createAssetBuild({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      model: 'tts-model',
      voice: 'Ara',
      scenes: [scene],
      timestamp: '2026-07-20T00:00:00.000Z',
    });
    expect(build.scenes[0]).toMatchObject({
      sceneId: 's1',
      status: 'pending',
      narrationChars: 4,
      subtitleCount: 1,
      attempts: 0,
    });
    expect(updateAssetBuild(build, {
      stage: 'narration',
      status: 'running',
      scene: {sceneId: 's1', status: 'running', attempts: 1},
      timestamp: '2026-07-20T00:00:01.000Z',
    })).toMatchObject({
      stage: 'narration',
      status: 'running',
      scenes: [{sceneId: 's1', status: 'running', attempts: 1}],
    });
  });

  it('reuses cache only when the scene input and media remain valid', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'asset-cache-'));
    roots.push(root);
    const cache = path.join(root, 'cache');
    await mkdir(cache, {recursive: true});
    const scene = {id: 's1', narration: '旁白', plannedDurationSeconds: 10};
    const inputHash = sceneAssetInputHash({scene, model: 'tts-model', voice: 'Ara'});
    const raw = Buffer.from('raw-audio');
    const final = Buffer.from('final-audio');
    await writeNarrationCache({
      cacheDirectory: cache,
      sceneId: 's1',
      inputHash,
      raw,
      final,
      metadata: {sourceDurationSeconds: 11, finalDurationSeconds: 10, tempo: 1.1},
    });
    await expect(loadReusableNarration({
      cacheDirectory: cache,
      scene,
      model: 'tts-model',
      voice: 'Ara',
      probeDuration: async (file) => file.endsWith('.final.mp3') ? 10 : 11,
    })).resolves.toMatchObject({sceneId: 's1', finalDurationSeconds: 10, tempo: 1.1});
    await writeFile(path.join(cache, 's1.final.mp3'), 'changed');
    await expect(loadReusableNarration({
      cacheDirectory: cache,
      scene,
      model: 'tts-model',
      voice: 'Ara',
      probeDuration: async () => 10,
    })).resolves.toBeNull();
    expect(JSON.parse(await readFile(path.join(cache, 's1.json'), 'utf8')).inputHash).toBe(inputHash);
  });

  it('reuses an individually validated V2 narration cue', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'cue-cache-'));
    roots.push(root);
    const cache = path.join(root, 'cache');
    const cue = {id: 'cue-1', spokenText: '第一段解释', captionText: '第一段'};
    const inputHash = cueAssetInputHash({beatId: 'beat-1', cue, model: 'tts-model', voice: 'Ara'});
    await writeNarrationCueCache({
      cacheDirectory: cache,
      beatId: 'beat-1',
      cue,
      inputHash,
      raw: Buffer.from('valid-cue-audio'),
    });
    await expect(loadReusableNarrationCue({
      cacheDirectory: cache,
      beatId: 'beat-1',
      cue,
      model: 'tts-model',
      voice: 'Ara',
      probeDuration: async () => 2.25,
    })).resolves.toMatchObject({durationSeconds: 2.25});
    await writeFile(path.join(cache, 'beat-1.cue-1.raw.mp3'), 'changed');
    await expect(loadReusableNarrationCue({
      cacheDirectory: cache,
      beatId: 'beat-1',
      cue,
      model: 'tts-model',
      voice: 'Ara',
      probeDuration: async () => 2.25,
    })).resolves.toBeNull();
  });
});
