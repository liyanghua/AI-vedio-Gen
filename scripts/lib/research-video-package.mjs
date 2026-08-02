import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {tsImport} from 'tsx/esm/api';

const canonicalJson = (value, ancestors = new Set()) => {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Only finite JSON numbers can be hashed.');
    return JSON.stringify(value);
  }
  if (typeof value !== 'object') throw new TypeError('Canonical hash input must contain only JSON values.');
  if (ancestors.has(value)) throw new TypeError('Canonical hash input must not be cyclic.');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item, ancestors)).join(',')}]`;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) throw new TypeError('Canonical hash input must contain plain JSON objects.');
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key], ancestors)}`).join(',')}}`;
  } finally {
    ancestors.delete(value);
  }
};

export const hashCanonicalJson = (value) => createHash('sha256').update(canonicalJson(value)).digest('hex');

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
  continuityPlan,
  expectedBoundaryCount,
  expectedSceneIds,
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
  if (formal && renderProps?.continuityPlan && !continuityPlan) {
    issues.push('continuity-plan.json is required when render-props.json embeds a continuity plan.');
  }
  if (formal && continuityPlan) {
    const boundaryCount = Array.isArray(expectedSceneIds) ? Math.max(0, expectedSceneIds.length - 1) : expectedBoundaryCount;
    if (!Array.isArray(continuityPlan.boundaries) || continuityPlan.boundaries.length !== boundaryCount) {
      issues.push(`continuity-plan.json must contain exactly ${boundaryCount} adjacent Beat boundaries.`);
    }
    if (Array.isArray(expectedSceneIds) && Array.isArray(continuityPlan.boundaries)) {
      const expectedPairs = expectedSceneIds.slice(0, -1).map((sceneId, index) => `${sceneId}>${expectedSceneIds[index + 1]}`);
      const actualPairs = continuityPlan.boundaries.map((boundary) => `${boundary?.fromBeatId}>${boundary?.toBeatId}`);
      if (JSON.stringify(actualPairs) !== JSON.stringify(expectedPairs)) issues.push('continuity-plan.json boundaries must be ordered adjacent exact scene pairs.');
    }
    if (JSON.stringify(renderProps?.continuityPlan) !== JSON.stringify(continuityPlan)) {
      issues.push('continuity-plan.json must exactly match the plan embedded in render-props.json.');
    }
    if (renderProps?.continuityHash !== hashCanonicalJson(continuityPlan)) {
      issues.push('Continuity canonical Hash must match the actual continuity-plan.json content.');
    }
    if (!renderProps?.continuityHash || renderProps?.motionProgram?.inputs?.continuityHash !== renderProps.continuityHash) {
      issues.push('Continuity Hash must bind render-props.json to MotionProgram V2.');
    }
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
  let continuityPlan = null;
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
  try { continuityPlan = await readJson(directory, 'continuity-plan.json'); }
  catch (error) { if (error?.code !== 'ENOENT') issues.push(`continuity-plan.json load failed: ${error instanceof Error ? error.message : String(error)}`); }
  issues.push(...validateResearchPackage({project, state, claims, renderProps, formal, renderPropsHash, continuityPlan, expectedSceneIds: (renderProps?.scenes ?? []).map((scene) => scene.id)}).issues);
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
