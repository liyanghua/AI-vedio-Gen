import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {createDefaultDirectorSpec} from '../../src/ResearchVideo/director';
import {createDirectorSpecV2} from '../../src/ResearchVideo/director-v2';
import {createSequenceContinuityPlan} from '../../src/ResearchVideo/continuity';
import {recommendRecipes} from '../../src/ResearchVideo/recipes/selection';
import {hashPlanningBundle} from '../core';
import {cleanupRoots, makeBundleV2, makeProject, makeRoot} from '../test-fixtures';
import {ProjectStore} from './project-store';
import {RevisionService} from './revision-service';
import {ReviewDraftService} from './review-draft-service';

afterEach(cleanupRoots);

const setup = async () => {
  const root = await makeRoot();
  const directory = await makeProject(root);
  const projects = new ProjectStore({root});
  const planning = makeBundleV2();
  await projects.savePlanning('demo-project', planning, null);
  const planningHash = hashPlanningBundle(planning);
  const director = createDefaultDirectorSpec(planning, planningHash);
  await projects.saveDirector('demo-project', director, planningHash);
  const directorHash = hashPlanningBundle(director);
  const revisions = new RevisionService({root, projectStore: projects});
  const service = new ReviewDraftService({root, projectStore: projects, revisionService: revisions});
  return {root, directory, projects, planning, planningHash, director, directorHash, service};
};

describe('ReviewDraftService', () => {
  it('exposes a validated continuity plan and canonical hash, or explicit nulls when absent', async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => {
      beat.visualData = index % 2 === 0
        ? {kind: 'cards', cards: [{title: 'A', body: 'a'}, {title: 'B', body: 'b'}, {title: 'C', body: 'c'}]}
        : {kind: 'process', steps: [{title: 'A', description: 'a'}, {title: 'B', description: 'b'}]};
    });
    await projects.savePlanning('demo-project', planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await projects.saveDirector('demo-project', director, planningHash);
    await writeFile(path.join(directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [], disclosure: []}));
    const service = new ReviewDraftService({root, projectStore: projects, revisionService: new RevisionService({root, projectStore: projects})});

    await expect(service.workspace('demo-project')).resolves.toMatchObject({
      continuityPlan: null,
      continuityHash: null,
    });

    const assets = JSON.parse(await readFile(path.join(directory, 'assets.json'), 'utf8'));
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    await projects.saveContinuityPlan('demo-project', plan, hashes);

    await expect(service.workspace('demo-project')).resolves.toMatchObject({
      continuityPlan: plan,
      continuityHash: hashPlanningBundle(plan),
    });
  });

  it('does not expose a stale continuity plan as valid', async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => {
      beat.visualData = index % 2 === 0
        ? {kind: 'cards', cards: [{title: 'A', body: 'a'}, {title: 'B', body: 'b'}, {title: 'C', body: 'c'}]}
        : {kind: 'process', steps: [{title: 'A', description: 'a'}, {title: 'B', description: 'b'}]};
    });
    await projects.savePlanning('demo-project', planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await projects.saveDirector('demo-project', director, planningHash);
    await writeFile(path.join(directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [], disclosure: []}));
    const assets = JSON.parse(await readFile(path.join(directory, 'assets.json'), 'utf8'));
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    await writeFile(path.join(directory, 'continuity-plan.json'), JSON.stringify({...plan, assetsHash: '0'.repeat(64)}));

    const service = new ReviewDraftService({root, projectStore: projects, revisionService: new RevisionService({root, projectStore: projects})});
    await expect(service.workspace('demo-project')).resolves.toMatchObject({continuityPlan: null, continuityHash: null});
  });

  it('applies a V2 recipe parameter change with field-level diff and rebased derived artifacts', async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const projects = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => {
      beat.visualData = index % 2 === 0
        ? {kind: 'cards', cards: [{title: 'A', body: 'a'}, {title: 'B', body: 'b'}, {title: 'C', body: 'c'}]}
        : {kind: 'process', steps: [{title: 'A', description: 'a'}, {title: 'B', description: 'b'}]};
    });
    await projects.savePlanning('demo-project', planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await projects.saveDirector('demo-project', director, planningHash);
    const recommendations = {
      schemaVersion: 1 as const,
      projectId: 'demo-project',
      planningHash,
      registryVersion: director.registryVersion,
      generatedAt: '2026-07-21T00:00:00.000Z',
      beats: planning.beats.map((beat, beatIndex) => ({
        beatId: beat.id,
        selectedRecipeId: director.beats[beatIndex]!.recipe.recipeId,
        candidates: recommendRecipes({planning, beatIndex, previousFamily: null, usage: {}, modelAvailable: false}),
      })),
    };
    await projects.saveRecipeRecommendations('demo-project', recommendations, planningHash);
    const statePath = path.join(directory, 'state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    state.status = 'awaiting_preview_approval';
    await writeFile(statePath, JSON.stringify(state));
    await mkdir(path.join(directory, 'public/audio/narration/final'), {recursive: true});
    await writeFile(path.join(directory, 'public/audio/narration/final/s01.mp3'), 'audio');
    await writeFile(path.join(directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [], disclosure: []}));
    const service = new ReviewDraftService({
      root,
      projectStore: projects,
      revisionService: new RevisionService({root, projectStore: projects}),
    });
    const changedDirector = structuredClone(director);
    const firstRecipe = changedDirector.beats[0]!.recipe;
    if (firstRecipe.recipeId !== 'fragmented-grid-build') throw new Error('Expected the cards fixture recipe.');
    (firstRecipe.parameters as {columns: number}).columns = 4;
    await service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: planningHash,
      baseDirectorHash: hashPlanningBundle(director),
      registryVersion: director.registryVersion,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: planning,
      directorSpec: changedDirector,
    });

    const applied = await service.apply('demo-project');
    const targetPlanning = await projects.loadPlanningSource(applied.projectId);
    if (!targetPlanning) throw new Error('Expected target planning bundle.');
    const targetPlanningHash = hashPlanningBundle(targetPlanning);

    expect(applied.diff.changedFields).toContain('director.beats.beat-1.recipe.parameters.columns');
    expect(applied.diff).toMatchObject({changeKind: 'director-only', reusableAssets: true, ttsRegenerationCount: 0, imageRegenerationCount: 0});
    await expect(projects.loadRecipeRecommendations(applied.projectId)).resolves.toMatchObject({
      projectId: applied.projectId,
      planningHash: targetPlanningHash,
      registryVersion: director.registryVersion,
    });
    await expect(readFile(path.join(root, 'video-projects', applied.projectId, 'motion-program.json'), 'utf8').then(JSON.parse)).resolves.toMatchObject({
      schemaVersion: 2,
      projectId: applied.projectId,
      inputs: {planningHash: targetPlanningHash},
    });
    await expect(readFile(path.join(root, 'video-projects', applied.projectId, 'public/audio/narration/final/s01.mp3'), 'utf8')).resolves.toBe('audio');
  });

  it('saves a complete hash-bound draft and computes a director-only invalidation', async () => {
    const context = await setup();
    const changedDirector = structuredClone(context.director);
    changedDirector.beats[0].motionCues[1].intensity = 0.95;
    const draft = await context.service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: context.planningHash,
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: context.planning,
      directorSpec: changedDirector,
    });

    expect(draft.diff).toMatchObject({
      changeKind: 'director-only',
      targetStatus: 'assets_ready',
      reusableAssets: true,
      ttsRegenerationCount: 0,
    });
    await expect(readFile(path.join(context.directory, 'review-draft.json'), 'utf8').then(JSON.parse)).resolves.toMatchObject({projectId: 'demo-project'});
  });

  it('applies bounded visual style overrides to a new asset-ready revision', async () => {
    const context = await setup();
    const statePath = path.join(context.directory, 'state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    state.status = 'awaiting_preview_approval';
    await writeFile(statePath, JSON.stringify(state));
    await mkdir(path.join(context.directory, 'public/audio/narration/final'), {recursive: true});
    await writeFile(path.join(context.directory, 'public/audio/narration/final/s01.mp3'), 'audio');
    await writeFile(path.join(context.directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [], disclosure: []}));
    const overrides = {
      schemaVersion: 1 as const,
      projectId: 'demo-project',
      planningHash: context.planningHash,
      directorHash: context.directorHash,
      beats: [{
        beatId: context.planning.beats[0]!.id,
        anchors: {title: {textTone: 'auto' as const, backdrop: 'scrim-dark' as const, scrimOpacity: 0.6, textScale: 1.05}},
      }],
    };
    await context.service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: context.planningHash,
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: context.planning,
      directorSpec: context.director,
      visualStyleOverrides: overrides,
    });

    const applied = await context.service.apply('demo-project');
    const target = path.join(context.root, 'video-projects', applied.projectId);
    const targetProps = JSON.parse(await readFile(path.join(target, 'render-props.json'), 'utf8'));

    expect(applied.diff).toMatchObject({changeKind: 'director-only', reusableAssets: true});
    await expect(readFile(path.join(target, 'visual-style-overrides.json'), 'utf8').then(JSON.parse)).resolves.toMatchObject({
      projectId: applied.projectId,
      beats: [{beatId: context.planning.beats[0]!.id}],
    });
    expect(targetProps.scenes[0].visualStyle.title).toMatchObject({textTone: 'auto', backdrop: 'scrim-dark', scrimOpacity: 0.6});
    await expect(readFile(path.join(context.directory, 'visual-style-overrides.json'))).rejects.toMatchObject({code: 'ENOENT'});
    await expect(readFile(path.join(target, 'outputs/preview.mp4'))).rejects.toMatchObject({code: 'ENOENT'});
    await expect(context.projects.get(applied.projectId)).resolves.toMatchObject({summary: {status: 'assets_ready'}});
  });

  it('applies a display title as a presentation-only change without regenerating media assets', async () => {
    const context = await setup();
    const state = JSON.parse(await readFile(path.join(context.directory, 'state.json'), 'utf8'));
    state.status = 'awaiting_preview_approval';
    await writeFile(path.join(context.directory, 'state.json'), JSON.stringify(state));
    await mkdir(path.join(context.directory, 'public/audio/narration/final'), {recursive: true});
    await writeFile(path.join(context.directory, 'public/audio/narration/final/s01.mp3'), 'audio');
    await writeFile(path.join(context.directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [], disclosure: []}));
    const planning = structuredClone(context.planning);
    planning.beats[0]!.displayTitle = '生产链路为何失效';
    await context.service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: context.planningHash,
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: planning,
      directorSpec: context.director,
    });

    const applied = await context.service.apply('demo-project');
    expect(applied.diff).toMatchObject({changeKind: 'director-only', ttsRegenerationCount: 0, imageRegenerationCount: 0});
    expect(applied.diff.changedFields).toContain(`planning.beats.${planning.beats[0]!.id}.displayTitle`);
    const targetPlanning = await context.projects.loadPlanningSource(applied.projectId);
    expect(targetPlanning?.schemaVersion === 2 ? targetPlanning.beats[0]?.displayTitle : null).toBe('生产链路为何失效');
    await expect(readFile(path.join(context.root, 'video-projects', applied.projectId, 'public/audio/narration/final/s01.mp3'), 'utf8')).resolves.toBe('audio');
  });

  it('rejects a stale draft before writing it', async () => {
    const context = await setup();
    await expect(context.service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: '0'.repeat(64),
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: context.planning,
      directorSpec: context.director,
    })).rejects.toMatchObject({code: 'HASH_CONFLICT'});
    await expect(readFile(path.join(context.directory, 'review-draft.json'))).rejects.toMatchObject({code: 'ENOENT'});
  });

  it('counts content-driven TTS invalidation and requires approval', async () => {
    const context = await setup();
    const changedPlanning = structuredClone(context.planning);
    changedPlanning.beats[0].narrationCues[0].spokenText = '重新解释这个机制。';
    const changedHash = hashPlanningBundle(changedPlanning);
    const changedDirector = createDefaultDirectorSpec(changedPlanning, changedHash);
    const result = await context.service.validate({
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: context.planningHash,
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: changedPlanning,
      directorSpec: changedDirector,
    });
    expect(result.diff).toMatchObject({changeKind: 'content', targetStatus: 'awaiting_approval', ttsRegenerationCount: 1});
  });

  it('applies director-only changes to a new asset-ready revision and invalidates previews', async () => {
    const context = await setup();
    const statePath = path.join(context.directory, 'state.json');
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    state.status = 'awaiting_preview_approval';
    await writeFile(statePath, JSON.stringify(state));
    await mkdir(path.join(context.directory, 'public/audio/narration/final'), {recursive: true});
    await writeFile(path.join(context.directory, 'public/audio/narration/final/s01.mp3'), 'audio');
    await writeFile(path.join(context.directory, 'assets.json'), JSON.stringify({schemaVersion: 1, projectId: 'demo-project', assets: [{kind: 'narration', file: 'audio/narration/final/s01.mp3'}], disclosure: []}));
    await writeFile(path.join(context.directory, 'quality-report.json'), JSON.stringify({schemaVersion:1,projectId:'demo-project',inputHash:'c'.repeat(64),generatedAt:'2026-07-21T00:00:00.000Z',status:'passed',dimensions:{content:{status:'passed'},technicalMedia:{status:'passed'}},beats:[],issues:[]}));
    const changedDirector = structuredClone(context.director);
    changedDirector.beats[0].motionCues[1].intensity = 0.95;
    await context.service.save('demo-project', {
      schemaVersion: 1,
      projectId: 'demo-project',
      basePlanningHash: context.planningHash,
      baseDirectorHash: context.directorHash,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:01.000Z',
      planningBundle: context.planning,
      directorSpec: changedDirector,
    });

    const applied = await context.service.apply('demo-project');

    expect(applied).toMatchObject({projectId: 'demo-project-r2', diff: {changeKind: 'director-only'}});
    const target = path.join(context.root, 'video-projects/demo-project-r2');
    await expect(readFile(path.join(target, 'state.json'), 'utf8').then(JSON.parse)).resolves.toMatchObject({status: 'assets_ready'});
    await expect(readFile(path.join(target, 'public/audio/narration/final/s01.mp3'), 'utf8')).resolves.toBe('audio');
    await expect(readFile(path.join(target, 'quality-report.json'), 'utf8').then(JSON.parse)).resolves.toMatchObject({projectId:'demo-project-r2',dimensions:{content:{status:'passed'},technicalMedia:{status:'pending'}}});
    await expect(readFile(path.join(target, 'outputs/preview.mp4'))).rejects.toMatchObject({code: 'ENOENT'});
    await expect(context.projects.loadDirector('demo-project-r2')).resolves.toMatchObject({projectId: 'demo-project-r2'});
    await expect(context.projects.get('demo-project')).resolves.toMatchObject({summary: {status: 'awaiting_preview_approval'}});
  });
});
