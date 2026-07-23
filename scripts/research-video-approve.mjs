import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {advanceProjectState, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {sha256Json, writeJsonAtomic} from './lib/research-video-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:approve -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  if (checked.state.status !== 'awaiting_approval') {
    throw new Error(`video:approve requires state awaiting_approval, received ${checked.state.status}.`);
  }
  const nextState = advanceProjectState(checked.state, 'approved', {
    inputHash: sha256Json(checked.renderProps),
    approvedBy: 'user',
  });
  await writeJsonAtomic(path.join(directory, 'state.json'), nextState);
  process.stdout.write(`Approved research video plan: ${projectId}.\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
