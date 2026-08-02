import {describe, expect, it} from 'vitest';
import {qualityRefreshProjectIdFromArgs} from './research-video-quality-refresh';

describe('research-video-quality-refresh CLI', () => {
  it('reads the continuity target project from the documented flag', () => {
    expect(qualityRefreshProjectIdFromArgs(['--project', 'agent-report-01-r12'])).toBe('agent-report-01-r12');
  });

  it('rejects a missing target project id before reading project files', () => {
    expect(() => qualityRefreshProjectIdFromArgs([])).toThrow('npm run video:quality:refresh -- --project <continuity-revision-id>');
    expect(() => qualityRefreshProjectIdFromArgs(['--project'])).toThrow('npm run video:quality:refresh -- --project <continuity-revision-id>');
  });
});
