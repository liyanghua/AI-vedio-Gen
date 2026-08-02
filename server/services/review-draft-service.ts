import {cp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {
  reviewDraftDiffSchema,
  reviewDraftSchema,
  reviewWorkspaceSchema,
  type PlanningBundleV2,
  type ReviewDraft,
  type ReviewDraftDiff,
  type ReviewWorkspace,
  type VisualStyleOverrides,
} from '../../shared';
import {getSemanticAnchors, validateDirectorSpec, type DirectorSpec} from '../../src/ResearchVideo/director';
import {buildVisualAudit, visualStyleOverridesSchema} from '../../src/ResearchVideo/visual-style';
import {validateDirectorSpecV2, type DirectorSpecV2} from '../../src/ResearchVideo/director-v2';
import {hashPlanningBundle, validateProjectId, WorkbenchCoreError} from '../core';
import type {ProjectStore} from './project-store';
import type {RevisionService} from './revision-service';

interface ReviewDraftServiceOptions {
  root: string;
  projectStore: ProjectStore;
  revisionService: Pick<RevisionService, 'create'>;
  clock?: () => Date;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

const changedLeafFields = (before: unknown, after: unknown, prefix: string): string[] => {
  if (same(before, after)) return [];
  if (
    before === null || after === null ||
    typeof before !== 'object' || typeof after !== 'object' ||
    Array.isArray(before) || Array.isArray(after)
  ) return [prefix];
  const left = before as Record<string, unknown>;
  const right = after as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .sort()
    .flatMap((key) => changedLeafFields(left[key], right[key], `${prefix}.${key}`));
};

const readJsonOrNull = async (filePath: string): Promise<unknown | null> => {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};

const changedPlanningFields = (before: PlanningBundleV2, after: PlanningBundleV2): string[] => {
  const fields: string[] = [];
  for (const key of ['title', 'audience', 'questions', 'coreMessage', 'terminology', 'cta'] as const) {
    if (!same(before.brief[key], after.brief[key])) fields.push(`planning.brief.${key}`);
  }
  if (!same(before.claims, after.claims)) fields.push('planning.claims');
  if (!same(before.chapters, after.chapters)) fields.push('planning.chapters');
  const beforeById = new Map(before.beats.map((beat) => [beat.id, beat]));
  for (const beat of after.beats) {
    const previous = beforeById.get(beat.id);
    if (!previous) {
      fields.push(`planning.beats.${beat.id}`);
      continue;
    }
    for (const key of ['chapterId', 'purpose', 'message', 'narrationCues', 'sourceClaimIds', 'plannedDurationSeconds', 'visualStrategy', 'visualData', 'assetRequest'] as const) {
      if (!same(previous[key], beat[key])) fields.push(`planning.beats.${beat.id}.${key}`);
    }
  }
  if (before.beats.some((beat) => !after.beats.some((candidate) => candidate.id === beat.id))) fields.push('planning.beats');
  if (!same(before.imagePrompts, after.imagePrompts)) fields.push('planning.imagePrompts');
  return fields;
};

const changedDisplayTitleFields = (before: PlanningBundleV2, after: PlanningBundleV2): string[] => {
  const beforeById = new Map(before.beats.map((beat) => [beat.id, beat.displayTitle]));
  return after.beats
    .filter((beat) => beforeById.get(beat.id) !== beat.displayTitle)
    .map((beat) => `planning.beats.${beat.id}.displayTitle`);
};

type AnyDirectorSpec = DirectorSpec | DirectorSpecV2;

const changedDirectorFields = (before: AnyDirectorSpec, after: AnyDirectorSpec): string[] => {
  const fields: string[] = [];
  if (before.schemaVersion !== after.schemaVersion) return ['director.schemaVersion'];
  if (!same(before.styleProfile, after.styleProfile)) fields.push('director.styleProfile');
  if (!same(before.chapters, after.chapters)) fields.push('director.chapters');
  const beforeById = new Map(before.beats.map((beat) => [beat.beatId, beat]));
  for (const beat of after.beats) {
    const previous = beforeById.get(beat.beatId);
    if (!previous) {
      fields.push(`director.beats.${beat.beatId}`);
      continue;
    }
    fields.push(...changedLeafFields(previous, beat, `director.beats.${beat.beatId}`));
  }
  return fields;
};

const cueMap = (planning: PlanningBundleV2) => new Map(
  planning.beats.flatMap((beat) => beat.narrationCues.map((cue) => [cue.id, cue.spokenText] as const)),
);

const imageInput = (beat: PlanningBundleV2['beats'][number]) => ({
  visualStrategy: beat.visualStrategy,
  visualData: beat.visualData,
  assetRequest: beat.assetRequest,
});

export const diffReviewDraft = ({
  currentPlanning,
  currentDirector,
  currentVisualStyleOverrides = null,
  draft,
}: {
  currentPlanning: PlanningBundleV2;
  currentDirector: AnyDirectorSpec;
  currentVisualStyleOverrides?: VisualStyleOverrides | null;
  draft: ReviewDraft;
}): ReviewDraftDiff => {
  const planningFields = changedPlanningFields(currentPlanning, draft.planningBundle);
  const displayTitleFields = changedDisplayTitleFields(currentPlanning, draft.planningBundle);
  const directorFields = changedDirectorFields(currentDirector, draft.directorSpec);
  const visualStyleFields = changedLeafFields(currentVisualStyleOverrides, draft.visualStyleOverrides ?? null, 'visualStyleOverrides');
  const changeKind = planningFields.length > 0 ? 'content' : directorFields.length > 0 || visualStyleFields.length > 0 || displayTitleFields.length > 0 ? 'director-only' : 'none';
  const oldCues = cueMap(currentPlanning);
  const nextCues = cueMap(draft.planningBundle);
  const ttsRegenerationCount = [...nextCues].filter(([id, text]) => oldCues.get(id) !== text).length;
  const currentBeats = new Map(currentPlanning.beats.map((beat) => [beat.id, beat]));
  const imageRegenerationCount = draft.planningBundle.beats.filter((beat) => {
    const previous = currentBeats.get(beat.id);
    return !previous || !same(imageInput(previous), imageInput(beat));
  }).length;
  return reviewDraftDiffSchema.parse({
    changeKind,
    changedFields: [...planningFields, ...displayTitleFields, ...directorFields, ...visualStyleFields],
    invalidatedStages: changeKind === 'content'
      ? ['planning-approval', 'assets', 'preview', 'quality', 'contact-sheet', 'preview-review', 'final']
      : ['preview', 'quality', 'contact-sheet', 'preview-review', 'final'],
    reusableAssets: changeKind !== 'content',
    ttsRegenerationCount,
    imageRegenerationCount,
    targetStatus: changeKind === 'content' ? 'awaiting_approval' : 'assets_ready',
  });
};

const rebasePlanning = (planning: PlanningBundleV2, projectId: string): PlanningBundleV2 => ({
  ...planning,
  brief: {...planning.brief, projectId},
  imagePrompts: {...planning.imagePrompts, projectId},
});

const rebaseDirector = (
  director: AnyDirectorSpec,
  projectId: string,
  planningHash: string,
): AnyDirectorSpec => ({...director, projectId, planningHash}) as AnyDirectorSpec;

export class ReviewDraftService {
  private readonly clock: () => Date;

  public constructor(private readonly options: ReviewDraftServiceOptions) {
    this.clock = options.clock ?? (() => new Date());
  }

  private directory(projectId: string) {
    return path.join(this.options.root, 'video-projects', validateProjectId(projectId));
  }

  private async current(projectId: string) {
    const planning = await this.options.projectStore.loadPlanningSource(projectId);
    if (planning?.schemaVersion !== 2) throw new TypeError('Review Desk requires PlanningBundle V2.');
    const director = await this.options.projectStore.ensureDirector(projectId);
    return {
      planning,
      director,
      planningHash: hashPlanningBundle(planning),
      directorHash: hashPlanningBundle(director),
      visualStyleOverrides: await this.loadVisualStyleOverrides(projectId),
    };
  }

  private async loadVisualStyleOverrides(projectId: string): Promise<VisualStyleOverrides | null> {
    const value = await readJsonOrNull(path.join(this.directory(projectId), 'visual-style-overrides.json'));
    return value === null ? null : visualStyleOverridesSchema.parse(value);
  }

  private validateVisualStyleOverrides(draft: ReviewDraft) {
    const overrides = draft.visualStyleOverrides;
    if (!overrides) return;
    const planningHash = hashPlanningBundle(draft.planningBundle);
    const directorHash = hashPlanningBundle(draft.directorSpec);
    if (overrides.projectId !== draft.projectId || overrides.planningHash !== planningHash || overrides.directorHash !== directorHash) {
      throw new WorkbenchCoreError('HASH_CONFLICT', 'Visual style overrides must bind to the draft project, PlanningBundle hash, and DirectorSpec hash.');
    }
    const beats = new Map(draft.planningBundle.beats.map((beat) => [beat.id, beat]));
    for (const override of overrides.beats) {
      const beat = beats.get(override.beatId);
      if (!beat) throw new TypeError(`Visual style override references unknown Beat ${override.beatId}.`);
      const anchors = new Set(getSemanticAnchors(beat));
      for (const anchorId of Object.keys(override.anchors)) {
        if (!anchors.has(anchorId)) throw new TypeError(`Visual style override references unknown Anchor ${override.beatId}.${anchorId}.`);
      }
    }
  }

  public async load(projectId: string): Promise<ReviewDraft | null> {
    const value = await readJsonOrNull(path.join(this.directory(projectId), 'review-draft.json'));
    return value === null ? null : reviewDraftSchema.parse(value);
  }

  public async validate(input: unknown): Promise<{draft: ReviewDraft; diff: ReviewDraftDiff}> {
    const draft = reviewDraftSchema.parse(input);
    const current = await this.current(draft.projectId);
    if (draft.basePlanningHash !== current.planningHash || draft.baseDirectorHash !== current.directorHash) {
      throw new WorkbenchCoreError(
        'HASH_CONFLICT',
        `Review draft is stale; current planning hash is ${current.planningHash} and current director hash is ${current.directorHash}.`,
      );
    }
    const draftPlanningHash = hashPlanningBundle(draft.planningBundle);
    const displayTitleOnly = changedPlanningFields(current.planning, draft.planningBundle).length === 0
      && changedDisplayTitleFields(current.planning, draft.planningBundle).length > 0;
    if (draft.directorSpec.planningHash !== draftPlanningHash && !displayTitleOnly) {
      throw new WorkbenchCoreError('HASH_CONFLICT', 'Draft DirectorSpec must bind to the draft PlanningBundle hash.');
    }
    const directorForValidation = displayTitleOnly && draft.directorSpec.planningHash !== draftPlanningHash
      ? rebaseDirector(draft.directorSpec, draft.projectId, draftPlanningHash)
      : draft.directorSpec;
    const directorIssues = directorForValidation.schemaVersion === 1
      ? validateDirectorSpec(draft.planningBundle, directorForValidation, draftPlanningHash)
      : validateDirectorSpecV2(draft.planningBundle, directorForValidation, draftPlanningHash);
    if (directorIssues.length > 0) {
      throw new TypeError(`Invalid draft DirectorSpec: ${directorIssues.map((issue) => `${issue.code}: ${issue.message}`).join('; ')}`);
    }
    this.validateVisualStyleOverrides(draft);
    return {draft, diff: diffReviewDraft({currentPlanning: current.planning, currentDirector: current.director, currentVisualStyleOverrides: current.visualStyleOverrides, draft})};
  }

  public async save(projectId: string, input: unknown): Promise<{draft: ReviewDraft; diff: ReviewDraftDiff}> {
    const id = validateProjectId(projectId);
    const result = await this.validate(input);
    if (result.draft.projectId !== id) throw new TypeError('Review draft projectId does not match the route project.');
    const target = path.join(this.directory(id), 'review-draft.json');
    const temporary = `${target}.tmp-${process.pid}-${crypto.randomUUID()}`;
    await writeFile(temporary, json(result.draft));
    await rename(temporary, target);
    return result;
  }

  public async workspace(projectId: string): Promise<ReviewWorkspace> {
    const id = validateProjectId(projectId);
    const current = await this.current(id);
    const directory = this.directory(id);
    const [reviewDraft, qualityReport, previewReview, compiledTimeline, motionProgram, continuityPlan, recipeRecommendations, renderProps] = await Promise.all([
      this.load(id),
      readJsonOrNull(path.join(directory, 'quality-report.json')),
      readJsonOrNull(path.join(directory, 'preview-review.json')),
      readJsonOrNull(path.join(directory, 'directed-timeline.json')),
      readJsonOrNull(path.join(directory, 'motion-program.json')),
      this.options.projectStore.loadContinuityPlan(id),
      readJsonOrNull(path.join(directory, 'recipe-recommendations.json')),
      readJsonOrNull(path.join(directory, 'render-props.json')),
    ]);
    return reviewWorkspaceSchema.parse({
      schemaVersion: 1,
      projectId: id,
      planningHash: current.planningHash,
      directorHash: current.directorHash,
      planningBundle: current.planning,
      directorSpec: current.director,
      reviewDraft,
      visualStyleOverrides: current.visualStyleOverrides,
      qualityReport,
      previewReview,
      compiledTimeline,
      motionProgram,
      continuityPlan,
      continuityHash: continuityPlan ? hashPlanningBundle(continuityPlan) : null,
      recipeRecommendations,
      visualAudit: buildVisualAudit({
        renderHash: current.planningHash,
        beats: current.planning.beats.map((beat) => ({
          id: beat.id,
          visualStrategy: beat.visualStrategy,
          anchors: getSemanticAnchors(beat),
          qaFrames: (motionProgram as {beats?: Array<{beatId: string; qaFrames?: number[]}>} | null)?.beats?.find((item) => item.beatId === beat.id)?.qaFrames,
        })),
        scenes: (renderProps as {scenes?: Array<{id: string; imageAsset?: string}>} | null)?.scenes ?? [],
        overrides: reviewDraft?.visualStyleOverrides ?? current.visualStyleOverrides,
      }),
    });
  }

  private async writeVisualStyleOverrides(targetProjectId: string, draft: ReviewDraft, planningHash: string, directorHash: string) {
    const directory = this.directory(targetProjectId);
    const overrides = draft.visualStyleOverrides ? {
      ...draft.visualStyleOverrides,
      projectId: targetProjectId,
      planningHash,
      directorHash,
    } : null;
    const propsPath = path.join(directory, 'render-props.json');
    const renderProps = JSON.parse(await readFile(propsPath, 'utf8')) as {scenes?: Array<Record<string, unknown> & {id: string}>};
    const byBeat = new Map(overrides?.beats.map((beat) => [beat.beatId, beat.anchors]) ?? []);
    renderProps.scenes = (renderProps.scenes ?? []).map((scene) => {
      const base = {...scene};
      delete base.visualStyle;
      const visualStyle = byBeat.get(scene.id);
      return visualStyle ? {...base, visualStyle} : base;
    });
    await writeFile(propsPath, json(renderProps));
    if (overrides) await writeFile(path.join(directory, 'visual-style-overrides.json'), json(overrides));
    else await rm(path.join(directory, 'visual-style-overrides.json'), {force: true});
    return overrides;
  }

  private async inheritAssets(sourceProjectId: string, targetProjectId: string) {
    const source = this.directory(sourceProjectId);
    const target = this.directory(targetProjectId);
    await Promise.all([
      cp(path.join(source, 'public/audio'), path.join(target, 'public/audio'), {recursive: true, force: true}).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      }),
      cp(path.join(source, 'assets.json'), path.join(target, 'assets.json'), {force: true}),
      cp(path.join(source, 'asset-build.json'), path.join(target, 'asset-build.json'), {force: true}).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      }),
    ]);
    const [sourceProps, targetProps, assets, quality] = await Promise.all([
      readFile(path.join(source, 'render-props.json'), 'utf8').then(JSON.parse),
      readFile(path.join(target, 'render-props.json'), 'utf8').then(JSON.parse),
      readFile(path.join(target, 'assets.json'), 'utf8').then(JSON.parse),
      readJsonOrNull(path.join(source, 'quality-report.json')),
    ]);
    const sourceScenes = new Map((sourceProps.scenes ?? []).map((scene: {id: string}) => [scene.id, scene]));
    targetProps.scenes = (targetProps.scenes ?? []).map((scene: Record<string, unknown> & {id: string}) => {
      const inherited = sourceScenes.get(scene.id) as Record<string, unknown> | undefined;
      return {
        ...scene,
        ...(inherited?.narrationAsset ? {narrationAsset: inherited.narrationAsset} : {}),
        ...(inherited?.imageAsset ? {imageAsset: inherited.imageAsset} : {}),
        ...(inherited?.subtitleSegments ? {subtitleSegments: inherited.subtitleSegments} : {}),
        ...(typeof inherited?.plannedDurationSeconds === 'number' ? {plannedDurationSeconds: inherited.plannedDurationSeconds} : {}),
      };
    });
    if (sourceProps.musicAsset) targetProps.musicAsset = sourceProps.musicAsset;
    assets.projectId = targetProjectId;
    const inheritedQuality = quality && typeof quality === 'object' ? {
      ...(quality as Record<string, unknown>),
      projectId: targetProjectId,
      generatedAt: this.clock().toISOString(),
      dimensions: {
        ...((quality as {dimensions?: Record<string, unknown>}).dimensions ?? {}),
        technicalMedia: {status: 'pending'},
      },
    } : null;
    await Promise.all([
      writeFile(path.join(target, 'render-props.json'), json(targetProps)),
      writeFile(path.join(target, 'assets.json'), json(assets)),
      ...(inheritedQuality ? [writeFile(path.join(target, 'quality-report.json'), json(inheritedQuality))] : []),
    ]);
  }

  public async apply(projectId: string): Promise<{projectId: string; revisionOf: string; diff: ReviewDraftDiff}> {
    const id = validateProjectId(projectId);
    const draft = await this.load(id);
    if (!draft) throw new TypeError('Review draft has not been saved.');
    const {diff} = await this.validate(draft);
    if (diff.changeKind === 'none') throw new TypeError('Review draft contains no changes.');
    const sourceRecommendations = diff.changeKind === 'director-only'
      ? await this.options.projectStore.loadRecipeRecommendations(id)
      : null;
    const revision = await this.options.revisionService.create(id, draft.basePlanningHash);
    const targetId = revision.projectId;
    const targetDirectory = this.directory(targetId);
    try {
      let targetPlanning = await this.options.projectStore.loadPlanningSource(targetId);
      if (targetPlanning?.schemaVersion !== 2) throw new TypeError('Revision did not preserve PlanningBundle V2.');
      if (diff.changeKind === 'content') {
        const changed = rebasePlanning(draft.planningBundle, targetId);
        await this.options.projectStore.savePlanning(targetId, changed, hashPlanningBundle(targetPlanning));
        targetPlanning = changed;
      } else {
        const changed = rebasePlanning(draft.planningBundle, targetId);
        await this.options.projectStore.savePlanning(targetId, changed, hashPlanningBundle(targetPlanning));
        targetPlanning = changed;
        await this.inheritAssets(id, targetId);
      }
      const targetPlanningHash = hashPlanningBundle(targetPlanning);
      const targetDirector = rebaseDirector(draft.directorSpec, targetId, targetPlanningHash);
      await this.options.projectStore.saveDirector(targetId, targetDirector, targetPlanningHash);
      const targetDirectorHash = hashPlanningBundle(targetDirector);
      const targetOverrides = await this.writeVisualStyleOverrides(targetId, draft, targetPlanningHash, targetDirectorHash);
      if (sourceRecommendations && targetDirector.schemaVersion === 2) {
        const selectedByBeat = new Map(targetDirector.beats.map((beat) => [beat.beatId, beat.recipe.recipeId]));
        await this.options.projectStore.saveRecipeRecommendations(targetId, {
          ...sourceRecommendations,
          projectId: targetId,
          planningHash: targetPlanningHash,
          generatedAt: this.clock().toISOString(),
          beats: sourceRecommendations.beats.map((beat) => ({
            ...beat,
            selectedRecipeId: selectedByBeat.get(beat.beatId) ?? beat.selectedRecipeId,
          })),
        }, targetPlanningHash);
      }
      const appliedDraft = {
        ...draft,
        projectId: targetId,
        basePlanningHash: targetPlanningHash,
        baseDirectorHash: hashPlanningBundle(targetDirector),
        planningBundle: targetPlanning,
        directorSpec: targetDirector,
        ...(targetOverrides ? {visualStyleOverrides: targetOverrides} : {}),
        updatedAt: this.clock().toISOString(),
      };
      await writeFile(path.join(targetDirectory, 'applied-review-draft.json'), json(appliedDraft));
      const invalidations = [
        rm(path.join(targetDirectory, 'outputs/preview.mp4'), {force: true}),
        rm(path.join(targetDirectory, 'outputs/final-1080p.mp4'), {force: true}),
        rm(path.join(targetDirectory, 'outputs/contact-sheet.jpg'), {force: true}),
        rm(path.join(targetDirectory, 'outputs/qc.md'), {force: true}),
        rm(path.join(targetDirectory, 'outputs/render-ledger.json'), {force: true}),
        rm(path.join(targetDirectory, 'preview-review.json'), {force: true}),
      ];
      if (diff.changeKind === 'content') invalidations.push(rm(path.join(targetDirectory, 'quality-report.json'), {force: true}));
      await Promise.all(invalidations);
      if (diff.changeKind === 'director-only') {
        const statePath = path.join(targetDirectory, 'state.json');
        const state = JSON.parse(await readFile(statePath, 'utf8'));
        const now = this.clock().toISOString();
        state.status = 'assets_ready';
        state.history = [
          ...(state.history ?? []),
          {status: 'approved', at: now, reason: 'approved-content-inherited'},
          {status: 'assets_ready', at: now, reason: 'director-draft-applied'},
        ];
        state.stages = {
          ...(state.stages ?? {}),
          approved: {completedAt: now, inheritedFrom: id},
          assets_ready: {completedAt: now, inheritedFrom: id},
        };
        await writeFile(statePath, json(state));
      }
      return {projectId: targetId, revisionOf: id, diff};
    } catch (error) {
      await rm(targetDirectory, {recursive: true, force: true});
      throw error;
    }
  }
}
