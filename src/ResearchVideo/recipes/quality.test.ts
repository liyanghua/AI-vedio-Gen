import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../../shared/contracts';
import {createDirectorSpecV2} from '../director-v2';
import {compileMotionProgramV2} from './compiler';
import {analyzeRecipeQuality, evaluatePixelChange} from './quality';

const planning = (): PlanningBundleV2 => ({schemaVersion: 2, brief: {schemaVersion: 1, status: 'complete', projectId: 'quality-demo', title: 'Quality', audience: ['团队'], questions: ['如何检查？'], coreMessage: '检查导演质量。', terminology: [], cta: null}, claims: [{id: 'claim-1', statement: '系统存在。', sourceQuote: '系统存在。', sourceLocator: 'page:1', claimType: 'fact'}], chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释'})), beats: Array.from({length: 12}, (_, index) => ({id: `beat-${index + 1}`, chapterId: `chapter-${Math.floor(index / 2) + 1}`, purpose: '解释', message: `结论 ${index + 1}`, narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释机制。', captionText: '解释机制'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'infographic' as const, visualData: index % 2 === 0 ? {kind: 'cards' as const, cards: [{title: 'A', body: '甲'}, {title: 'B', body: '乙'}, {title: 'C', body: '丙'}]} : {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]}, assetRequest: null})), imagePrompts: {schemaVersion: 1, projectId: 'quality-demo', prompts: []}});

describe('recipe quality gates', () => {
  it('passes a complete compatible four-state program', () => {
    const source = planning();
    const director = createDirectorSpecV2(source, 'a'.repeat(64));
    const program = compileMotionProgramV2({planning: source, director, planningHash: 'a'.repeat(64), directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64), fps: 30});
    const report = analyzeRecipeQuality({planning: source, director, program});
    expect(report.blockers).toEqual([]);
    expect(report.beats).toHaveLength(12);
    expect(report.beats.every((beat) => beat.visualStateCount >= 4 && beat.maximumStaticGapSeconds <= 1.5)).toBe(true);
  });

  it('blocks missing states, transition coverage and QA frames while allowing an adjacent family pair', () => {
    const source = planning();
    const director = createDirectorSpecV2(source, 'a'.repeat(64));
    director.beats[1].recipe = structuredClone(director.beats[0].recipe);
    const validDirector = createDirectorSpecV2(source, 'a'.repeat(64));
    const program = compileMotionProgramV2({planning: source, director: validDirector, planningHash: 'a'.repeat(64), directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64), fps: 30});
    program.beats[0].stateFrames = [0, 30, 60];
    program.beats[0].tracks.transition = [];
    program.beats[0].qaFrames = [9999, 10000];
    const codes = analyzeRecipeQuality({planning: source, director, program}).blockers.map((issue) => issue.code);
    expect(codes).toEqual(expect.arrayContaining(['INSUFFICIENT_VISUAL_STATES', 'TRANSITION_COVERAGE', 'QA_FRAME_OUT_OF_BOUNDS']));
    expect(codes).not.toContain('ADJACENT_RECIPE_FAMILY');
  });

  it('classifies insufficient and excessive pixel change', () => {
    expect(evaluatePixelChange({changedPixels: 50, totalPixels: 10_000, transition: false})?.code).toBe('INSUFFICIENT_VISUAL_CHANGE');
    expect(evaluatePixelChange({changedPixels: 8_000, totalPixels: 10_000, transition: false})?.code).toBe('EXCESSIVE_GLOBAL_MOTION');
    expect(evaluatePixelChange({changedPixels: 8_000, totalPixels: 10_000, transition: true})).toBeNull();
  });
});
