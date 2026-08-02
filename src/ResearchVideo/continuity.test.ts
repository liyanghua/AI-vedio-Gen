import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../shared/contracts';
import {createDirectorSpecV2} from './director-v2';
import {
  createSequenceContinuityPlan,
  sequenceContinuityPlanSchema,
  validateSequenceContinuityPlan,
} from './continuity';

export const continuityPlanning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'continuity-demo', title: 'Continuity', audience: ['团队'], questions: ['如何连续？'], coreMessage: '跨镜头保留语义。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '连续性可规划。', sourceQuote: '连续性可规划。', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 8}, (_, index) => ({id: `ch-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释系统'})),
  beats: Array.from({length: 14}, (_, index) => ({
    id: `b${String(index + 1).padStart(2, '0')}`,
    chapterId: `ch-${Math.floor(index / 2) + 1 > 8 ? 8 : Math.floor(index / 2) + 1}`,
    purpose: '解释连续机制',
    message: `连续结论 ${index + 1}`,
    narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释连续机制。', captionText: '连续机制'}],
    sourceClaimIds: ['claim-1'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic' as const,
    visualData: index % 3 === 0
      ? {kind: 'cards' as const, cards: [{title: '输入', body: '事实'}, {title: '输出', body: '结果'}]}
      : index % 3 === 1
        ? {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]}
        : {kind: 'statement' as const, body: `连续结论 ${index + 1}`},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'continuity-demo', prompts: []},
});

const hashes = {planningHash: 'a'.repeat(64), directorHash: 'b'.repeat(64), assetsHash: 'c'.repeat(64)};

describe('SequenceContinuityPlan', () => {
  it('creates a deterministic three-act plan with complete ordered boundary coverage', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);

    expect(sequenceContinuityPlanSchema.parse(plan)).toEqual(plan);
    expect(plan.acts.map((act) => act.title)).toEqual(['问题与方案', '系统与执行', '质量与增长']);
    expect(plan.acts.map((act) => act.beatIds)).toEqual([
      planning.beats.slice(0, 6).map((beat) => beat.id),
      planning.beats.slice(6, 10).map((beat) => beat.id),
      planning.beats.slice(10).map((beat) => beat.id),
    ]);
    expect(plan.boundaries).toHaveLength(planning.beats.length - 1);
    expect(plan.boundaries.filter((boundary) => boundary.transition.type === 'line-carry').length).toBeLessThanOrEqual(1);
    expect(plan.boundaries.every((boundary) => boundary.visualCarryChannels.length >= (boundary.actBoundary ? 2 : 1))).toBe(true);
    expect(new Set(plan.acts.flatMap((act) => act.soundVocabulary))).toEqual(new Set(['tick', 'whoosh', 'impact', 'riser']));
    expect(validateSequenceContinuityPlan(planning, director, plan, hashes)).toMatchObject({gates: {ready: true}, issues: []});
    expect(createSequenceContinuityPlan(planning, director, hashes)).toEqual(plan);
  });

  it('rejects executable or URL-shaped data and reports stable blocker codes', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    expect(sequenceContinuityPlanSchema.safeParse({...plan, css: 'display:none'}).success).toBe(false);
    expect(sequenceContinuityPlanSchema.safeParse({...plan, imageStyle: {...plan.imageStyle, palette: 'https://example.com'}}).success).toBe(false);

    plan.planningHash = 'd'.repeat(64);
    plan.acts[0]!.beatIds = plan.acts[0]!.beatIds.slice(1);
    plan.boundaries[0]!.visualCarryChannels = [];
    plan.boundaries[1]!.visualCarryChannels = ['color'];
    plan.boundaries[2]!.visualCarryChannels = ['shape'];
    plan.boundaries[0]!.transition = {type: 'cut', durationSeconds: 0};
    plan.boundaries[1]!.transition = {type: 'cut', durationSeconds: 0};
    plan.boundaries[2]!.transition = {type: 'cut', durationSeconds: 0};
    plan.boundaries[3]!.transition = {type: 'shared-element-match', durationSeconds: 0.5, matchMode: 'position-scale', fromAnchor: 'missing', toAnchor: 'missing'};
    director.beats[1]!.recipe = structuredClone(director.beats[0]!.recipe);
    director.beats[2]!.recipe = structuredClone(director.beats[0]!.recipe);

    const result = validateSequenceContinuityPlan(planning, director, plan, hashes);
    expect(result.gates.ready).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining([
      'PLANNING_HASH_MISMATCH',
      'ACT_BEAT_COVERAGE',
      'VISUAL_CARRY_MISSING',
      'HARD_CUT_RUN',
      'SHARED_ANCHOR_INVALID',
      'ADJACENT_RECIPE_REPEAT',
      'RECIPE_FAMILY_RUN',
    ]));
  });

  it('derives act membership and cross-act boundaries instead of trusting flat coverage or flags', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    plan.acts[0]!.beatIds = plan.acts[0]!.beatIds.slice(0, -1);
    plan.acts[1]!.beatIds = ['b06', ...plan.acts[1]!.beatIds];
    plan.boundaries[5]!.actBoundary = false;
    plan.boundaries[5]!.visualCarryChannels = ['color'];

    const codes = validateSequenceContinuityPlan(planning, director, plan, hashes).issues.map((issue) => issue.code);
    expect(codes).toEqual(expect.arrayContaining(['ACT_CHAPTER_GROUPING', 'ACT_BOUNDARY_MISMATCH', 'CROSS_ACT_CARRY']));
  });

  it('blocks carried anchors that do not exist in both connected scenes', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    plan.boundaries[0]!.carriedAnchors = ['missing-anchor'];
    expect(validateSequenceContinuityPlan(planning, director, plan, hashes).issues).toContainEqual(expect.objectContaining({code: 'CARRIED_ANCHOR_INVALID', boundaryId: plan.boundaries[0]!.id}));
  });

  it('warns, without blocking, when image models change inside one act', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    plan.imageStyle.models = [{beatId: 'b01', model: 'model-a'}, {beatId: 'b02', model: 'model-b'}];
    const result = validateSequenceContinuityPlan(planning, director, plan, hashes);
    expect(result.issues).toContainEqual(expect.objectContaining({code: 'MODEL_STYLE_CONSISTENCY', severity: 'warning'}));
    expect(result.gates.ready).toBe(true);
  });

  it('blocks a second line-carry transition in one video', () => {
    const planning = continuityPlanning();
    const director = createDirectorSpecV2(planning, hashes.planningHash);
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    plan.boundaries[0]!.transition = {type: 'line-carry', durationSeconds: 0.5, direction: 'right', lineWidth: 4};
    plan.boundaries[1]!.transition = {type: 'line-carry', durationSeconds: 0.5, direction: 'right', lineWidth: 4};
    expect(validateSequenceContinuityPlan(planning, director, plan, hashes).issues).toContainEqual(expect.objectContaining({code: 'LINE_CARRY_LIMIT', severity: 'blocker'}));
  });
});
