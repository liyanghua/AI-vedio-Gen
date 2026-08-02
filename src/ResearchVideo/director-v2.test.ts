import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../shared/contracts';
import {createDirectorSpecV2, directorSpecAnyVersionSchema, directorSpecV2Schema, validateDirectorSpecV2} from './director-v2';
import {directorSpecSchema, createDefaultDirectorSpec} from './director';

const planning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'recipe-demo', title: 'Recipe demo', audience: ['管理团队'], questions: ['系统如何协作？'], coreMessage: '配方连接内容与运动。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '系统使用受限配方。', sourceQuote: '系统使用受限配方。', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释机制'})),
  beats: Array.from({length: 12}, (_, index) => ({
    id: `beat-${index + 1}`,
    chapterId: `chapter-${Math.floor(index / 2) + 1}`,
    purpose: index % 2 === 0 ? '并列说明' : '流程说明',
    message: `结论 ${index + 1}`,
    narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个机制。', captionText: '解释机制'}],
    sourceClaimIds: ['claim-1'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic' as const,
    visualData: index % 2 === 0
      ? {kind: 'cards' as const, cards: [{title: '输入', body: '事实'}, {title: '输出', body: '结果'}, {title: '检查', body: '验证'}]}
      : {kind: 'process' as const, steps: [{title: '读取', description: '读取事实'}, {title: '生成', description: '生成结果'}]},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'recipe-demo', prompts: []},
});

describe('DirectorSpec V2', () => {
  it('keeps V1 valid while accepting a complete V2 recipe direction', () => {
    const source = planning();
    const v1 = createDefaultDirectorSpec(source, 'a'.repeat(64));
    const v2 = createDirectorSpecV2(source, 'a'.repeat(64));
    expect(directorSpecSchema.parse(v1)).toEqual(v1);
    expect(directorSpecAnyVersionSchema.parse(v1)).toEqual(v1);
    expect(directorSpecV2Schema.parse(v2)).toEqual(v2);
    expect(directorSpecAnyVersionSchema.parse(v2)).toEqual(v2);
    expect(v2.schemaVersion).toBe(2);
    expect(v2.beats).toHaveLength(12);
    expect(validateDirectorSpecV2(source, v2)).toEqual([]);
  });

  it('rejects executable, URL-like, unknown and out-of-range recipe data', () => {
    const value = structuredClone(createDirectorSpecV2(planning(), 'a'.repeat(64))) as unknown as Record<string, unknown>;
    const beat = (value.beats as Array<Record<string, unknown>>)[0];
    const recipe = beat.recipe as Record<string, unknown>;
    recipe.componentPath = './Unsafe.tsx';
    recipe.anchorBindings = {title: 'https://example.com'};
    recipe.parameters = {...recipe.parameters as object, focusScale: 99, css: 'display:none'};
    expect(directorSpecV2Schema.safeParse(value).success).toBe(false);
  });

  it('reports stale planning and missing anchors while allowing an adjacent family pair', () => {
    const source = planning();
    const director = createDirectorSpecV2(source, 'a'.repeat(64));
    director.planningHash = 'b'.repeat(64);
    director.beats[0].recipe.anchorBindings = {title: 'missing-anchor'};
    director.beats[1].recipe = structuredClone(director.beats[0].recipe);
    const codes = validateDirectorSpecV2(source, director, 'a'.repeat(64)).map((issue) => issue.code);
    expect(codes).toContain('PLANNING_HASH');
    expect(codes).toContain('ANCHOR_BINDING_INVALID');
    expect(codes).not.toContain('ADJACENT_RECIPE_FAMILY');
  });
});
