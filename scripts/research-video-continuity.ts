import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hashPlanningBundle} from '../server/core/index.ts';
import {ProjectStore} from '../server/services/project-store.ts';
import {RevisionService} from '../server/services/revision-service.ts';

export const continuityProjectIdFromArgs = (args: readonly string[]): string => {
  const index = args.indexOf('--project');
  const projectId = index === -1 ? undefined : args[index + 1];
  if (!projectId) throw new Error('Usage: npm run video:continuity -- --project <source-id>');
  return projectId;
};

export const createContinuityRevisionFromCli = async ({
  root,
  args,
}: {
  root: string;
  args: readonly string[];
}) => {
  const projectId = continuityProjectIdFromArgs(args);
  const projectStore = new ProjectStore({root});
  const planning = await projectStore.loadPlanningSource(projectId);
  if (!planning) throw new Error(`Project ${projectId} has no planning bundle.`);
  return new RevisionService({root, projectStore}).createContinuityRevision(projectId, hashPlanningBundle(planning));
};

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  void createContinuityRevisionFromCli({root, args: process.argv.slice(2)})
    .then((revision) => process.stdout.write(`Created continuity revision: ${revision.projectId}.\n`))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
