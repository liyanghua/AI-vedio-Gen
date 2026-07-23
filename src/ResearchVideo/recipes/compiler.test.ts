import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../../shared/contracts';
import {createDirectorSpecV2} from '../director-v2';
import {compileMotionProgramV2} from './compiler';

const source = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'compiler-demo', title: 'Compiler', audience: ['团队'], questions: ['如何编译？'], coreMessage: '确定性编译。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '流程存在。', sourceQuote: '流程存在。', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释'})),
  beats: Array.from({length: 12}, (_, index) => ({
    id: `beat-${index + 1}`,
    chapterId: `chapter-${Math.floor(index / 2) + 1}`,
    purpose: index % 2 === 0 ? '模块组合' : '流程推进',
    message: `结论 ${index + 1}`,
    narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个机制。', captionText: '解释机制'}],
    sourceClaimIds: ['claim-1'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic' as const,
    visualData: index % 2 === 0
      ? {kind: 'cards' as const, cards: [{title: 'A', body: '甲'}, {title: 'B', body: '乙'}, {title: 'C', body: '丙'}]}
      : {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'compiler-demo', prompts: []},
});

describe('MotionProgram V2 compiler', () => {
  it('compiles measured timing into ordered phases, tracks, QA and state frames', () => {
    const planning = source();
    const director = createDirectorSpecV2(planning, 'a'.repeat(64));
    const program = compileMotionProgramV2({planning, director, planningHash: 'a'.repeat(64), fps: 30, directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64), measuredDurations: {'beat-1': 6.2}});
    expect(program.schemaVersion).toBe(2);
    expect(program.beats).toHaveLength(12);
    expect(program.beats[0]).toMatchObject({beatId: 'beat-1', startFrame: 0, endFrame: 186});
    expect(program.beats[0].phases.anticipation.startFrame).toBe(0);
    expect(program.beats[0].phases.hold.endFrame).toBe(186);
    expect(program.beats.every((beat) => beat.stateFrames.length >= 4)).toBe(true);
    expect(program.beats.every((beat) => beat.qaFrames.every((frame) => frame >= beat.startFrame && frame < beat.endFrame))).toBe(true);
    expect(program.beats.flatMap((beat) => beat.tracks.anchor).length).toBeGreaterThan(0);
    expect(program.beats.flatMap((beat) => beat.tracks.path).length).toBeGreaterThan(0);
    expect(program.beats.flatMap((beat) => beat.tracks.sound).length).toBeGreaterThan(0);
    expect(program.beats.flatMap((beat) => beat.tracks.transition).length).toBeGreaterThan(0);
  });

  it('is deterministic for identical inputs and rejects a stale planning hash', () => {
    const planning = source();
    const director = createDirectorSpecV2(planning, 'a'.repeat(64));
    const input = {planning, director, planningHash: 'a'.repeat(64), fps: 30, directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64)} as const;
    expect(JSON.stringify(compileMotionProgramV2(input))).toBe(JSON.stringify(compileMotionProgramV2(input)));
    director.planningHash = 'd'.repeat(64);
    expect(() => compileMotionProgramV2(input)).toThrow(/planning hash/iu);
  });

  it('keeps a material semantic resolution active between both QA frames', () => {
    const planning = source();
    const director = createDirectorSpecV2(planning, 'a'.repeat(64));
    const program = compileMotionProgramV2({planning, director, planningHash: 'a'.repeat(64), fps: 30, directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64)});

    for (const beat of program.beats) {
      const [stableFrame, emphasisFrame] = beat.qaFrames;
      const materialAnchorTracks = beat.tracks.anchor.filter((track) =>
        track.anchorId !== 'title' &&
        track.startFrame <= stableFrame &&
        track.endFrame >= emphasisFrame &&
        (
          (track.property === 'opacity' && Math.abs(track.to - track.from) >= 0.3) ||
          (track.property === 'translateX' && Math.abs(track.to - track.from) >= 0.025) ||
          (track.property === 'translateY' && Math.abs(track.to - track.from) >= 0.025) ||
          (track.property === 'scale' && Math.abs(track.to - track.from) >= 0.04) ||
          (track.property === 'emphasis' && Math.abs(track.to - track.from) >= 0.4)
        ),
      );

      expect(materialAnchorTracks, `${beat.beatId} must visibly resolve between its QA frames`).not.toHaveLength(0);
    }
  });

  it('resolves every collection item instead of only the primary and secondary bindings', () => {
    const planning = source();
    const director = createDirectorSpecV2(planning, 'a'.repeat(64));
    director.beats[0].recipe.anchorBindings.tertiary = 'card-2';
    const program = compileMotionProgramV2({planning, director, planningHash: 'a'.repeat(64), fps: 30, directorHash: 'b'.repeat(64), measuredTimelineHash: 'c'.repeat(64)});

    expect(program.beats[0].tracks.anchor.filter((track) => track.id.startsWith('beat-1-r')).map((track) => track.anchorId)).toEqual([
      'card-1',
      'card-2',
      'card-3',
    ]);
  });
});
