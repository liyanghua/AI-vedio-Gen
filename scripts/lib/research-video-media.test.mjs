import {describe, expect, it} from 'vitest';
import {
  buildNarrationTimeline,
  buildUpdatedRenderProps,
  chooseNarrationTempo,
  deriveRequiredMediaAssets,
  removeUnavailableImages,
  validateResearchMediaAssets,
} from './research-video-media.mjs';

describe('research video media planning', () => {
  it('uses at most 1.05x tempo before the overflow quality gate', () => {
    expect(chooseNarrationTempo({durationSeconds: 12, plannedSeconds: 10})).toBe(1.05);
    const timeline = buildNarrationTimeline({
      fps: 30,
      scenes: [
        {id: 'S01', plannedDurationSeconds: 10},
        {id: 'S02', plannedDurationSeconds: 8},
      ],
      narration: [
        {sceneId: 'S01', finalDurationSeconds: 12},
        {sceneId: 'S02', finalDurationSeconds: 7},
      ],
    });
    expect(timeline.entries[0].endFrame - timeline.entries[0].startFrame).toBeGreaterThan(330);
    expect(timeline.entries[1].startFrame).toBe(timeline.entries[0].endFrame);
  });

  it('uses measured cue boundaries for every subtitle segment', () => {
    const spec = {
      metadata: {title: 'Cue demo', language: 'zh-CN', author: 'Test'},
      claims: [{id: 'C01', statement: '事实', sourceQuote: '事实原文', sourceLocator: '第一段', claimType: 'fact'}],
      scenes: Array.from({length: 6}, (_, index) => ({
        id: `S0${index + 1}`, kind: 'statement', title: '场景', narration: '第一句第二句',
        subtitleSegments: [{text: '旧字幕一', startSeconds: 0, endSeconds: 1}, {text: '旧字幕二', startSeconds: 1, endSeconds: 2}],
        plannedDurationSeconds: 5, sourceClaimIds: ['C01'], data: {body: '事实'},
      })), timeline: {fps: 30, width: 1920, height: 1080, entries: []},
    };
    const narration = spec.scenes.map((scene) => ({sceneId: scene.id, file: `audio/${scene.id}.mp3`, finalDurationSeconds: 4, cueSegments: [
      {cueId: 'c1', text: '第一句', startSeconds: 0, endSeconds: 1.25},
      {cueId: 'c2', text: '第二句', startSeconds: 1.25, endSeconds: 4},
    ]}));
    const updated = buildUpdatedRenderProps({spec, narration, musicAsset: 'audio/music.mp3'});
    expect(updated.scenes[0].subtitleSegments).toEqual([
      {text: '第一句', startSeconds: 0, endSeconds: 1.25},
      {text: '第二句', startSeconds: 1.25, endSeconds: 4},
    ]);
  });

  it('derives every referenced image and audio asset without duplicates', () => {
    expect(deriveRequiredMediaAssets({
      scenes: [
        {id: 'S01', imageAsset: 'images/a.png', narrationAsset: 'audio/narration/final/s01.mp3'},
        {id: 'S02', imageAsset: 'images/a.png'},
      ],
      musicAsset: 'audio/music/ambient-bed.mp3',
    })).toEqual([
      {kind: 'image', file: 'images/a.png', sceneId: 'S01'},
      {kind: 'audio', file: 'audio/narration/final/s01.mp3', sceneId: 'S01'},
      {kind: 'audio', file: 'audio/music/ambient-bed.mp3', sceneId: null},
    ]);
  });

  it('updates narration paths and extends the render timeline from measured audio', () => {
    const spec = {
      metadata: {title: 'Demo', language: 'zh-CN', author: 'Test'},
      claims: [{id: 'C01', statement: '事实', sourceQuote: '事实原文', sourceLocator: '第一段', claimType: 'fact'}],
      scenes: Array.from({length: 6}, (_, index) => ({
        id: `S0${index + 1}`,
        kind: index === 0 ? 'hook' : index === 5 ? 'conclusion' : 'statement',
        title: `场景 ${index + 1}`,
        narration: '旁白',
        subtitleSegments: [{text: '字幕', startSeconds: 0, endSeconds: 1}],
        plannedDurationSeconds: 2,
        sourceClaimIds: ['C01'],
        data: index === 0
          ? {keyMessage: '开场'}
          : index === 5
            ? {summary: '结论'}
            : {body: '事实'},
      })),
      timeline: {fps: 30, width: 1920, height: 1080, entries: []},
    };
    const narration = spec.scenes.map((scene, index) => ({
      sceneId: scene.id,
      file: `audio/narration/final/s${String(index + 1).padStart(2, '0')}.mp3`,
      finalDurationSeconds: index === 0 ? 3 : 1,
    }));
    const updated = buildUpdatedRenderProps({spec, narration, musicAsset: 'audio/music/ambient-bed.mp3'});
    expect(updated.scenes[0].narrationAsset).toBe('audio/narration/final/s01.mp3');
    expect(updated.scenes[0].plannedDurationSeconds).toBe(3.4);
    expect(updated.scenes[0].subtitleSegments.at(-1).endSeconds).toBe(3);
    expect(updated.timeline.entries[0].endFrame).toBe(102);
    expect(updated.timeline.entries[1].startFrame).toBe(102);
    expect(updated.musicAsset).toBe('audio/music/ambient-bed.mp3');
  });
  it('keeps rounded planned durations below their integer timeline frame budget', () => {
    const spec = {
      metadata: {title: 'Rounding', language: 'zh-CN', author: 'Test'},
      claims: [{id: 'C01', statement: '事实', sourceQuote: '事实原文', sourceLocator: '第一段', claimType: 'fact'}],
      scenes: Array.from({length: 6}, (_, index) => ({
        id: `S0${index + 1}`,
        kind: index === 0 ? 'hook' : index === 5 ? 'conclusion' : 'statement',
        title: `场景 ${index + 1}`,
        narration: '旁白',
        subtitleSegments: [{text: '字幕', startSeconds: 0, endSeconds: 1}],
        plannedDurationSeconds: 14,
        sourceClaimIds: ['C01'],
        data: index === 0 ? {keyMessage: '开场'} : index === 5 ? {summary: '结论'} : {body: '事实'},
      })),
      timeline: {fps: 30, width: 1920, height: 1080, entries: []},
    };
    const narration = spec.scenes.map((scene) => ({
      sceneId: scene.id,
      file: `audio/narration/final/${scene.id}.mp3`,
      finalDurationSeconds: 13.666,
    }));
    const updated = buildUpdatedRenderProps({spec, narration, musicAsset: 'audio/music/ambient-bed.mp3'});
    updated.scenes.forEach((scene, index) => {
      const entry = updated.timeline.entries[index];
      expect(Math.ceil(scene.plannedDurationSeconds * updated.timeline.fps)).toBeLessThanOrEqual(
        entry.endFrame - entry.startFrame,
      );
    });
  });

  it('blocks formal media when required assets are missing, unsafe, or hash-mismatched', async () => {
    const result = await validateResearchMediaAssets({
      directory: '/project',
      spec: {
        scenes: [
          {id: 'S01', narrationAsset: 'audio/narration/final/s01.mp3'},
          {id: 'S02'},
        ],
      },
      ledger: {
        assets: [{file: 'audio/narration/final/s01.mp3', kind: 'audio', sha256: 'wrong'}],
      },
      readAsset: async () => Buffer.from('audio'),
      probeAsset: async () => ({streams: [{codec_type: 'audio'}]}),
    });
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.stringMatching(/S02.*narration/i),
      expect.stringMatching(/music/i),
      expect.stringMatching(/hash/i),
    ]));
  });

  it('falls back to native infographics when optional images are unavailable', async () => {
    const result = await removeUnavailableImages({
      spec: {scenes: [{id: 'S01', imageAsset: 'images/missing.png'}, {id: 'S02'}]},
      publicDirectory: '/project/public',
      assetExists: async () => false,
    });
    expect(result.spec.scenes[0].imageAsset).toBeUndefined();
    expect(result.fallbacks).toEqual([{sceneId: 'S01', file: 'images/missing.png'}]);
  });
});
