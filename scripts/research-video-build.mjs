import {execFile} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readJson} from './lib/research-video-files.mjs';
import {resolveProjectDirectory} from './lib/research-video-project.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const runStage = async (script, args) => {
  const child = execFile(process.execPath, [path.join(root, 'scripts', script), ...args], {cwd: root});
  child.stdout?.pipe(process.stdout);
  child.stderr?.pipe(process.stderr);
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (value) => resolve(value ?? 1));
  });
  if (code !== 0) throw new Error(`${script} exited with code ${code}.`);
};

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:build -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  let state = await readJson(path.join(directory, 'state.json'));
  if (state.status === 'approved') {
    await runStage('research-video-assets.mjs', ['--project', projectId]);
    state = await readJson(path.join(directory, 'state.json'));
  }
  if (state.status === 'assets_ready') {
    await runStage('research-video-render.mjs', ['--preview', '--project', projectId]);
    state = await readJson(path.join(directory, 'state.json'));
  }
  if (state.status === 'awaiting_preview_approval') {
    throw new Error(`Preview is ready for ${projectId}; approve it with npm run video:approve-preview -- --project ${projectId} before final rendering.`);
  }
  if (state.status === 'qc_passed') {
    await runStage('research-video-render.mjs', ['--final', '--project', projectId]);
    state = await readJson(path.join(directory, 'state.json'));
  }
  if (state.status !== 'final_ready') {
    throw new Error(`Cannot continue video build from state ${state.status}. Approve the plan first or inspect state.json.lastError.`);
  }
  process.stdout.write(`Research video build complete: ${projectId}.\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
