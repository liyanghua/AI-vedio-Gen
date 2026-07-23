import {execFile} from 'node:child_process';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {hashPlanningBundle} from '../server/core';
import {ProjectStore} from '../server/services/project-store';
import {RevisionService} from '../server/services/revision-service';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valueAfter = (flag: string) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] ?? null;
};

const run = async () => {
  const projectId = valueAfter('--project');
  const beatsValue = valueAfter('--beats');
  if (!projectId || !beatsValue) throw new Error('Usage: npm run video:images -- --project <id> --beats <beat-a,beat-b>');
  const beatIds = beatsValue.split(',').map((value) => value.trim()).filter(Boolean);
  const store = new ProjectStore({root});
  const planning = await store.loadPlanningSource(projectId);
  if (planning?.schemaVersion !== 2) throw new Error('Image regeneration requires PlanningBundle V2.');
  const revision = await new RevisionService({root, projectStore: store})
    .createImageRegeneration(projectId, hashPlanningBundle(planning), beatIds);
  const child = await execFileAsync(process.execPath, [
    path.join(root, 'scripts/research-video-images.mjs'), '--project', revision.projectId,
  ], {cwd: root, env: process.env, maxBuffer: 10 * 1024 * 1024});
  process.stdout.write(child.stdout);
  process.stderr.write(child.stderr);
  process.stdout.write(`Image regeneration revision: ${revision.projectId}\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
