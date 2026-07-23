import {describe, expect, it} from 'vitest';
import {generateBeatImageCandidates, selectImageCandidate} from './research-video-images.mjs';

const png = (width = 1920, height = 1080) => {
  const value = Buffer.alloc(1200);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(value, 0);
  value.writeUInt32BE(width, 16);
  value.writeUInt32BE(height, 20);
  return value;
};

describe('research video image candidates', () => {
  it('generates two validated candidates and records auditable metadata', async () => {
    let calls = 0;
    const result = await generateBeatImageCandidates({
      beat: {id: 'beat-1', message: '团队协作', assetRequest: {prompt: '真实企业团队协作，无文字', required: true, candidates: 2}},
      model: 'image-model', provider: 'OpenRouter',
      requestImage: async () => { calls += 1; return {buffer: png(), mediaType: 'image/png', usage: {images: 1}, sourceWidth: 1600, sourceHeight: 1000, attempts: 2}; },
    });
    expect(calls).toBe(2);
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]).toMatchObject({beatId: 'beat-1', width: 1920, height: 1080, sourceWidth: 1600, sourceHeight: 1000, attempts: 2, model: 'image-model', selected: true});
    expect(result.candidates[1].selected).toBe(false);
  });

  it('blocks a required image and permits an optional fallback when every candidate fails', async () => {
    const requestImage = async () => ({buffer: png(1000, 1000), mediaType: 'image/png'});
    await expect(generateBeatImageCandidates({beat: {id: 'required', message: 'x', assetRequest: {prompt: 'p', required: true, candidates: 2}}, model: 'm', provider: 'p', requestImage})).rejects.toMatchObject({code: 'REQUIRED_IMAGE_MISSING'});
    await expect(generateBeatImageCandidates({beat: {id: 'optional', message: 'x', assetRequest: {prompt: 'p', required: false, candidates: 2}}, model: 'm', provider: 'p', requestImage})).resolves.toMatchObject({candidates: [], fallback: true});
  });

  it('switches the selected candidate without discarding alternatives', () => {
    const selected = selectImageCandidate([{candidateId: 'a', selected: true}, {candidateId: 'b', selected: false}], 'b');
    expect(selected).toEqual([{candidateId: 'a', selected: false}, {candidateId: 'b', selected: true}]);
  });
});
