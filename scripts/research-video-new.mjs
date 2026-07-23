import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createResearchVideoProject} from './lib/research-video-project.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valueAfter = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] ?? null;
};

const run = async () => {
  const inputPath = valueAfter('--input');
  const projectId = valueAfter('--project');
  if (!inputPath || !projectId) throw new Error('Usage: npm run video:new -- --input <file> --project <id>');
  const result = await createResearchVideoProject({root, inputPath: path.resolve(inputPath), projectId});
  console.log(`Created ${path.relative(root, result.directory)} in state ${result.state.status}.`);
  console.log('Next: use the research-video-generator Agent to fill the planning package, then approve it.');
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
