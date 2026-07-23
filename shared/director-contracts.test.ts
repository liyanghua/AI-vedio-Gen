import {describe, expect, it} from 'vitest';
import {createDefaultDirectorSpec} from '../src/ResearchVideo/director';
import {createDirectorSpecV2} from '../src/ResearchVideo/director-v2';
import {compileMotionProgramV2} from '../src/ResearchVideo/recipes/compiler';
import {
  humanReviewScoresSchema,
  planningBundleV2Schema,
  reviewDraftDiffSchema,
  reviewDraftSchema,
  reviewWorkspaceSchema,
  type PlanningBundleV2,
} from './contracts';

const bundle = (): PlanningBundleV2 => planningBundleV2Schema.parse({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'review-demo', title: 'Review', audience: ['团队'], questions: ['如何审核？'], coreMessage: '统一审核。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '事实', sourceQuote: '事实', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 6}, (_, index) => ({id: `ch-${index + 1}`, title: `章节 ${index + 1}`, purpose: '审核'})),
  beats: Array.from({length: 12}, (_, index) => ({
    id: `beat-${index + 1}`,
    chapterId: `ch-${Math.floor(index / 2) + 1}`,
    purpose: '解释',
    message: `结论 ${index + 1}`,
    narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个机制。', captionText: '解释机制'}],
    sourceClaimIds: ['claim-1'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic',
    visualData: {kind: 'statement', body: `结论 ${index + 1}`},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'review-demo', prompts: []},
});

describe('director review contracts', () => {
  it('requires all seven bounded human scores', () => {
    const scores = {
      contentAccuracy: 5,
      visualComplementarity: 4,
      rhythm: 4,
      pictureQuality: 3,
      subtitleQuality: 5,
      soundQuality: 4,
      continuity: 4,
    };
    expect(humanReviewScoresSchema.parse(scores)).toEqual(scores);
    expect(humanReviewScoresSchema.safeParse({...scores, rhythm: 6}).success).toBe(false);
  });

  it('stores a complete planning and director draft bound to base hashes', () => {
    const planning = bundle();
    const director = createDefaultDirectorSpec(planning, 'a'.repeat(64));
    const draft = {
      schemaVersion: 1,
      projectId: 'review-demo',
      basePlanningHash: 'a'.repeat(64),
      baseDirectorHash: 'b'.repeat(64),
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:00.000Z',
      planningBundle: planning,
      directorSpec: director,
    };
    expect(reviewDraftSchema.parse(draft)).toEqual(draft);
    expect(reviewDraftSchema.safeParse({...draft, projectId: 'other-project'}).success).toBe(false);
  });

  it('describes backend-computed invalidation before applying a draft', () => {
    const diff = reviewDraftDiffSchema.parse({
      changeKind: 'director-only',
      changedFields: ['director.beats.beat-1.motionCues'],
      invalidatedStages: ['preview', 'quality', 'preview-review'],
      reusableAssets: true,
      ttsRegenerationCount: 0,
      imageRegenerationCount: 0,
      targetStatus: 'assets_ready',
    });
    expect(diff.targetStatus).toBe('assets_ready');
  });

  it('returns one complete workspace payload for the review desk', () => {
    const planning = bundle();
    const director = createDefaultDirectorSpec(planning, 'a'.repeat(64));
    const workspace = reviewWorkspaceSchema.parse({
      schemaVersion: 1,
      projectId: 'review-demo',
      planningHash: 'a'.repeat(64),
      directorHash: 'b'.repeat(64),
      planningBundle: planning,
      directorSpec: director,
      reviewDraft: null,
      qualityReport: null,
      previewReview: null,
      compiledTimeline: null,
    });
    expect(workspace.directorSpec.beats).toHaveLength(12);
  });

  it('accepts a V2 director draft and motion program without breaking V1', () => {
    const planning = bundle();
    planning.beats.forEach((beat, index) => {
      beat.visualData = index % 2 === 0
        ? {kind: 'cards', cards: [{title: '输入', body: '事实'}, {title: '输出', body: '结果'}, {title: '检查', body: '验证'}]}
        : {kind: 'process', steps: [{title: '读取', description: '读取事实'}, {title: '生成', description: '生成结果'}]};
    });
    const director = createDirectorSpecV2(planning, 'a'.repeat(64));
    const motionProgram = compileMotionProgramV2({planning, director, planningHash: 'a'.repeat(64), directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64), fps: 30});
    const draft = reviewDraftSchema.parse({
      schemaVersion: 1,
      projectId: 'review-demo',
      basePlanningHash: 'a'.repeat(64),
      baseDirectorHash: 'b'.repeat(64),
      registryVersion: director.registryVersion,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:00.000Z',
      planningBundle: planning,
      directorSpec: director,
    });
    const workspace = reviewWorkspaceSchema.parse({
      schemaVersion: 1,
      projectId: 'review-demo',
      planningHash: 'a'.repeat(64),
      directorHash: 'b'.repeat(64),
      planningBundle: planning,
      directorSpec: director,
      reviewDraft: draft,
      qualityReport: null,
      previewReview: null,
      compiledTimeline: null,
      motionProgram,
      recipeRecommendations: null,
    });
    expect(workspace.directorSpec.schemaVersion).toBe(2);
    expect(workspace.motionProgram?.schemaVersion).toBe(2);
  });
});
