import {describe, expect, it} from 'vitest';
import type {PlanningBundleV2} from '../../shared/contracts';
import {
  compileDirectedTimeline,
  createDefaultDirectorSpec,
  directorSpecSchema,
  getSemanticAnchors,
  validateDirectorSpec,
} from './director';

const planning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {
    schemaVersion: 1,
    status: 'complete',
    projectId: 'director-demo',
    title: 'Director demo',
    audience: ['运营负责人'],
    questions: ['系统如何工作？'],
    coreMessage: '用导演层连接叙事和画面。',
    terminology: [],
    cta: null,
  },
  claims: [{
    id: 'claim-1',
    statement: '系统包含可验证的导演层。',
    sourceQuote: '系统包含可验证的导演层。',
    sourceLocator: 'page:1',
    claimType: 'fact',
  }],
  chapters: Array.from({length: 6}, (_, index) => ({
    id: `chapter-${index + 1}`,
    title: `Chapter ${index + 1}`,
    purpose: `Purpose ${index + 1}`,
  })),
  beats: Array.from({length: 12}, (_, index) => ({
    id: `beat-${index + 1}`,
    chapterId: `chapter-${Math.floor(index / 2) + 1}`,
    purpose: `Explain ${index + 1}`,
    message: `Message ${index + 1}`,
    narrationCues: [{
      id: `cue-${index + 1}`,
      spokenText: `解释第${index + 1}个机制。`,
      captionText: `第${index + 1}个机制`,
    }],
    sourceClaimIds: ['claim-1'],
    plannedDurationSeconds: 6,
    visualStrategy: 'infographic' as const,
    visualData: index % 2 === 0
      ? {kind: 'cards' as const, cards: [{title: '输入', body: '业务事实'}, {title: '输出', body: '视频结果'}]}
      : {kind: 'process' as const, steps: [{title: '读取', description: '读取事实'}, {title: '生成', description: '生成结果'}]},
    assetRequest: null,
  })),
  imagePrompts: {schemaVersion: 1, projectId: 'director-demo', prompts: []},
});

describe('DirectorSpec', () => {
  it('creates a complete safe default direction for every V2 beat', () => {
    const source = planning();
    const director = createDefaultDirectorSpec(source, 'a'.repeat(64));
    expect(directorSpecSchema.parse(director)).toEqual(director);
    expect(director.styleProfile.name).toBe('Editorial Systems');
    expect(director.beats).toHaveLength(12);
    expect(director.beats.every((beat) => beat.motionCues.length >= 3 && beat.motionCues.length <= 5)).toBe(true);
    expect(validateDirectorSpec(source, director)).toEqual([]);
  });

  it('rejects arbitrary animation code and network-like anchor values', () => {
    const director = createDefaultDirectorSpec(planning(), 'a'.repeat(64));
    const unsafe = structuredClone(director) as unknown as Record<string, unknown>;
    const beat = (unsafe.beats as Array<Record<string, unknown>>)[0];
    (beat.motionCues as Array<Record<string, unknown>>)[0].action = 'javascript:alert(1)';
    (beat.motionCues as Array<Record<string, unknown>>)[0].targetAnchor = 'https://example.com/x';
    expect(directorSpecSchema.safeParse(unsafe).success).toBe(false);
  });

  it('reports unknown semantic anchors, beat overflow, and broken adjacency', () => {
    const source = planning();
    const director = createDefaultDirectorSpec(source, 'a'.repeat(64));
    director.beats[0].motionCues[0].targetAnchor = 'node-missing';
    director.beats[0].motionCues[0].atSeconds = 5.8;
    director.beats[0].motionCues[0].durationSeconds = 1;
    director.beats[0].continuityOut.toBeatId = 'beat-9';
    const codes = validateDirectorSpec(source, director).map((issue) => issue.code);
    expect(codes).toContain('UNKNOWN_ANCHOR');
    expect(codes).toContain('MOTION_OUT_OF_BOUNDS');
    expect(codes).toContain('TRANSITION_ADJACENCY');
  });

  it('exposes stable anchors and compiles all four tracks to bounded frames', () => {
    const source = planning();
    expect(getSemanticAnchors(source.beats[0])).toEqual(expect.arrayContaining(['title', 'primary-value', 'card-1', 'card-2']));
    const director = createDefaultDirectorSpec(source, 'a'.repeat(64));
    const timeline = compileDirectedTimeline({planning: source, director, fps: 30});
    expect(timeline.entries).toHaveLength(12);
    expect(timeline.entries[0]).toMatchObject({beatId: 'beat-1', startFrame: 0, endFrame: 180});
    expect(timeline.entries[0].narration).toHaveLength(1);
    expect(timeline.entries[0].subtitles).toHaveLength(1);
    expect(timeline.entries[0].motion.length).toBeGreaterThanOrEqual(3);
    expect(timeline.entries[0].sound.length).toBeGreaterThan(0);
    expect(timeline.entries.every((entry) => entry.motion.every((cue) => cue.endFrame <= entry.endFrame))).toBe(true);
  });

  it('keeps default long beats active without an unplanned static gap over 2.5 seconds', () => {
    const source = planning();
    source.beats[0].plannedDurationSeconds = 8;
    const director = createDefaultDirectorSpec(source, 'a'.repeat(64));
    const direction = director.beats[0];
    const intervals = [
      ...direction.motionCues.map((cue) => [cue.atSeconds, cue.atSeconds + cue.durationSeconds]),
      ...direction.intentionalHolds.map((hold) => [hold.atSeconds, hold.atSeconds + hold.durationSeconds]),
    ].sort((left, right) => left[0] - right[0]);
    let cursor = 0;
    const gaps = intervals.map(([start, end]) => {
      const gap = start - cursor;
      cursor = Math.max(cursor, end);
      return gap;
    });
    gaps.push(source.beats[0].plannedDurationSeconds - cursor);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(2.5);
  });
});
