import path from 'node:path';

export const parsePidOutput = (value) => {
  const pids = String(value).split(/\r?\n/u).filter((line) => /^p\d+$/u.test(line)).map((line) => Number(line.slice(1)));
  return pids.length === 1 && Number.isSafeInteger(pids[0]) ? pids[0] : null;
};

export const parseCwdOutput = (value) => {
  const cwd = String(value).split(/\r?\n/u).find((line) => line.startsWith('n/'));
  return cwd ? cwd.slice(1) : null;
};

export const classifyPortOwner = ({root, owner}) => {
  if (!owner) return {kind: 'free'};
  const expected = path.resolve(root);
  const actual = path.resolve(owner.cwd);
  return actual === expected
    ? {kind: 'same-workspace', pid: owner.pid}
    : {kind: 'foreign', pid: owner.pid, cwd: owner.cwd};
};

export const waitForPortRelease = async ({inspect, timeoutMs = 10_000, intervalMs = 100}) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= timeoutMs) {
    if (!await inspect()) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error('Workbench 端口释放超时。');
};
