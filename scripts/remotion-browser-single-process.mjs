#!/usr/bin/env node

import {spawn} from 'node:child_process';
import {buildSingleProcessBrowserArgs} from './lib/brand-browser.mjs';

const executable = process.env.REMOTION_REAL_BROWSER_EXECUTABLE;
if (!executable) {
  console.error('REMOTION_REAL_BROWSER_EXECUTABLE is not set.');
  process.exit(1);
}

const child = spawn(
  executable,
  buildSingleProcessBrowserArgs(process.argv.slice(2)),
  {
    env: process.env,
    stdio: 'inherit',
  },
);

child.once('error', (error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

child.once('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? 1;
});
