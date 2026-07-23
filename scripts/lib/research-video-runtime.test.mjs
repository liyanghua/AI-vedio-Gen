import {describe, expect, it} from 'vitest';
import {
  buildNarrationAssetName,
  buildResearchAssetLedger,
  safeApiErrorMessage,
} from './research-video-runtime.mjs';

describe('research video asset runtime', () => {
  it('creates deterministic narration file names without using scene ids as paths', () => {
    expect(buildNarrationAssetName(0)).toBe('s01.mp3');
    expect(buildNarrationAssetName(13)).toBe('s14.mp3');
  });

  it('builds a stable asset ledger without secrets', () => {
    const ledger = buildResearchAssetLedger({
      projectId: 'demo',
      model: 'x-ai/grok-voice-tts-1.0',
      voice: 'Ara',
      assets: [{kind: 'audio', file: 'audio/a.mp3', bytes: 5, sha256: 'abc'}],
      generatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(ledger).toEqual(expect.objectContaining({schemaVersion: 1, projectId: 'demo'}));
    expect(JSON.stringify(ledger)).not.toMatch(/api.?key|bearer/i);
  });

  it('redacts provider errors to a bounded message', () => {
    expect(safeApiErrorMessage('{"error":{"message":"bad request"}}')).toBe('bad request');
    expect(safeApiErrorMessage('x'.repeat(1000))).toHaveLength(300);
  });
});
