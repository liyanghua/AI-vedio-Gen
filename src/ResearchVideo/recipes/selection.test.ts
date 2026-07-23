import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../../shared/contracts';
import {recommendRecipes} from './selection';

const planning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'selection-demo', title: 'Selection', audience: ['团队'], questions: ['怎么选择？'], coreMessage: '使用确定性选择。', terminology: [], cta: null},
  claims: [
    {id: 'claim-fact', statement: '存在流程。', sourceQuote: '存在流程。', sourceLocator: 'page:1', claimType: 'fact'},
    {id: 'claim-number', statement: '结果为 42。', sourceQuote: '结果为 42。', sourceLocator: 'page:2', claimType: 'number', normalizedValue: 42, unit: '%'},
  ],
  chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: '说明'})),
  beats: Array.from({length: 12}, (_, index) => ({
    id: `beat-${index + 1}`,
    chapterId: `chapter-${Math.floor(index / 2) + 1}`,
    purpose: index === 0 ? '说明输入到输出流程' : '列出事实',
    message: `信息 ${index + 1}`,
    narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个步骤。', captionText: '解释步骤'}],
    sourceClaimIds: [index === 2 ? 'claim-number' : 'claim-fact'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic' as const,
    visualData: index === 0
      ? {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]}
      : index === 2
        ? {kind: 'statement' as const, body: '结果为 42%'}
        : {kind: 'cards' as const, cards: [{title: '一', body: '事实'}, {title: '二', body: '事实'}, {title: '三', body: '事实'}]},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'selection-demo', prompts: []},
});

describe('recipe selection', () => {
  it('returns stable explainable candidates from distinct compatible families', () => {
    const source = planning();
    const first = recommendRecipes({planning: source, beatIndex: 0, previousFamily: null, usage: {}, modelAvailable: true});
    const second = recommendRecipes({planning: source, beatIndex: 0, previousFamily: null, usage: {}, modelAvailable: true});
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(new Set(first.map((candidate) => candidate.family))).toHaveLength(3);
    expect(first.every((candidate) => candidate.score >= 0 && candidate.score <= 100)).toBe(true);
    expect(first.every((candidate) => candidate.reasons.length > 0)).toBe(true);
  });

  it('filters number-only recipes and warns when model recommendations are unavailable', () => {
    const source = planning();
    const factual = recommendRecipes({planning: source, beatIndex: 1, previousFamily: null, usage: {}, modelAvailable: false});
    expect(factual.map((candidate) => candidate.recipeId)).not.toContain('metric-roll-resolve');
    expect(factual.some((candidate) => candidate.warnings.includes('MODEL_RECOMMENDATION_UNAVAILABLE'))).toBe(true);
    const numeric = recommendRecipes({planning: source, beatIndex: 2, previousFamily: null, usage: {}, modelAvailable: true});
    expect(numeric.map((candidate) => candidate.recipeId)).toContain('metric-roll-resolve');
  });

  it('respects previous family and usage limits without duplicating candidates', () => {
    const source = planning();
    const candidates = recommendRecipes({planning: source, beatIndex: 0, previousFamily: 'flow', usage: {'fragmented-grid-build': 3}, modelAvailable: true});
    expect(candidates.every((candidate) => candidate.family !== 'flow')).toBe(true);
    expect(candidates.map((candidate) => candidate.recipeId)).not.toContain('fragmented-grid-build');
    expect(new Set(candidates.map((candidate) => candidate.recipeId)).size).toBe(candidates.length);
  });
});
