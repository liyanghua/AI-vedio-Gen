import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {
  checkResearchVideoProject,
  createDraftArtifacts,
  hashCanonicalJson,
  validatePlanningArtifacts,
  validateResearchPackage,
} from './research-video-package.mjs';

const tempDirs = [];
afterEach(async () => Promise.all(tempDirs.splice(0).map((dir) => rm(dir, {recursive: true, force: true}))));

describe('research video planning package', () => {
  it('creates explicit agent-owned planning placeholders', () => {
    const artifacts = createDraftArtifacts({
      projectId: 'demo',
      title: '调研视频',
    });
    expect(artifacts.brief.status).toBe('draft');
    expect(artifacts.claims).toEqual([]);
    expect(artifacts.storyboard.scenes).toEqual([]);
  });

  it('rejects unapproved and unsupported storyboards', () => {
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo', title: 'Demo', language: 'zh-CN'},
      state: {schemaVersion: 1, status: 'awaiting_approval', history: [], stages: {}},
      claims: [],
      renderProps: null,
      formal: true,
    });
    expect(result.issues).toContain('Project must be approved before formal asset generation or rendering.');
  });

  it('loads project files and rejects claims that are not referenced by valid props', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'research-package-check-'));
    tempDirs.push(directory);
    await mkdir(path.join(directory, 'source'));
    const values = {
      'project.json': {schemaVersion: 1, id: 'demo', title: 'Demo', language: 'zh-CN'},
      'state.json': {schemaVersion: 1, status: 'approved', history: [], stages: {}},
      'claims.json': [],
      'render-props.json': {invalid: true},
    };
    await Promise.all(Object.entries(values).map(([file, value]) => writeFile(path.join(directory, file), `${JSON.stringify(value)}\n`)));
    const result = await checkResearchVideoProject({directory, formal: true});
    expect(result.ok).toBe(false);
    expect(result.issues.join('\n')).toMatch(/render-props/i);
  });

  it('loads the real TypeScript schema and accepts a valid render package', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'research-package-valid-'));
    tempDirs.push(directory);
    const claim = {id: 'C01', statement: '事实', sourceQuote: '事实原文', sourceLocator: '第一段', claimType: 'fact'};
    const common = {narration: '有效旁白', subtitleSegments: [{text: '有效字幕', startSeconds: 0, endSeconds: 1}], plannedDurationSeconds: 2, sourceClaimIds: ['C01']};
    const scenes = [
      {...common, id: 'S01', kind: 'hook', title: '开场', data: {keyMessage: '核心问题'}},
      {...common, id: 'S02', kind: 'statement', title: '判断', data: {body: '事实判断'}},
      {...common, id: 'S03', kind: 'comparison', title: '对比', data: {left: {label: '一', items: ['甲']}, right: {label: '二', items: ['乙']}}},
      {...common, id: 'S04', kind: 'cards', title: '卡片', data: {cards: [{title: '事实', body: '内容'}]}},
      {...common, id: 'S05', kind: 'process', title: '流程', data: {steps: [{title: '一步', description: '说明'}]}},
      {...common, id: 'S06', kind: 'conclusion', title: '结论', data: {summary: '研究结论'}},
    ];
    const renderProps = {metadata: {title: 'Demo', language: 'zh-CN', author: 'Test'}, claims: [claim], scenes, timeline: {fps: 30, width: 1920, height: 1080, entries: scenes.map((scene, index) => ({sceneId: scene.id, startFrame: index * 60, endFrame: (index + 1) * 60}))}};
    const values = {
      'project.json': {schemaVersion: 1, id: 'demo', title: 'Demo', language: 'zh-CN'},
      'state.json': {schemaVersion: 1, status: 'approved', history: [], stages: {}},
      'claims.json': [claim],
      'render-props.json': renderProps,
    };
    await Promise.all(Object.entries(values).map(([file, value]) => writeFile(path.join(directory, file), `${JSON.stringify(value)}\n`)));
    const result = await checkResearchVideoProject({directory, formal: true});
    expect(result.issues).toEqual([]);
  });

  it('rejects a render package whose claims ledger differs from render props', () => {
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'},
      state: {status: 'approved'},
      claims: [{id: 'C01', statement: '账本事实', sourceQuote: '原文', sourceLocator: '第一段', claimType: 'fact'}],
      renderProps: {
        claims: [{id: 'C01', statement: '被改写的事实', sourceQuote: '原文', sourceLocator: '第一段', claimType: 'fact'}],
      },
      formal: true,
    });
    expect(result.issues.join('\n')).toMatch(/claims\.json.*render-props/i);
  });

  it('rejects a preview approval state bound to stale render props', () => {
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'},
      state: {status: 'awaiting_preview_approval', stages: {preview_ready: {inputHash: 'a'.repeat(64)}}},
      claims: [],
      renderProps: {claims: []},
      formal: true,
      renderPropsHash: 'b'.repeat(64),
    });
    expect(result.issues.join('\n')).toMatch(/stale.*preview/i);
  });

  it('blocks a formal package when an existing continuity plan is missing boundaries', () => {
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'},
      state: {status: 'approved'},
      claims: [],
      renderProps: {claims: []},
      formal: true,
      continuityPlan: {schemaVersion: 1, boundaries: []},
      expectedBoundaryCount: 11,
    });
    expect(result.issues.join('\n')).toMatch(/continuity.*boundar/i);
  });

  it('blocks formal render props that embed continuity without the artifact file', () => {
    const embedded = {schemaVersion: 1, boundaries: [{fromBeatId: 'S01', toBeatId: 'S02'}]};
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'}, state: {status: 'approved'}, claims: [], formal: true,
      renderProps: {claims: [], continuityPlan: embedded, continuityHash: hashCanonicalJson(embedded), motionProgram: {inputs: {continuityHash: hashCanonicalJson(embedded)}}},
      continuityPlan: null,
      expectedSceneIds: ['S01', 'S02'],
    });
    expect(result.issues.join('\n')).toMatch(/continuity-plan\.json.*required/i);
  });

  it.each([
    [[{fromBeatId: 'S02', toBeatId: 'S03'}, {fromBeatId: 'S01', toBeatId: 'S02'}], 'reordered'],
    [[{fromBeatId: 'S01', toBeatId: 'S02'}, {fromBeatId: 'S01', toBeatId: 'S02'}], 'duplicate'],
  ])('blocks %s continuity boundaries even when the count matches', (boundaries) => {
    const continuityPlan = {schemaVersion: 1, boundaries};
    const continuityHash = hashCanonicalJson(continuityPlan);
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'}, state: {status: 'approved'}, claims: [], formal: true,
      renderProps: {claims: [], continuityPlan, continuityHash, motionProgram: {inputs: {continuityHash}}},
      continuityPlan,
      expectedSceneIds: ['S01', 'S02', 'S03'],
    });
    expect(result.issues.join('\n')).toMatch(/ordered adjacent/i);
  });

  it('recomputes the canonical continuity hash instead of trusting matching strings', () => {
    const continuityPlan = {schemaVersion: 1, boundaries: [{fromBeatId: 'S01', toBeatId: 'S02'}]};
    const result = validateResearchPackage({
      project: {schemaVersion: 1, id: 'demo'}, state: {status: 'approved'}, claims: [], formal: true,
      renderProps: {claims: [], continuityPlan, continuityHash: 'e'.repeat(64), motionProgram: {inputs: {continuityHash: 'e'.repeat(64)}}},
      continuityPlan,
      expectedSceneIds: ['S01', 'S02'],
    });
    expect(result.issues.join('\n')).toMatch(/canonical.*hash/i);
  });

  it('accepts only complete and internally consistent planning artifacts', () => {
    const result = validatePlanningArtifacts({
      brief: {status: 'complete', audience: ['管理者'], questions: ['问题'], coreMessage: '结论'},
      claims: [{id: 'C01'}],
      storyboard: {scenes: Array.from({length: 6}, (_, index) => ({id: `S0${index + 1}`}))},
      renderProps: {
        claims: [{id: 'C01'}],
        scenes: Array.from({length: 6}, (_, index) => ({id: `S0${index + 1}`})),
      },
      narration: '完整旁白',
    });
    expect(result.issues).toEqual([]);
    expect(validatePlanningArtifacts({
      brief: {status: 'draft'}, claims: [], storyboard: {scenes: []}, renderProps: null, narration: '',
    }).issues.length).toBeGreaterThan(0);
  });
});
