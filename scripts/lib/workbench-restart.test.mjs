import {describe, expect, it, vi} from 'vitest';
import {
  classifyPortOwner,
  parseCwdOutput,
  parsePidOutput,
  waitForPortRelease,
} from './workbench-restart.mjs';
import {runSafeRestart} from '../workbench-restart.mjs';

describe('safe Workbench restart', () => {
  it('only allows terminating an owner from the current repository', () => {
    expect(classifyPortOwner({root: '/repo', owner: {pid: 42, cwd: '/repo'}})).toEqual({kind: 'same-workspace', pid: 42});
    expect(classifyPortOwner({root: '/repo', owner: {pid: 43, cwd: '/other'}})).toEqual({kind: 'foreign', pid: 43, cwd: '/other'});
    expect(classifyPortOwner({root: '/repo', owner: null})).toEqual({kind: 'free'});
  });

  it('parses lsof machine output without accepting multiple owners', () => {
    expect(parsePidOutput('p123\n')).toBe(123);
    expect(parsePidOutput('p123\np456\n')).toBeNull();
    expect(parseCwdOutput('p123\nfcwd\nn/repo\n')).toBe('/repo');
  });

  it('times out when the same process keeps the port', async () => {
    const inspect = vi.fn(async () => ({pid: 42, cwd: '/repo'}));
    await expect(waitForPortRelease({inspect, timeoutMs: 2, intervalMs: 0})).rejects.toThrow('端口释放超时');
  });

  it('terminates only the current repository owner before starting', async () => {
    const inspect = vi.fn()
      .mockResolvedValueOnce({pid: 42, cwd: '/repo'})
      .mockResolvedValueOnce(null);
    const terminate = vi.fn();
    const start = vi.fn(async () => 0);
    await expect(runSafeRestart({root: '/repo', port: 4179, inspect, terminate, start})).resolves.toBe(0);
    expect(terminate).toHaveBeenCalledWith(42, 'SIGTERM');
    expect(start).toHaveBeenCalledWith({root: '/repo', port: 4179});
  });

  it('refuses to terminate a foreign port owner', async () => {
    const terminate = vi.fn();
    const start = vi.fn();
    await expect(runSafeRestart({
      root: '/repo',
      port: 4179,
      inspect: vi.fn(async () => ({pid: 99, cwd: '/other'})),
      terminate,
      start,
    })).rejects.toThrow('其他项目');
    expect(terminate).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });
});
