import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkResearchVideoProject, validatePlanningArtifacts} from './lib/research-video-package.mjs';
import {advanceProjectState, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {readJson, sha256Json, writeJsonAtomic} from './lib/research-video-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:plan-ready -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  if (checked.state.status !== 'ingested') {
    throw new Error(`video:plan-ready requires state ingested, received ${checked.state.status}.`);
  }
  const [brief, storyboard, narration] = await Promise.all([
    readJson(path.join(directory, 'brief.json')),
    readJson(path.join(directory, 'storyboard.json')),
    readFile(path.join(directory, 'narration.txt'), 'utf8'),
  ]);
  const planning = validatePlanningArtifacts({
    brief,
    claims: checked.claims,
    storyboard,
    renderProps: checked.renderProps,
    narration,
  });
  if (!planning.ok) throw new Error(`Planning package is incomplete:\n- ${planning.issues.join('\n- ')}`);
  const hash = sha256Json({brief, claims: checked.claims, storyboard, renderProps: checked.renderProps});
  const planned = advanceProjectState(checked.state, 'planned', {outputHash: hash});
  const awaiting = advanceProjectState(planned, 'awaiting_approval', {inputHash: hash});
  await writeJsonAtomic(path.join(directory, 'state.json'), awaiting);
  process.stdout.write(`Planning package awaits approval: ${projectId}.\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
