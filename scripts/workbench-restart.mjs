#!/usr/bin/env node
import {execFile as execFileCallback, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  classifyPortOwner,
  parseCwdOutput,
  parsePidOutput,
  waitForPortRelease,
} from './lib/workbench-restart.mjs';

const execFile = promisify(execFileCallback);

export const inspectWorkbenchPort = async (port) => {
  let pidOutput = '';
  try {
    ({stdout: pidOutput} = await execFile('lsof', [
      '-nP',
      `-iTCP:${port}`,
      '-sTCP:LISTEN',
      '-Fp',
    ]));
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 1) return null;
    throw error;
  }
  const pid = parsePidOutput(pidOutput);
  if (pid === null) throw new Error(`无法唯一识别占用端口 ${port} 的进程，已拒绝重启。`);
  const {stdout: cwdOutput} = await execFile('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']);
  const cwd = parseCwdOutput(cwdOutput);
  if (!cwd) throw new Error(`无法识别 PID ${pid} 的工作目录，已拒绝重启。`);
  return {pid, cwd};
};

export const startWorkbench = ({root, port}) => new Promise((resolve, reject) => {
  const child = spawn('npm', ['run', 'workbench:start'], {
    cwd: root,
    env: {...process.env, WORKBENCH_PORT: String(port)},
    stdio: 'inherit',
  });
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (signal) reject(new Error(`Workbench 被信号 ${signal} 终止。`));
    else resolve(code ?? 1);
  });
});

export const runSafeRestart = async ({
  root = process.cwd(),
  port = Number(process.env.WORKBENCH_PORT ?? 4179),
  inspect = inspectWorkbenchPort,
  terminate = process.kill,
  start = startWorkbench,
} = {}) => {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error('WORKBENCH_PORT 必须是 1-65535 的整数。');
  }
  const resolvedRoot = path.resolve(root);
  const owner = await inspect(port);
  const classification = classifyPortOwner({root: resolvedRoot, owner});
  if (classification.kind === 'foreign') {
    throw new Error(`端口 ${port} 被其他项目占用：PID ${classification.pid}，工作目录 ${classification.cwd}。已拒绝终止。`);
  }
  if (classification.kind === 'same-workspace') {
    terminate(classification.pid, 'SIGTERM');
    await waitForPortRelease({inspect: () => inspect(port)});
  }
  return start({root: resolvedRoot, port});
};

const isDirectInvocation = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectInvocation) {
  runSafeRestart().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
