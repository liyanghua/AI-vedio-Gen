import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {tsImport} from 'tsx/esm/api';

export const createDraftArtifacts = ({projectId, title}) => ({
  brief: {
    schemaVersion: 1,
    status: 'draft',
    projectId,
    title,
    audience: [],
    questions: [],
    coreMessage: '',
    terminology: [],
    cta: null,
  },
  claims: [],
  storyboard: {schemaVersion: 1, projectId, scenes: []},
  imagePrompts: {schemaVersion: 1, projectId, prompts: []},
  subtitles: {schemaVersion: 1, projectId, scenes: []},
  timeline: {schemaVersion: 1, fps: 30, width: 1920, height: 1080, entries: []},
  assets: {schemaVersion: 1, projectId, disclosure: [], assets: []},
});

export const validateResearchPackage = ({
  project,
  state,
  claims,
  renderProps,
  formal,
  renderPropsHash,
}) => {
  const issues = [];
  if (!project || project.schemaVersion !== 1) {
    issues.push('project.json must use schemaVersion 1.');
  }
  if (formal && !['approved', 'assets_ready', 'preview_ready', 'technical_qc_passed', 'awaiting_preview_approval', 'qc_passed', 'final_ready'].includes(state?.status)) {
    issues.push('Project must be approved before formal asset generation or rendering.');
  }
  if (formal && !renderProps) issues.push('render-props.json is required.');
  if (!Array.isArray(claims)) issues.push('claims.json must contain an array.');
  if (
    formal &&
    Array.isArray(claims) &&
    renderProps?.claims &&
    JSON.stringify(claims) !== JSON.stringify(renderProps.claims)
  ) {
    issues.push('claims.json must exactly match the claims embedded in render-props.json.');
  }
  if (
    formal &&
    renderPropsHash &&
    ['awaiting_preview_approval', 'qc_passed', 'final_ready'].includes(state?.status) &&
    state?.stages?.preview_ready?.inputHash !== renderPropsHash
  ) {
    issues.push('Stale preview: preview input hash does not match current render props.');
  }
  return {ok: issues.length === 0, issues};
};

export const validatePlanningArtifacts = ({
  brief,
  claims,
  storyboard,
  renderProps,
  narration,
}) => {
  const issues = [];
  if (brief?.status !== 'complete') issues.push('brief.json status must be complete.');
  if (!Array.isArray(brief?.audience) || brief.audience.length === 0) issues.push('brief.json must define an audience.');
  if (!Array.isArray(brief?.questions) || brief.questions.length === 0) issues.push('brief.json must define viewer questions.');
  if (!brief?.coreMessage) issues.push('brief.json must define a core message.');
  if (!Array.isArray(claims) || claims.length === 0) issues.push('claims.json must contain evidence.');
  if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length < 6 || storyboard.scenes.length > 14) {
    issues.push('storyboard.json must contain 6-14 scenes.');
  }
  if (!renderProps) issues.push('render-props.json is required.');
  if (renderProps && JSON.stringify(claims) !== JSON.stringify(renderProps.claims)) {
    issues.push('claims.json must match render-props.json.');
  }
  const storyboardIds = (storyboard?.scenes ?? []).map((scene) => scene.id);
  const renderIds = (renderProps?.scenes ?? []).map((scene) => scene.id);
  if (JSON.stringify(storyboardIds) !== JSON.stringify(renderIds)) {
    issues.push('storyboard.json scene order must match render-props.json.');
  }
  if (!String(narration ?? '').trim()) issues.push('narration.txt must not be empty.');
  return {ok: issues.length === 0, issues};
};

const loadResearchSchema = async () => {
  const sourcePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../src/ResearchVideo/schema.ts',
  );
  return tsImport(pathToFileURL(sourcePath).href, import.meta.url);
};

const readJson = async (directory, file) =>
  JSON.parse(await readFile(path.join(directory, file), 'utf8'));

export const checkResearchVideoProject = async ({directory, formal = false}) => {
  const issues = [];
  let project;
  let state;
  let claims;
  let renderProps;
  try {
    [project, state, claims, renderProps] = await Promise.all([
      readJson(directory, 'project.json'),
      readJson(directory, 'state.json'),
      readJson(directory, 'claims.json'),
      readJson(directory, 'render-props.json'),
    ]);
  } catch (error) {
    return {ok: false, issues: [`Project JSON load failed: ${error instanceof Error ? error.message : String(error)}`]};
  }
  const renderPropsHash = createHash('sha256').update(JSON.stringify(renderProps)).digest('hex');
  issues.push(...validateResearchPackage({project, state, claims, renderProps, formal, renderPropsHash}).issues);
  if (renderProps) {
    try {
      const {researchVideoSchema} = await loadResearchSchema();
      researchVideoSchema.parse(renderProps);
    } catch (error) {
      issues.push(`render-props.json validation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return {ok: issues.length === 0, issues, project, state, claims, renderProps};
};
