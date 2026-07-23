import {execFile} from 'node:child_process';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {validateResearchMediaAssets} from './lib/research-video-media.mjs';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {resolveProjectDirectory} from './lib/research-video-project.mjs';
import {readJson} from './lib/research-video-files.mjs';
import {validateDirectorQuality, validateQualityReport} from './lib/research-video-quality.mjs';
import {canonicalJsonHash} from './lib/canonical-json-hash.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = process.argv.indexOf('--project');
const projectId = index === -1 ? null : process.argv[index + 1];

const run = async () => {
  if (!projectId) throw new Error('Usage: npm run video:check -- --project <id>');
  const directory = resolveProjectDirectory(root, projectId);
  const formal = process.argv.includes('--formal');
  const result = await checkResearchVideoProject({directory, formal});
  if (!result.ok) throw new Error(`Research video package is invalid:\n- ${result.issues.join('\n- ')}`);
  if (formal) {
    if (!['assets_ready', 'preview_ready', 'technical_qc_passed', 'awaiting_preview_approval', 'qc_passed', 'final_ready'].includes(result.state.status)) {
      throw new Error(`Formal media preflight requires assets_ready or later, received ${result.state.status}.`);
    }
    const ledger = await readJson(path.join(directory, 'assets.json'));
    const media = await validateResearchMediaAssets({
      directory,
      spec: result.renderProps,
      ledger,
      probeAsset: async (filePath) => {
        const {stdout} = await execFileAsync('ffprobe', [
          '-v', 'error', '-show_streams', '-show_format', '-of', 'json', filePath,
        ]);
        return JSON.parse(stdout);
      },
    });
    if (!media.ok) throw new Error(`Research video media preflight failed:\n- ${media.issues.join('\n- ')}`);
    const planning = await readJson(path.join(directory, 'planning-bundle.json')).catch(() => null);
    if (planning?.schemaVersion === 2) {
      const quality = await readJson(path.join(directory, 'quality-report.json')).catch(() => null);
      const qualityIssues = validateQualityReport({
        report: quality,
        beats: planning.beats,
        director: result.renderProps.director,
        planningHash: result.renderProps.director?.planningHash,
        motionProgram: result.renderProps.motionProgram,
        ignoreTechnicalMedia: ['approved', 'assets_ready'].includes(result.state.status),
      });
      if (qualityIssues.length) throw new Error(`Research video quality gate failed:\n- ${qualityIssues.join('\n- ')}`);
      const directorIssues = validateDirectorQuality({
        beats: planning.beats,
        director: result.renderProps.director,
        planningHash: canonicalJsonHash(planning),
        motionProgram: result.renderProps.motionProgram,
      });
      if (directorIssues.length) throw new Error(`Research video director gate failed:\n- ${directorIssues.join('\n- ')}`);
    }
  }
  console.log(`Research video package OK: ${projectId}, state ${result.state.status}.`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
