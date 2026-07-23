import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {advanceProjectState, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {readJson, writeJsonAtomic} from './lib/research-video-files.mjs';
import {validatePreviewReview} from './lib/research-video-preview-review.mjs';
import {canonicalJsonHash} from './lib/canonical-json-hash.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:approve-preview -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory, formal: true});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  if (checked.state.status !== 'awaiting_preview_approval') {
    throw new Error(`video:approve-preview requires state awaiting_preview_approval, received ${checked.state.status}.`);
  }
  const planningSource = await readJson(path.join(directory, 'planning-bundle.json'));
  const beatIds = planningSource.schemaVersion === 2
    ? planningSource.beats.map((beat) => beat.id)
    : checked.renderProps.scenes.map((scene) => scene.id);
  const inputHash = canonicalJsonHash(planningSource);
  const [review, quality] = await Promise.all([
    readJson(path.join(directory, 'preview-review.json')).catch(() => null),
    readJson(path.join(directory, 'quality-report.json')).catch(() => null),
  ]);
  const reviewIssues = validatePreviewReview({review, projectId, inputHash, beatIds, quality});
  if (reviewIssues.length > 0) throw new Error(`Preview approval blocked:\n- ${reviewIssues.join('\n- ')}`);
  const nextState = advanceProjectState(checked.state, 'qc_passed', {
    inputHash,
    approvedBy: 'user',
  });
  await writeJsonAtomic(path.join(directory, 'state.json'), nextState);
  process.stdout.write(`Approved research video preview: ${projectId}.\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
