import {describe, expect, it} from 'vitest';
import {validateBrandRenderProbe} from './brand-postflight.mjs';

const probe = {
  format: {duration: '263.1', size: '1234567'},
  streams: [
    {
      codec_type: 'video',
      codec_name: 'h264',
      width: 1920,
      height: 1080,
      avg_frame_rate: '30/1',
    },
    {codec_type: 'audio', codec_name: 'aac'},
  ],
};

describe('validateBrandRenderProbe', () => {
  it('accepts a final H264/AAC 1080p render near the manifest duration', () => {
    expect(
      validateBrandRenderProbe({
        probe,
        mode: 'final',
        expectedDurationSeconds: 263.1,
      }),
    ).toEqual([]);
  });

  it('rejects missing audio, wrong resolution, and stale duration', () => {
    const invalid = {
      format: {duration: '250', size: '1'},
      streams: [{...probe.streams[0], width: 960, height: 540}],
    };
    const issues = validateBrandRenderProbe({
      probe: invalid,
      mode: 'final',
      expectedDurationSeconds: 263.1,
    });

    expect(issues).toContain('Final render must be 1920x1080.');
    expect(issues).toContain('Render must contain an AAC audio stream.');
    expect(issues.some((issue) => issue.includes('duration'))).toBe(true);
  });

  it('allows scaled preview resolution but still requires H264 and AAC streams', () => {
    expect(
      validateBrandRenderProbe({
        probe: {
          ...probe,
          streams: [{...probe.streams[0], width: 960, height: 540}, probe.streams[1]],
        },
        mode: 'preview',
        expectedDurationSeconds: 263.1,
      }),
    ).toEqual([]);
  });
});
