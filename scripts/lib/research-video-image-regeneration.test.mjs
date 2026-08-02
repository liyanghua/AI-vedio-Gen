import {beforeAll, describe, expect, it} from 'vitest';

let helpers;

beforeAll(async () => {
  helpers = await import('./research-video-image-regeneration.mjs').catch(() => null);
});

describe('image regeneration helpers', () => {
  it('selects only requested Beats that contain image requests', () => {
    const planning = {beats: [
      {id: 'beat-a', assetRequest: {prompt: 'a'}},
      {id: 'beat-b', assetRequest: null},
      {id: 'beat-c', assetRequest: {prompt: 'c'}},
    ]};
    expect(helpers?.selectRegenerationBeats(planning, {beatIds: ['beat-c', 'beat-a']})).toEqual([
      planning.beats[2], planning.beats[0],
    ]);
    expect(() => helpers?.selectRegenerationBeats(planning, {beatIds: ['beat-b']})).toThrow('does not request an image');
  });

  it('replaces selected image records while preserving unrelated assets and candidates', () => {
    const ledger = {
      schemaVersion: 1,
      projectId: 'source',
      assets: [
        {kind: 'audio', file: 'audio/narration/final/s01.mp3', sceneId: 'beat-a'},
        {kind: 'image', file: 'images/beat-a.png', sceneId: 'beat-a'},
        {kind: 'image', file: 'images/beat-c.png', sceneId: 'beat-c'},
      ],
      imageGeneration: {
        provider: 'openrouter', model: 'old-model',
        candidates: [{beatId: 'beat-a', candidateId: 'old-a'}, {beatId: 'beat-c', candidateId: 'keep-c'}],
        requests: [{beatId: 'beat-a', fallback: true}, {beatId: 'beat-c', fallback: false}],
      },
    };
    const merged = helpers?.mergeImageRegenerationLedger({
      ledger,
      projectId: 'target',
      provider: 'openrouter',
      model: 'google/gemini-3.1-flash-lite-image',
      selectedBeatIds: ['beat-a'],
      assets: [{kind: 'image', file: 'images/beat-a.png', sceneId: 'beat-a'}],
      candidates: [{beatId: 'beat-a', candidateId: 'new-a'}],
      requests: [{beatId: 'beat-a', fallback: false}],
    });

    expect(merged.projectId).toBe('target');
    expect(merged.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({kind: 'audio', file: 'audio/narration/final/s01.mp3', sceneId: 'beat-a'}),
      expect.objectContaining({sceneId: 'beat-c'}),
      expect.objectContaining({sceneId: 'beat-a', file: 'images/beat-a.png'}),
    ]));
    expect(merged.imageGeneration).toMatchObject({
      provider: 'openrouter',
      model: 'google/gemini-3.1-flash-lite-image',
      candidates: [{beatId: 'beat-c', candidateId: 'keep-c'}, {beatId: 'beat-a', candidateId: 'new-a'}],
      requests: [{beatId: 'beat-c', fallback: false}, {beatId: 'beat-a', fallback: false}],
    });
  });
});
