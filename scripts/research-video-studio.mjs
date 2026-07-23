import {execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildResearchStudioArgs} from './lib/research-video-render.mjs';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {resolveProjectDirectory} from './lib/research-video-project.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:studio -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  const packageJsonPath = require.resolve('@remotion/cli/package.json');
  const cli = path.join(path.dirname(packageJsonPath), 'remotion-cli.js');
  const child = execFile(process.execPath, [cli, ...buildResearchStudioArgs({
    propsPath: path.join(directory, 'render-props.json'),
    publicDir: path.join(directory, 'public'),
  })], {cwd: root});
  child.stdout?.pipe(process.stdout);
  child.stderr?.pipe(process.stderr);
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (value) => resolve(value ?? 1));
  });
  if (code !== 0) throw new Error(`Remotion Studio exited with code ${code}.`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
