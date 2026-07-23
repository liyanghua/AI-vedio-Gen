import {Children, isValidElement, type ReactNode} from 'react';
import {describe, expect, it} from 'vitest';
import {normalizePlanningBundle, type PlanningBundleV2} from '../../shared/contracts';
import {createDirectorSpecV2} from './director-v2';
import {compileMotionProgramV2} from './recipes/compiler';
import {DirectedResearchVideoV2} from './DirectedResearchVideoV2';
import {ResearchVideo} from './ResearchVideo';
import {researchVideoSchema} from './schema';

const planning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'renderer-demo', title: 'Renderer', audience: ['团队'], questions: ['如何渲染？'], coreMessage: '使用配方渲染。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '系统可渲染。', sourceQuote: '系统可渲染。', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释'})),
  beats: Array.from({length: 12}, (_, index) => ({id: `beat-${index + 1}`, chapterId: `chapter-${Math.floor(index / 2) + 1}`, purpose: '解释机制', message: `结论 ${index + 1}`, narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个机制。', captionText: '解释机制'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'infographic' as const, visualData: index % 2 === 0 ? {kind: 'cards' as const, cards: [{title: 'A', body: '甲'}, {title: 'B', body: '乙'}, {title: 'C', body: '丙'}]} : {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]}, assetRequest: null})),
  imagePrompts: {schemaVersion: 1, projectId: 'renderer-demo', prompts: []},
});

describe('DirectedResearchVideoV2', () => {
  it('parses V2 props and dispatches to the recipe renderer', () => {
    const source = planning();
    const normalized = normalizePlanningBundle(source);
    const director = createDirectorSpecV2(source, 'a'.repeat(64));
    const motionProgram = compileMotionProgramV2({planning: source, director, planningHash: 'a'.repeat(64), directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64), fps: 30});
    const spec = researchVideoSchema.parse({metadata: {title: 'Renderer', language: 'zh-CN', author: 'Test'}, claims: normalized.claims, scenes: normalized.storyboard.scenes, timeline: normalized.timeline, director, motionProgram});
    const video = ResearchVideo(spec);
    const children = Children.toArray((video.props as {children: ReactNode}).children);
    expect(children.some((child) => isValidElement(child) && child.type === DirectedResearchVideoV2)).toBe(true);
    expect(spec.motionProgram?.beats.every((beat) => beat.stateFrames.length >= 4)).toBe(true);
  });

  it('rejects a V2 director without its matching MotionProgram', () => {
    const source = planning();
    const normalized = normalizePlanningBundle(source);
    const director = createDirectorSpecV2(source, 'a'.repeat(64));
    expect(() => researchVideoSchema.parse({metadata: {title: 'Renderer', language: 'zh-CN', author: 'Test'}, claims: normalized.claims, scenes: normalized.storyboard.scenes, timeline: normalized.timeline, director})).toThrow(/MotionProgram/iu);
  });
});
