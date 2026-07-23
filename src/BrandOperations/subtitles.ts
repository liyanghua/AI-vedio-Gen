import type {
  BrandOperationsSceneContent,
  BrandOperationsSceneId,
} from './content';
import {brandNarrationAssetByScene} from './narrationManifest';
import {
  NARRATION_TAIL_BUFFER_FRAMES,
  type BrandOperationsTimeline,
  type SubtitleCue,
} from './timeline';

const subtitleSegments: Record<BrandOperationsSceneId, readonly string[]> = {
  S01: [
    '很多品牌的问题，\n不是广告投得不够',
    '内容做得不够，\n也不是经营动作太少',
    '真正的问题是，\n没有人持续回答',
    '下一单位资源，\n究竟投向哪里最有价值？',
  ],
  S02: [
    '广告代投优化消耗、订单和平台 ROI',
    '渠道代运营优化的是渠道 GMV',
    '经营咨询提供的是策略建议',
    '但品牌真正面对的是商品与价格',
    '内容、客户、库存和现金流',
    '共同作用的整体经营结果',
  ],
  S03: [
    '品牌经营托管，\n在品牌授权和风险约束下',
    '对可变经营资源进行持续配置',
    '它不是替品牌做更多事情',
    '而是决定什么应该做、投入多少',
    '什么时候停止，\n结果是否真正创造增量价值',
  ],
  S04: [
    '从纯品牌视角看，\n渠道只是触达和交易工具',
    '真正需要经营的是六类资产',
    '商品资产、价格资产和内容资产',
    '客户资产与经营资本',
    '以及组织的执行和学习能力',
  ],
  S05: [
    '因此，品牌经营不能只追求 GMV',
    '低价、补贴和激进获客\n可以迅速放大销售额',
    '却可能同时降低贡献利润',
    '客户质量和现金安全也会承压',
    '统一目标是在规模和经营约束下',
    '最大化风险调整后的\n增量贡献利润',
  ],
  S06: [
    '这套系统按照一个持续闭环运行',
    '先设定经营目标，\n再配置商品、价格和预算',
    '执行内容、获客和客户动作',
    '通过实验和反事实测量增量',
    '完成利润结算，并核对真实增量',
    '最后把结果回写到\n模型、规则和授权等级中',
  ],
  S07: [
    '关键不是把所有决策交给 AI',
    '品牌定位、核心价格体系和总预算',
    '这些核心决策仍然属于品牌',
    '小幅预算调节、素材启停和异常止损',
    '可以逐步自动执行',
    '价格变化、主推商品调整',
    '以及跨预算池迁移，\n需要联合审批',
    '授权是一种动态等级',
    '收益越稳定，\n自动执行范围越大',
    '出现漂移或重大风险时，\n系统自动降级',
  ],
  S08: [
    '企业必须建立统一的经营事实层',
    '订单、成本、客户和商品',
    '内容、库存、CRM 动作和实验数据',
    '先形成统一指标和经营资产',
    '再进入反事实与客户价值模型',
    '价格弹性、预算响应和库存模型',
    '最终驱动经营工作台和风控审批',
  ],
  S09: [
    '举一个简单案例，\n某家居饰品品牌',
    '一个月实际广告前贡献利润\n为 72 万元',
    '72 万元减去 38 万元，\n得到 34 万元增量广告前利润',
    '再扣除 22 万元新增成本，\n增量贡献利润为 12 万元',
    '保守下界仍有 8.5 万元',
    '如果下一档新增 5 万元预算',
    '只能增加 320 名客户',
    '边际获客成本已经超过安全上限',
    '系统不会继续扩张',
    '而是回到商品、价格、内容或客群\n重新优化',
  ],
  S10: [
    '企业不需要一步进入全自动经营',
    '正确路径分为四个阶段',
    '先统一利润口径，\n让账能够算准',
    '再选择一个经营单元试托管',
    '证明策略创造的真实增量',
    '随后接管新增可变预算，\n实现稳定扩量',
    '最后形成多模型、多智能体',
    '以及动态授权的品牌经营系统',
  ],
  S11: [
    '品牌经营托管的本质',
    '不是替品牌执行更多动作',
    '而是建立一套持续回答\n资源投向的经营系统',
    '真实经营数据与品牌决策授权',
    '可验证反事实与供应链协同',
    '增量利润利益共享也必须成立',
    '托管方才可能从服务商升级为',
    '品牌经营共同体',
  ],
};

export type SubtitleTimingOverride = {
  cueIndex: number | 'last';
  startRatio?: number;
  endRatio?: number;
};

const edgeOverrides = (
  lastCueIndex: number,
): readonly SubtitleTimingOverride[] => [
  {cueIndex: 0, startRatio: 0},
  {cueIndex: lastCueIndex, endRatio: 1},
];

export const subtitleTimingOverrides: Record<
  BrandOperationsSceneId,
  readonly SubtitleTimingOverride[]
> = {
  S01: edgeOverrides(3),
  S02: edgeOverrides(5),
  S03: edgeOverrides(4),
  S04: edgeOverrides(4),
  S05: edgeOverrides(5),
  S06: edgeOverrides(5),
  S07: edgeOverrides(9),
  S08: edgeOverrides(6),
  S09: [
    {cueIndex: 0, startRatio: 0, endRatio: 0.085},
    {cueIndex: 1, startRatio: 0.085, endRatio: 0.18},
    {cueIndex: 2, startRatio: 0.18, endRatio: 0.36},
    {cueIndex: 3, startRatio: 0.36, endRatio: 0.52},
    {cueIndex: 4, startRatio: 0.52, endRatio: 0.6},
    {cueIndex: 5, startRatio: 0.6, endRatio: 0.69},
    {cueIndex: 6, startRatio: 0.69, endRatio: 0.76},
    {cueIndex: 7, startRatio: 0.76, endRatio: 0.85},
    {cueIndex: 8, startRatio: 0.85, endRatio: 0.9},
    {cueIndex: 9, startRatio: 0.9, endRatio: 1},
  ],
  S10: edgeOverrides(7),
  S11: [
    {cueIndex: 0, startRatio: 0, endRatio: 0.1},
    {cueIndex: 1, startRatio: 0.1, endRatio: 0.22},
    {cueIndex: 2, startRatio: 0.22, endRatio: 0.42},
    {cueIndex: 3, startRatio: 0.42, endRatio: 0.54},
    {cueIndex: 4, startRatio: 0.54, endRatio: 0.66},
    {cueIndex: 5, startRatio: 0.66, endRatio: 0.78},
    {cueIndex: 6, startRatio: 0.78, endRatio: 0.9},
    {cueIndex: 7, startRatio: 0.9, endRatio: 1},
  ],
};

export const countSubtitleCharacters = (text: string) =>
  [...text].filter((character) => !/[\s，。！？；：、“”《》,.]/u.test(character))
    .length;

export const getSubtitleSegments = (scene: BrandOperationsSceneContent) =>
  subtitleSegments[scene.id];

const getCueWeight = (text: string) => {
  const visibleCharacters = countSubtitleCharacters(text);
  const pauseWeight = (text.match(/[，；：。！？]/gu) ?? []).length * 1.8;
  return visibleCharacters + pauseWeight;
};

export type BrandOperationsSubtitles = Record<
  BrandOperationsSceneId,
  readonly SubtitleCue[]
>;

const validateRatio = (value: number, sceneId: BrandOperationsSceneId) => {
  if (value < 0 || value > 1) {
    throw new Error(`${sceneId} subtitle timing ratio must be between 0 and 1.`);
  }
};

const applySubtitleTimingOverrides = ({
  sceneId,
  sceneStartFrame,
  availableFrames,
  cues,
}: {
  sceneId: BrandOperationsSceneId;
  sceneStartFrame: number;
  availableFrames: number;
  cues: readonly SubtitleCue[];
}) => {
  const adjusted = cues.map((cue) => ({...cue}));
  for (const override of subtitleTimingOverrides[sceneId]) {
    const cueIndex = override.cueIndex === 'last' ? adjusted.length - 1 : override.cueIndex;
    const cue = adjusted[cueIndex];
    if (!cue) throw new Error(`${sceneId} subtitle override references cue ${cueIndex}.`);

    if (override.startRatio !== undefined) {
      validateRatio(override.startRatio, sceneId);
      cue.startFrame = sceneStartFrame + Math.round(override.startRatio * availableFrames);
    }
    if (override.endRatio !== undefined) {
      validateRatio(override.endRatio, sceneId);
      cue.endFrame = sceneStartFrame + Math.round(override.endRatio * availableFrames);
    }
  }

  for (const [index, cue] of adjusted.entries()) {
    if (cue.endFrame <= cue.startFrame) {
      throw new Error(`${sceneId} subtitle cue ${index} has an empty interval.`);
    }
    if (index > 0 && cue.startFrame < adjusted[index - 1]!.endFrame) {
      throw new Error(`${sceneId} subtitle cue ${index} overlaps the previous cue.`);
    }
    if (cue.endFrame > sceneStartFrame + availableFrames) {
      throw new Error(`${sceneId} subtitle cue ${index} exceeds narration bounds.`);
    }
  }
  return adjusted;
};

export const buildBrandOperationsSubtitles = (
  timeline: BrandOperationsTimeline,
): BrandOperationsSubtitles => {
  const entries = timeline.scenes.map((scene) => {
    const segments = getSubtitleSegments(scene.content);
    const weights = segments.map(getCueWeight);
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const narrationDurationFrames = Math.ceil(
      brandNarrationAssetByScene[scene.content.id].finalDurationSeconds *
        timeline.fps,
    );
    const availableFrames = Math.min(
      narrationDurationFrames,
      scene.durationInFrames - NARRATION_TAIL_BUFFER_FRAMES,
    );
    let cursor = scene.startFrame;
    let allocatedWeight = 0;

    const weightedCues = segments.map((text, index) => {
      allocatedWeight += weights[index]!;
      const isLast = index === segments.length - 1;
      const endFrame = isLast
        ? scene.startFrame + availableFrames
        : scene.startFrame +
          Math.round((allocatedWeight / totalWeight) * availableFrames);
      const cue = {text, startFrame: cursor, endFrame};
      cursor = endFrame;
      return cue;
    });

    const cues = applySubtitleTimingOverrides({
      sceneId: scene.content.id,
      sceneStartFrame: scene.startFrame,
      availableFrames,
      cues: weightedCues,
    });

    return [scene.content.id, cues] as const;
  });

  return Object.fromEntries(entries) as unknown as BrandOperationsSubtitles;
};
