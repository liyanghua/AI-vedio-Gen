import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ProjectStore} from '../server/services/project-store.ts';
import {RevisionService} from '../server/services/revision-service.ts';

const usage = 'npm run video:quality:refresh -- --project <continuity-revision-id>';

export const qualityRefreshProjectIdFromArgs = (args: readonly string[]): string => {
  const index = args.indexOf('--project');
  const projectId = index === -1 ? undefined : args[index + 1];
  if (!projectId) throw new Error(`Usage: ${usage}`);
  return projectId;
};

export const refreshContinuityQualityFromCli = async ({
  root,
  args,
}: {
  root: string;
  args: readonly string[];
}) => {
  const projectId = qualityRefreshProjectIdFromArgs(args);
  const projectStore = new ProjectStore({root});
  return new RevisionService({root, projectStore}).refreshContinuityQuality(projectId);
};

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  void refreshContinuityQualityFromCli({root, args: process.argv.slice(2)})
    .then((result) => process.stdout.write(
      `Refreshed continuity quality: ${result.projectId}, ${result.beatCount} Beats, input ${result.inputHash}.\n`,
    ))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
