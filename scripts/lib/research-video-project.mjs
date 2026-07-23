import {createHash} from 'node:crypto';
import {access, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import mammoth from 'mammoth';
import {createDraftArtifacts} from './research-video-package.mjs';

export const PROJECT_STATES = [
  'created',
  'ingested',
  'planned',
  'awaiting_approval',
  'approved',
  'assets_ready',
  'preview_ready',
  'technical_qc_passed',
  'awaiting_preview_approval',
  'qc_passed',
  'final_ready',
];

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const now = () => new Date().toISOString();

export const validateProjectId = (value) => {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(value)) {
    throw new Error('Invalid project id: use 2-63 lowercase letters, digits, and hyphens.');
  }
  return value;
};

export const resolveProjectDirectory = (root, projectId) =>
  path.join(root, 'video-projects', validateProjectId(projectId));

const normalizeText = (text) => text.replace(/\r\n?/g, '\n').trim();

const extractPdfText = async (filePath) => {
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(await readFile(filePath));
  const document = await getDocument({data, useWorkerFetch: false, isEvalSupported: false}).promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    pages.push(`<!-- page:${pageNumber} -->\n${text}`);
  }
  const normalized = normalizeText(pages.join('\n\n'));
  if (normalized.replace(/<!-- page:\d+ -->/g, '').trim().length < 20) {
    throw new Error('OCR_REQUIRED: PDF does not contain enough extractable text.');
  }
  return normalized;
};

export const normalizeDocument = async (filePath) => {
  const extension = path.extname(filePath).toLowerCase();
  let text;
  let format;
  if (extension === '.md' || extension === '.markdown') {
    text = await readFile(filePath, 'utf8');
    format = 'markdown';
  } else if (extension === '.txt') {
    text = await readFile(filePath, 'utf8');
    format = 'text';
  } else if (extension === '.docx') {
    const result = await mammoth.convertToMarkdown({path: filePath});
    text = result.value;
    format = 'docx';
  } else if (extension === '.pdf') {
    text = await extractPdfText(filePath);
    format = 'pdf';
  } else {
    throw new Error('Supported input formats are PDF, DOCX, Markdown, and TXT.');
  }
  const normalized = normalizeText(text);
  if (normalized.length < 20) throw new Error('Document contains too little extractable text.');
  return {format, text: normalized, sha256: sha256(normalized)};
};

export const createInitialState = () => ({
  schemaVersion: 1,
  status: 'created',
  history: [{status: 'created', at: now()}],
  stages: {created: {completedAt: now()}},
});

export const advanceProjectState = (state, nextStatus, stage = {}) => {
  const currentIndex = PROJECT_STATES.indexOf(state.status);
  const nextIndex = PROJECT_STATES.indexOf(nextStatus);
  const legacyPreviewCompletion = state.status === 'preview_ready' && nextStatus === 'qc_passed';
  if (!legacyPreviewCompletion && nextIndex !== currentIndex + 1) {
    throw new Error(`Invalid state transition: ${state.status} -> ${nextStatus}.`);
  }
  const at = now();
  const {lastError: _lastError, ...currentState} = state;
  void _lastError;
  return {
    ...currentState,
    status: nextStatus,
    history: [...state.history, {status: nextStatus, at}],
    stages: {...state.stages, [nextStatus]: {...stage, completedAt: at}},
  };
};

export const recordProjectFailure = (state, stage, error) => ({
  ...state,
  lastError: {
    stage,
    message: error instanceof Error ? error.message : String(error),
    at: now(),
  },
  stages: {
    ...state.stages,
    [stage]: {
      ...(state.stages[stage] ?? {}),
      failedAt: now(),
      error: error instanceof Error ? error.message : String(error),
    },
  },
});

const writeJson = (filePath, value) =>
  writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);

export const createResearchVideoProject = async ({root, inputPath, projectId}) => {
  const id = validateProjectId(projectId);
  await access(inputPath);
  const normalized = await normalizeDocument(inputPath);
  const projectsDir = path.join(root, 'video-projects');
  await mkdir(projectsDir, {recursive: true});
  const targetDirectory = resolveProjectDirectory(root, id);
  try {
    await access(targetDirectory);
    throw new Error(`Project already exists: ${id}.`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Project already exists')) throw error;
  }
  const stagedDirectory = await mkdtemp(path.join(projectsDir, `.${id}-`));
  try {
    for (const directory of [
      'source',
      'public/audio/narration/raw',
      'public/audio/narration/final',
      'public/audio/music',
      'public/images',
      'public/fonts',
      'outputs',
    ]) await mkdir(path.join(stagedDirectory, directory), {recursive: true});
    for (const fontFile of ['NotoSansSC-VariableFont_wght.ttf', 'OFL.txt']) {
      await cp(
        path.join(root, 'public/fonts', fontFile),
        path.join(stagedDirectory, 'public/fonts', fontFile),
      );
    }
    const sourceName = `original${path.extname(inputPath).toLowerCase()}`;
    await cp(inputPath, path.join(stagedDirectory, 'source', sourceName));
    await writeFile(path.join(stagedDirectory, 'source/normalized.md'), `${normalized.text}\n`);
    const title = path.basename(inputPath, path.extname(inputPath));
    const project = {
      schemaVersion: 1,
      id,
      title,
      language: 'zh-CN',
      createdAt: now(),
      source: {file: `source/${sourceName}`, format: normalized.format, sha256: normalized.sha256},
      output: {width: 1920, height: 1080, fps: 30, targetDurationSeconds: [180, 360]},
      approvalRequired: true,
    };
    const drafts = createDraftArtifacts({projectId: id, title});
    const state = advanceProjectState(createInitialState(), 'ingested', {inputHash: normalized.sha256});
    await Promise.all([
      writeJson(path.join(stagedDirectory, 'project.json'), project),
      writeJson(path.join(stagedDirectory, 'brief.json'), drafts.brief),
      writeJson(path.join(stagedDirectory, 'claims.json'), drafts.claims),
      writeJson(path.join(stagedDirectory, 'storyboard.json'), drafts.storyboard),
      writeJson(path.join(stagedDirectory, 'image-prompts.json'), drafts.imagePrompts),
      writeJson(path.join(stagedDirectory, 'subtitles.json'), drafts.subtitles),
      writeJson(path.join(stagedDirectory, 'timeline.json'), drafts.timeline),
      writeJson(path.join(stagedDirectory, 'render-props.json'), null),
      writeJson(path.join(stagedDirectory, 'state.json'), state),
      writeJson(path.join(stagedDirectory, 'assets.json'), drafts.assets),
      writeFile(path.join(stagedDirectory, 'narration.txt'), ''),
      writeFile(path.join(stagedDirectory, 'shot-list.csv'), 'scene_id,kind,title,narration,source_claim_ids\n'),
    ]);
    await rename(stagedDirectory, targetDirectory);
    return {directory: targetDirectory, project, state};
  } finally {
    await rm(stagedDirectory, {recursive: true, force: true});
  }
};
