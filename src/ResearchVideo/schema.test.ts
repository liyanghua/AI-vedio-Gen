import {describe, expect, it} from 'vitest';
import {
  researchTextLimits,
  researchVideoDefaults,
  researchVideoSchema,
  researchVideoStudioSchema,
  sceneKinds,
  type ResearchVideoSpec,
} from './schema';
import {ZodObject} from 'zod';
import {createDefaultDirectorSpec, compileDirectedTimeline} from './director';
import type {PlanningBundleV2} from '../../shared/contracts';

const common = {
  title: '场景标题',
  narration: '这是一段用于说明研究结论的旁白。',
  subtitleSegments: [{text: '研究结论', startSeconds: 0, endSeconds: 2}],
  plannedDurationSeconds: 3,
  sourceClaimIds: ['claim-1'],
};

const scenes: ResearchVideoSpec['scenes'] = [
  {
    ...common,
    id: 'hook',
    kind: 'hook',
    data: {eyebrow: '核心问题', keyMessage: '真正的瓶颈在哪里？'},
  },
  {
    ...common,
    id: 'statement',
    kind: 'statement',
    data: {body: '结论来自可验证事实。', emphasis: '可验证'},
  },
  {
    ...common,
    id: 'comparison',
    kind: 'comparison',
    data: {
      left: {label: '过去', items: ['局部优化']},
      right: {label: '现在', items: ['系统优化']},
    },
  },
  {
    ...common,
    id: 'cards',
    kind: 'cards',
    data: {cards: [{title: '事实', body: '来自一手资料', metric: '3 项'}]},
  },
  {
    ...common,
    id: 'network',
    kind: 'network',
    data: {
      nodes: [
        {id: 'a', label: '输入'},
        {id: 'b', label: '输出'},
      ],
      edges: [{from: 'a', to: 'b', label: '驱动'}],
    },
  },
  {
    ...common,
    id: 'chart',
    kind: 'chart',
    sourceClaimIds: ['claim-number'],
    data: {
      yAxisLabel: '指数',
      series: [
        {
          name: '趋势',
          points: [
            {label: '第一期', value: 20},
            {label: '第二期', value: 40},
          ],
        },
      ],
    },
  },
  {
    ...common,
    id: 'process',
    kind: 'process',
    data: {steps: [{title: '验证', description: '交叉检查证据'}]},
  },
  {
    ...common,
    id: 'layers',
    kind: 'layers',
    data: {layers: [{label: '事实层', detail: '统一数据口径'}]},
  },
  {
    ...common,
    id: 'calculation',
    kind: 'calculation',
    sourceClaimIds: ['claim-number'],
    data: {
      inputs: [{label: '收入', value: 100, unit: '万元'}],
      formulaLabel: '收入 - 成本',
      result: {label: '利润', value: 30, unit: '万元'},
    },
  },
  {
    ...common,
    id: 'roadmap',
    kind: 'roadmap',
    data: {milestones: [{label: '第一阶段', description: '建立事实基线'}]},
  },
  {
    ...common,
    id: 'conclusion',
    kind: 'conclusion',
    data: {summary: '用证据驱动下一步行动。', cta: '查看完整研究'},
  },
];

const validSpec: ResearchVideoSpec = {
  metadata: {title: '通用研究视频', language: 'zh-CN', author: '研究团队'},
  claims: [
    {
      id: 'claim-1',
      statement: '结论有一手资料支持。',
      sourceQuote: '原始资料明确说明结论有事实支持。',
      sourceLocator: '第一章，第 2 段',
      claimType: 'fact',
    },
    {
      id: 'claim-number',
      statement: '指标由 20 增长至 40。',
      sourceQuote: '第一期为 20，第二期为 40。',
      sourceLocator: '数据摘要，第 1 段',
      claimType: 'number',
      normalizedValue: 40,
      unit: '指数',
    },
  ],
  scenes,
  timeline: {
    fps: 30,
    width: 1920,
    height: 1080,
    entries: scenes.map((scene, index) => ({
      sceneId: scene.id,
      startFrame: index * 90,
      endFrame: (index + 1) * 90,
    })),
  },
};

const directedPlanning = (): PlanningBundleV2 => ({
  schemaVersion: 2,
  brief: {schemaVersion: 1, status: 'complete', projectId: 'directed-demo', title: 'Directed', audience: ['团队'], questions: ['如何工作？'], coreMessage: '结构化表达。', terminology: [], cta: null},
  claims: [{id: 'claim-1', statement: '事实', sourceQuote: '事实', sourceLocator: 'page:1', claimType: 'fact'}],
  chapters: Array.from({length: 6}, (_, index) => ({id: `ch-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释'})),
  beats: Array.from({length: 12}, (_, index) => ({id: `beat-${index + 1}`, chapterId: `ch-${index % 6 + 1}`, purpose: '解释', message: `结论 ${index + 1}`, narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释机制。', captionText: '解释机制'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'infographic', visualData: {kind: 'statement', body: `结论 ${index + 1}`}, assetRequest: null})),
  imagePrompts: {schemaVersion: 1, projectId: 'directed-demo', prompts: []},
});

describe('researchVideoSchema', () => {
  it('accepts all supported scene kinds and applies Chinese video defaults', () => {
    expect(researchVideoSchema.parse(validSpec)).toEqual(validSpec);
    expect(researchVideoSchema.parse(researchVideoDefaults)).toEqual(
      researchVideoDefaults,
    );
    expect(sceneKinds).toEqual([
      'hook',
      'statement',
      'comparison',
      'cards',
      'network',
      'chart',
      'process',
      'layers',
      'calculation',
      'roadmap',
      'conclusion',
    ]);
  });

  it('exposes an object schema for Remotion Studio introspection', () => {
    expect(researchVideoStudioSchema).toBeInstanceOf(ZodObject);
  });

  it('rejects unsafe or arbitrary rendering fields and remote asset URLs', () => {
    const unsafeStyle = structuredClone(validSpec) as ResearchVideoSpec & {
      style: string;
    };
    unsafeStyle.style = '<script>alert(1)</script>';
    expect(researchVideoSchema.safeParse(unsafeStyle).success).toBe(false);

    const remoteAsset = structuredClone(validSpec);
    remoteAsset.scenes[0] = {
      ...remoteAsset.scenes[0],
      imageAsset: 'https://example.com/image.png',
    };
    expect(researchVideoSchema.safeParse(remoteAsset).success).toBe(false);

    const wrongMediaType = structuredClone(validSpec);
    wrongMediaType.scenes[0] = {
      ...wrongMediaType.scenes[0],
      imageAsset: 'research/audio/voice.mp3',
    };
    expect(researchVideoSchema.safeParse(wrongMediaType).success).toBe(false);

    const wrongNarrationType = structuredClone(validSpec);
    wrongNarrationType.scenes[0] = {
      ...wrongNarrationType.scenes[0],
      narrationAsset: 'research/images/chart.png',
    };
    expect(researchVideoSchema.safeParse(wrongNarrationType).success).toBe(
      false,
    );
  });

  it('accepts only staticFile-compatible media paths and rejects GIF images', () => {
    const validAssets = structuredClone(validSpec);
    validAssets.scenes[0] = {
      ...validAssets.scenes[0],
      imageAsset: 'research/images/chart.webp',
      narrationAsset: 'research/audio/voice.mp3',
    };
    validAssets.musicAsset = 'research/audio/bed.m4a';
    expect(researchVideoSchema.safeParse(validAssets).success).toBe(true);

    for (const invalidPath of [
      '/research/image.png',
      './research/image.png',
      '../research/image.png',
      'public/research/image.png',
      'https://example.com/image.png',
      'research/image.png?size=2',
      'research/image.png#hero',
      'research\\image.png',
      'research/image.gif',
    ]) {
      const invalid = structuredClone(validSpec);
      invalid.scenes[0] = {...invalid.scenes[0], imageAsset: invalidPath};
      expect(
        researchVideoSchema.safeParse(invalid).success,
        invalidPath,
      ).toBe(false);
    }
  });

  it('enforces text and collection limits sized for the fixed canvas', () => {
    const longTitle = structuredClone(validSpec);
    longTitle.scenes[0]!.title = '研'.repeat(researchTextLimits.sceneTitle + 1);
    expect(researchVideoSchema.safeParse(longTitle).success).toBe(false);

    const longHook = structuredClone(validSpec);
    const hook = longHook.scenes.find((scene) => scene.kind === 'hook');
    if (!hook || hook.kind !== 'hook') throw new Error('fixture');
    hook.data.keyMessage = '研'.repeat(researchTextLimits.hookKeyMessage + 1);
    expect(researchVideoSchema.safeParse(longHook).success).toBe(false);

    const longCard = structuredClone(validSpec);
    const cards = longCard.scenes.find((scene) => scene.kind === 'cards');
    if (!cards || cards.kind !== 'cards') throw new Error('fixture');
    cards.data.cards[0]!.body = '研'.repeat(researchTextLimits.cardBody + 1);
    expect(researchVideoSchema.safeParse(longCard).success).toBe(false);

    const tooManyProcessSteps = structuredClone(validSpec);
    const process = tooManyProcessSteps.scenes.find(
      (scene) => scene.kind === 'process',
    );
    if (!process || process.kind !== 'process') throw new Error('fixture');
    process.data.steps = Array.from(
      {length: researchTextLimits.processItems + 1},
      (_, index) => ({title: `步骤${index}`, description: '验证证据'}),
    );
    expect(researchVideoSchema.safeParse(tooManyProcessSteps).success).toBe(
      false,
    );

    const tooManyMilestones = structuredClone(validSpec);
    const roadmap = tooManyMilestones.scenes.find(
      (scene) => scene.kind === 'roadmap',
    );
    if (!roadmap || roadmap.kind !== 'roadmap') throw new Error('fixture');
    roadmap.data.milestones = Array.from(
      {length: researchTextLimits.roadmapItems + 1},
      (_, index) => ({label: `阶段${index}`, description: '形成闭环'}),
    );
    expect(researchVideoSchema.safeParse(tooManyMilestones).success).toBe(
      false,
    );

    const longNetworkLabel = structuredClone(validSpec);
    const network = longNetworkLabel.scenes.find(
      (scene) => scene.kind === 'network',
    );
    if (!network || network.kind !== 'network') throw new Error('fixture');
    network.data.nodes[0]!.label = '研'.repeat(
      researchTextLimits.networkNodeLabel + 1,
    );
    expect(researchVideoSchema.safeParse(longNetworkLabel).success).toBe(
      false,
    );
  });

  it('rejects missing claims, duplicate scene IDs, and invalid network edges', () => {
    const missingClaim = structuredClone(validSpec);
    missingClaim.scenes[0]!.sourceClaimIds = ['unknown-claim'];
    expect(researchVideoSchema.safeParse(missingClaim).success).toBe(false);

    const duplicateScene = structuredClone(validSpec);
    duplicateScene.scenes[1]!.id = duplicateScene.scenes[0]!.id;
    expect(researchVideoSchema.safeParse(duplicateScene).success).toBe(false);

    const invalidNetwork = structuredClone(validSpec);
    const network = invalidNetwork.scenes.find(
      (scene) => scene.kind === 'network',
    );
    if (!network || network.kind !== 'network') throw new Error('fixture');
    network.data.edges[0]!.to = 'missing';
    expect(researchVideoSchema.safeParse(invalidNetwork).success).toBe(false);
  });

  it('requires auditable claim evidence and normalized numeric values', () => {
    const numericClaim = structuredClone(validSpec);
    numericClaim.claims[0] = {
      id: 'claim-1',
      statement: '收入为一百万元。',
      sourceQuote: '本期收入 100 万元。',
      sourceLocator: '财务摘要，第 3 段',
      claimType: 'number',
      normalizedValue: 100,
      unit: '万元',
    };
    expect(researchVideoSchema.safeParse(numericClaim).success).toBe(true);

    const missingQuote = structuredClone(validSpec);
    delete (missingQuote.claims[0] as Partial<(typeof missingQuote.claims)[number]>).sourceQuote;
    expect(researchVideoSchema.safeParse(missingQuote).success).toBe(false);

    const missingNormalizedValue = structuredClone(numericClaim);
    delete (missingNormalizedValue.claims[0] as {normalizedValue?: number}).normalizedValue;
    expect(researchVideoSchema.safeParse(missingNormalizedValue).success).toBe(false);
  });

  it('requires charts and calculations to cite numeric claims', () => {
    const unsupportedNumbers = structuredClone(validSpec);
    for (const scene of unsupportedNumbers.scenes) {
      if (scene.kind === 'chart' || scene.kind === 'calculation') {
        scene.sourceClaimIds = ['claim-1'];
      }
    }
    expect(researchVideoSchema.safeParse(unsupportedNumbers).success).toBe(false);

    const supportedNumbers = structuredClone(validSpec);
    expect(researchVideoSchema.safeParse(supportedNumbers).success).toBe(true);
  });

  it('rejects unordered, overlapping, or incomplete timelines', () => {
    const overlapping = structuredClone(validSpec);
    overlapping.timeline.entries[1]!.startFrame = 80;
    expect(researchVideoSchema.safeParse(overlapping).success).toBe(false);

    const reordered = structuredClone(validSpec);
    const first = reordered.timeline.entries[0]!;
    reordered.timeline.entries[0] = reordered.timeline.entries[1]!;
    reordered.timeline.entries[1] = first;
    expect(researchVideoSchema.safeParse(reordered).success).toBe(false);

    const incomplete = structuredClone(validSpec);
    incomplete.timeline.entries.pop();
    expect(researchVideoSchema.safeParse(incomplete).success).toBe(false);
  });

  it('requires 6-14 scenes and bounded, non-overlapping subtitles', () => {
    const tooFew = structuredClone(validSpec);
    tooFew.scenes = tooFew.scenes.slice(0, 5);
    tooFew.timeline.entries = tooFew.timeline.entries.slice(0, 5);
    expect(researchVideoSchema.safeParse(tooFew).success).toBe(false);

    const badSubtitles = structuredClone(validSpec);
    badSubtitles.scenes[0]!.subtitleSegments = [
      {text: '第一句', startSeconds: 0, endSeconds: 2},
      {text: '第二句', startSeconds: 1.5, endSeconds: 4},
    ];
    expect(researchVideoSchema.safeParse(badSubtitles).success).toBe(false);

    const hugeTimeline = structuredClone(validSpec);
    hugeTimeline.timeline.entries.at(-1)!.endFrame = 100_000_000;
    expect(researchVideoSchema.safeParse(hugeTimeline).success).toBe(false);
  });

  it('applies omitted Chinese metadata and fixed video defaults', () => {
    const input = structuredClone(validSpec) as Partial<ResearchVideoSpec>;
    delete input.metadata;
    if (!input.timeline) throw new Error('fixture');
    const timelineInput = input.timeline as Partial<ResearchVideoSpec['timeline']>;
    delete timelineInput.fps;
    delete timelineInput.width;
    delete timelineInput.height;

    const parsed = researchVideoSchema.parse(input);
    expect(parsed.metadata).toEqual({
      title: '通用研究视频',
      language: 'zh-CN',
      author: '研究团队',
    });
    expect(parsed.timeline).toMatchObject({fps: 30, width: 1920, height: 1080});

    expect(
      researchVideoSchema.safeParse({
        ...validSpec,
        timeline: {...validSpec.timeline, width: 1280, height: 720},
      }).success,
    ).toBe(false);
  });

  it('rejects non-finite and impractically large research numbers', () => {
    const infiniteCalculation = structuredClone(validSpec);
    const calculation = infiniteCalculation.scenes.find(
      (scene) => scene.kind === 'calculation',
    );
    if (!calculation || calculation.kind !== 'calculation') {
      throw new Error('fixture');
    }
    calculation.data.inputs[0]!.value = Number.POSITIVE_INFINITY;
    expect(researchVideoSchema.safeParse(infiniteCalculation).success).toBe(
      false,
    );

    const hugeCalculation = structuredClone(validSpec);
    const hugeResult = hugeCalculation.scenes.find(
      (scene) => scene.kind === 'calculation',
    );
    if (!hugeResult || hugeResult.kind !== 'calculation') {
      throw new Error('fixture');
    }
    hugeResult.data.result.value = 10 ** 20;
    expect(researchVideoSchema.safeParse(hugeCalculation).success).toBe(false);

    const infiniteChart = structuredClone(validSpec);
    const chart = infiniteChart.scenes.find((scene) => scene.kind === 'chart');
    if (!chart || chart.kind !== 'chart') throw new Error('fixture');
    chart.data.series[0]!.points[0]!.value = Number.NEGATIVE_INFINITY;
    expect(researchVideoSchema.safeParse(infiniteChart).success).toBe(false);

    const hugeChart = structuredClone(validSpec);
    const hugePoint = hugeChart.scenes.find((scene) => scene.kind === 'chart');
    if (!hugePoint || hugePoint.kind !== 'chart') throw new Error('fixture');
    hugePoint.data.series[0]!.points[0]!.value = -(10 ** 20);
    expect(researchVideoSchema.safeParse(hugeChart).success).toBe(false);
  });

  it('accepts only strict safe DirectorSpec and directed timeline props', () => {
    const planning = directedPlanning();
    const director = createDefaultDirectorSpec(planning, 'a'.repeat(64));
    const directedTimeline = compileDirectedTimeline({planning, director, fps: 30});
    const baseScenes = validSpec.scenes.slice(0, 1);
    const scenes = planning.beats.map((beat) => ({
      ...structuredClone(baseScenes[0]!),
      id: beat.id,
      title: beat.message,
      sourceClaimIds: ['claim-1'],
    }));
    const timeline = {fps: 30 as const, width: 1920 as const, height: 1080 as const, entries: directedTimeline.entries.map((entry) => ({sceneId: entry.beatId, startFrame: entry.startFrame, endFrame: entry.endFrame}))};
    const directed = {...validSpec, claims: planning.claims, scenes, timeline, director, directedTimeline};
    expect(researchVideoSchema.safeParse(directed).success).toBe(true);
    const unsafe = structuredClone(directed) as unknown as {director: {beats: Array<{motionCues: Array<{action: string}>}>}};
    unsafe.director.beats[0]!.motionCues[0]!.action = 'javascript:alert(1)';
    expect(researchVideoSchema.safeParse(unsafe).success).toBe(false);
  });
});
