import {describe, expect, it} from 'vitest';
import {continuityProjectIdFromArgs} from './research-video-continuity';

describe('research-video-continuity CLI', () => {
  it('reads the source project id from the documented flag', () => {
    expect(continuityProjectIdFromArgs(['--project', 'agent-report-01-r11'])).toBe('agent-report-01-r11');
  });

  it('rejects a missing source project id without creating a revision', () => {
    expect(() => continuityProjectIdFromArgs([])).toThrow('npm run video:continuity -- --project <source-id>');
    expect(() => continuityProjectIdFromArgs(['--project'])).toThrow('npm run video:continuity -- --project <source-id>');
  });
});
