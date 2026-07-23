import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  advanceProjectState,
  createResearchVideoProject,
  normalizeDocument,
  resolveProjectDirectory,
  recordProjectFailure,
  validateProjectId,
} from './research-video-project.mjs';

const tempDirs = [];
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, {recursive: true, force: true})));
});

const makeRoot = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'research-video-project-'));
  tempDirs.push(root);
  await mkdir(path.join(root, 'public/fonts'), {recursive: true});
  await writeFile(path.join(root, 'public/fonts/NotoSansSC-VariableFont_wght.ttf'), 'font');
  await writeFile(path.join(root, 'public/fonts/OFL.txt'), 'license');
  return root;
};

describe('research video project package', () => {
  it('accepts safe project ids and rejects traversal', () => {
    expect(validateProjectId('market-research-2026')).toBe('market-research-2026');
    expect(() => validateProjectId('../escape')).toThrow(/project id/i);
    expect(() => resolveProjectDirectory('/tmp/root', '/absolute')).toThrow(/project id/i);
  });

  it('normalizes Markdown and text while rejecting unsupported inputs', async () => {
    const root = await makeRoot();
    const markdown = path.join(root, 'report.md');
    await writeFile(markdown, '# 标题\r\n\r\n这是一段长度足够的调研正文，用于验证换行规范化。\r\n');
    await expect(normalizeDocument(markdown)).resolves.toMatchObject({
      format: 'markdown',
      text: '# 标题\n\n这是一段长度足够的调研正文，用于验证换行规范化。',
    });
    const unsupported = path.join(root, 'report.csv');
    await writeFile(unsupported, 'x,y');
    await expect(normalizeDocument(unsupported)).rejects.toThrow(/supported/i);
  });

  it('creates the complete resource package atomically', async () => {
    const root = await makeRoot();
    const input = path.join(root, 'source.txt');
    await writeFile(input, '一份可用于视频策划的调研文档，包含明确观点和证据。');
    const project = await createResearchVideoProject({
      root,
      inputPath: input,
      projectId: 'demo-report',
    });
    expect(project.state.status).toBe('ingested');
    expect(project.project.schemaVersion).toBe(1);
    expect(await readFile(path.join(project.directory, 'source/normalized.md'), 'utf8')).toContain('调研文档');
    expect(JSON.parse(await readFile(path.join(project.directory, 'state.json'), 'utf8')).history).toHaveLength(2);
  });

  it('copies bundled fonts so projects remain independently renderable', async () => {
    const root = await makeRoot();
    const input = path.join(root, 'source.txt');
    await writeFile(input, '这是一份用于验证独立字体资源复制的调研文档，正文长度足够。');
    const project = await createResearchVideoProject({root, inputPath: input, projectId: 'font-copy'});
    await expect(readFile(path.join(project.directory, 'public/fonts/NotoSansSC-VariableFont_wght.ttf'), 'utf8')).resolves.toBe('font');
  });

  it('allows only ordered state transitions and records failures', async () => {
    const state = {schemaVersion: 1, status: 'created', history: [], stages: {}};
    const ingested = advanceProjectState(state, 'ingested', {inputHash: 'abc'});
    expect(ingested.status).toBe('ingested');
    expect(ingested.stages.ingested.inputHash).toBe('abc');
    expect(() => advanceProjectState(ingested, 'approved')).toThrow(/transition/i);
    expect(recordProjectFailure(ingested, 'planned', new Error('invalid claims'))).toMatchObject({
      status: 'ingested',
      lastError: {stage: 'planned', message: 'invalid claims'},
      stages: {planned: {error: 'invalid claims'}},
    });
    const failed = recordProjectFailure(ingested, 'planned', new Error('invalid claims'));
    const planned = advanceProjectState(failed, 'planned', {outputHash: 'def'});
    expect(planned.lastError).toBeUndefined();
  });

  it('keeps legacy preview_ready projects readable while using the new approval gate', () => {
    const legacy = {schemaVersion: 1, status: 'preview_ready', history: [], stages: {}};
    expect(() => advanceProjectState(legacy, 'qc_passed')).not.toThrow();
    expect(advanceProjectState(legacy, 'qc_passed').status).toBe('qc_passed');
    expect(() => advanceProjectState(legacy, 'awaiting_preview_approval')).toThrow(/transition/i);
  });

  it('normalizes DOCX and rejects image-only PDFs with OCR_REQUIRED', async () => {
    const root = await makeRoot();
    const docx = path.join(root, 'report.docx');
    const {default: JSZip} = await import('jszip');
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>这是一份具有足够长度的 DOCX 调研文档，用于验证本地文档解析能力。</w:t></w:r></w:p></w:body></w:document>');
    await writeFile(docx, await zip.generateAsync({type: 'nodebuffer'}));
    await expect(normalizeDocument(docx)).resolves.toMatchObject({format: 'docx'});

    const pdf = path.join(root, 'empty.pdf');
    await writeFile(
      pdf,
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 320 180]/Contents 4 0 R>>endobj\n4 0 obj<</Length 18>>stream\n1 1 1 rg 0 0 320 180 re f\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000202 00000 n \ntrailer<</Size 5/Root 1 0 R>>\nstartxref\n272\n%%EOF\n',
    );
    await expect(normalizeDocument(pdf)).rejects.toThrow(/OCR_REQUIRED|extractable/i);
  });
});
