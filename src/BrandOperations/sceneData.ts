import {defineSceneCue, type SceneCueRatio} from './cues';
import {
  brandOperationsSceneCopy,
  caseMetrics,
  formatNumber,
} from './content';

export const HOOK_REFERENCE_DURATION = 270;
export const STRUCTURAL_GAP_REFERENCE_DURATION = 630;
export const DEFINITION_REFERENCE_DURATION = 600;
export const ASSETS_REFERENCE_DURATION = 750;
export const OBJECTIVE_REFERENCE_DURATION = 690;
export const OPERATING_LOOP_REFERENCE_DURATION = 810;
export const AUTHORIZATION_REFERENCE_DURATION = 660;
export const SYSTEM_REFERENCE_DURATION = 750;
export const CASE_REFERENCE_DURATION = 990;
export const ROADMAP_REFERENCE_DURATION = 690;
export const CONCLUSION_REFERENCE_DURATION = 660;

export type MetricSignalTone = 'primary' | 'positive' | 'risk';
export type MetricSignalId =
  | 'budget'
  | 'gmv'
  | 'profit-cash'
  | 'inventory';

export type MetricSignalData = {
  id: MetricSignalId;
  eyebrow: string;
  label: string;
  value: string;
  detail: string;
  tone: MetricSignalTone;
  revealAtRatio: SceneCueRatio;
  bars: readonly number[];
};

export const HOOK_METRIC_SIGNALS: readonly MetricSignalData[] = [
  {
    id: 'budget',
    eyebrow: '投入信号',
    label: '营销预算',
    value: '+28%',
    detail: '资源投入持续上升',
    tone: 'primary',
    revealAtRatio: defineSceneCue(0, HOOK_REFERENCE_DURATION),
    bars: [24, 34, 46, 61, 74],
  },
  {
    id: 'gmv',
    eyebrow: '规模信号',
    label: 'GMV',
    value: '+41%',
    detail: '交易规模同步增长',
    tone: 'positive',
    revealAtRatio: defineSceneCue(36, HOOK_REFERENCE_DURATION),
    bars: [28, 40, 52, 70, 88],
  },
  {
    id: 'profit-cash',
    eyebrow: '经营信号',
    label: '利润与现金',
    value: '-6%',
    detail: '贡献利润横盘，现金承压',
    tone: 'risk',
    revealAtRatio: defineSceneCue(78, HOOK_REFERENCE_DURATION),
    bars: [76, 68, 62, 54, 42],
  },
  {
    id: 'inventory',
    eyebrow: '风险信号',
    label: '库存压力',
    value: '+19 天',
    detail: '周转天数继续拉长',
    tone: 'risk',
    revealAtRatio: defineSceneCue(126, HOOK_REFERENCE_DURATION),
    bars: [30, 38, 50, 66, 82],
  },
] as const;

export const hookSceneData = {
  heading: '经营信号并不总是同向',
  questionEyebrow: '真正需要持续回答的问题',
  openingSubtitle: '预算和 GMV 都在增长，利润、现金与库存却同时承压。',
  missingAssets: [],
  cues: {
    metricFadeStart: defineSceneCue(196, HOOK_REFERENCE_DURATION),
    metricFadeEnd: defineSceneCue(220, HOOK_REFERENCE_DURATION),
    questionReveal: defineSceneCue(210, HOOK_REFERENCE_DURATION),
    questionEntranceEnd: defineSceneCue(228, HOOK_REFERENCE_DURATION),
  },
} as const;

export type StructuralColumnData = {
  service: string;
  objective: string;
  result: string;
};

export const STRUCTURAL_COLUMNS: readonly StructuralColumnData[] = [
  {
    service: '广告代投',
    objective: '消耗 / 订单 / 平台 ROI',
    result: '平台指标上升',
  },
  {
    service: '渠道代运营',
    objective: '渠道 GMV',
    result: '渠道规模上升',
  },
  {
    service: '经营咨询',
    objective: '策略建议',
    result: '方案数量增加',
  },
] as const;

export const structuralGapSceneData = {
  heading: '三种专业服务，都在优化自己的局部目标',
  localObjectiveLabel: '局部优化对象',
  responsibilityEyebrow: '中央责任缺口',
  responsibilityLabel: '整体经营结果',
  responsibilityQuestion: '谁负责？',
  thesisLeft: '局部最优',
  thesisOperator: '≠',
  thesisRight: '品牌整体最优',
  subtitles: {
    localObjectives: '每个服务商都能让自己的指标变好。',
    responsibilityGap: '商品、价格、内容、客户、库存与现金，共同决定整体结果。',
  },
  missingAssets: [],
  cues: {
    responsibilityGap: defineSceneCue(180, STRUCTURAL_GAP_REFERENCE_DURATION),
    responsibilityEntranceEnd: defineSceneCue(
      208,
      STRUCTURAL_GAP_REFERENCE_DURATION,
    ),
    thesis: defineSceneCue(510, STRUCTURAL_GAP_REFERENCE_DURATION),
    thesisEntranceEnd: defineSceneCue(536, STRUCTURAL_GAP_REFERENCE_DURATION),
  },
} as const;

export type ResourceNodeId =
  | 'product'
  | 'price'
  | 'content'
  | 'acquisition'
  | 'customer'
  | 'inventory-cash';

export type ResourceNodeData = {
  id: ResourceNodeId;
  label: string;
  angle: number;
};

export const RESOURCE_NODES: readonly ResourceNodeData[] = [
  {id: 'product', label: '商品', angle: -90},
  {id: 'price', label: '价格', angle: -30},
  {id: 'content', label: '内容', angle: 30},
  {id: 'acquisition', label: '获客', angle: 90},
  {id: 'customer', label: '客户经营', angle: 150},
  {id: 'inventory-cash', label: '库存与现金', angle: 210},
] as const;

export type ResourceDecisionState = 'EXPAND' | 'TEST' | 'HOLD' | 'STOP';
export type ResourceDecisionTone = 'positive' | 'primary' | 'neutral' | 'risk';

export type ResourceDecisionData = {
  state: ResourceDecisionState;
  label: string;
  tone: ResourceDecisionTone;
  revealAtRatio: SceneCueRatio;
};

export const RESOURCE_DECISIONS: readonly ResourceDecisionData[] = [
  {
    state: 'EXPAND',
    label: '扩大有效投入',
    tone: 'positive',
    revealAtRatio: defineSceneCue(210, DEFINITION_REFERENCE_DURATION),
  },
  {
    state: 'TEST',
    label: '小步验证假设',
    tone: 'primary',
    revealAtRatio: defineSceneCue(330, DEFINITION_REFERENCE_DURATION),
  },
  {
    state: 'HOLD',
    label: '暂停追加资源',
    tone: 'neutral',
    revealAtRatio: defineSceneCue(450, DEFINITION_REFERENCE_DURATION),
  },
  {
    state: 'STOP',
    label: '触发风险止损',
    tone: 'risk',
    revealAtRatio: defineSceneCue(570, DEFINITION_REFERENCE_DURATION),
  },
] as const;

export const definitionSceneData = {
  heading: '从“动作外包”转向“经营资本配置”',
  formula: '品牌授权 × 风险约束 × 持续配置',
  centerEyebrow: '经营决策中心',
  centerTitle: '品牌经营托管',
  decisionListHeading: '每轮资源决策',
  subtitles: {
    setup: '对六类可变经营资源，建立统一的配置中心。',
    decisions: '决定做什么、投入多少、何时暂停，以及何时止损。',
  },
  missingAssets: [],
  cues: {
    definitionEntranceEnd: defineSceneCue(24, DEFINITION_REFERENCE_DURATION),
    decisionSubtitle: defineSceneCue(210, DEFINITION_REFERENCE_DURATION),
  },
} as const;

export type OperatingAssetId =
  | 'product'
  | 'price'
  | 'content'
  | 'customer'
  | 'capital'
  | 'learning';

export type OperatingAssetData = {
  id: OperatingAssetId;
  sequence: string;
  label: string;
  description: string;
  color: string;
  revealAtRatio: SceneCueRatio;
};

export const OPERATING_ASSETS: readonly OperatingAssetData[] = [
  {
    id: 'product',
    sequence: '01',
    label: '商品',
    description: '组合、生命周期与供给效率',
    color: '#2F80ED',
    revealAtRatio: defineSceneCue(45, ASSETS_REFERENCE_DURATION),
  },
  {
    id: 'price',
    sequence: '02',
    label: '价格',
    description: '价格带、弹性与促销边界',
    color: '#377DFF',
    revealAtRatio: defineSceneCue(115, ASSETS_REFERENCE_DURATION),
  },
  {
    id: 'content',
    sequence: '03',
    label: '内容',
    description: '信息资产、素材效率与复用',
    color: '#4C8DEB',
    revealAtRatio: defineSceneCue(185, ASSETS_REFERENCE_DURATION),
  },
  {
    id: 'customer',
    sequence: '04',
    label: '客户',
    description: '关系质量、复购与长期价值',
    color: '#5B8DEF',
    revealAtRatio: defineSceneCue(255, ASSETS_REFERENCE_DURATION),
  },
  {
    id: 'capital',
    sequence: '05',
    label: '经营资本',
    description: '预算、库存与现金安全',
    color: '#526A85',
    revealAtRatio: defineSceneCue(325, ASSETS_REFERENCE_DURATION),
  },
  {
    id: 'learning',
    sequence: '06',
    label: '组织学习',
    description: '执行能力、规则沉淀与迭代',
    color: '#3488C7',
    revealAtRatio: defineSceneCue(395, ASSETS_REFERENCE_DURATION),
  },
] as const;

export const assetsSceneData = {
  heading: '真正需要持续经营的，是六类品牌资产',
  assetEyebrow: '品牌经营资产',
  centerStatement: '资产决定长期经营能力',
  channel: {
    label: '渠道',
    role: '外圈触达与交易工具',
    examples: ['内容平台', '电商平台', '线下终端'],
  },
  subtitles: {
    assets: '商品、价格、内容、客户、经营资本和组织学习，构成品牌经营的核心资产。',
    channel: '渠道位于外圈，承担触达和交易，但不是经营系统的中心。',
  },
  missingAssets: [],
  cues: {
    headingEntranceEnd: defineSceneCue(28, ASSETS_REFERENCE_DURATION),
    channelReveal: defineSceneCue(500, ASSETS_REFERENCE_DURATION),
    channelEntranceEnd: defineSceneCue(536, ASSETS_REFERENCE_DURATION),
  },
} as const;

export type ObjectiveMetricId =
  | 'gmv'
  | 'profit'
  | 'customer-quality'
  | 'cash-safety';
export type ObjectiveMetricTone = 'primary' | 'risk';

export type ObjectiveMetricData = {
  id: ObjectiveMetricId;
  label: string;
  detail: string;
  tone: ObjectiveMetricTone;
  values: readonly number[];
};

export const OBJECTIVE_METRICS: readonly ObjectiveMetricData[] = [
  {
    id: 'gmv',
    label: 'GMV',
    detail: '规模快速上升',
    tone: 'primary',
    values: [34, 42, 55, 68, 82, 94],
  },
  {
    id: 'profit',
    label: '贡献利润',
    detail: '补贴侵蚀利润',
    tone: 'risk',
    values: [82, 78, 70, 61, 50, 42],
  },
  {
    id: 'customer-quality',
    label: '客户质量',
    detail: '低意向客户增加',
    tone: 'risk',
    values: [78, 75, 68, 60, 54, 47],
  },
  {
    id: 'cash-safety',
    label: '现金安全',
    detail: '回款与库存承压',
    tone: 'risk',
    values: [86, 80, 72, 63, 51, 39],
  },
] as const;

export const objectiveSceneData = {
  heading: '规模增长，不等于经营质量同步改善',
  chartEyebrow: '同一经营周期 / 指数化趋势',
  divergenceLabel: '规模上升，三项经营约束同时承压',
  objectiveEyebrow: '统一经营目标',
  objective:
    '在规模和经营约束下，最大化风险调整后的增量贡献利润',
  formula: '真实增量利润 = 实际结果 − 反事实结果 − 新增成本',
  counterfactualLabel: '反事实',
  counterfactualExplanation: '如果不执行，本来会发生什么',
  subtitles: {
    divergence: 'GMV 可以快速上升，但贡献利润、客户质量和现金安全可能同时下降。',
    formula: '真正需要衡量的，是扣除反事实和新增成本之后的真实增量利润。',
    counterfactual: '反事实，就是如果不执行这次策略，本来会发生什么。',
  },
  missingAssets: [],
  cues: {
    chartEntranceEnd: defineSceneCue(32, OBJECTIVE_REFERENCE_DURATION),
    divergence: defineSceneCue(235, OBJECTIVE_REFERENCE_DURATION),
    formula: defineSceneCue(390, OBJECTIVE_REFERENCE_DURATION),
    formulaEntranceEnd: defineSceneCue(420, OBJECTIVE_REFERENCE_DURATION),
    counterfactual: defineSceneCue(520, OBJECTIVE_REFERENCE_DURATION),
    counterfactualEntranceEnd: defineSceneCue(548, OBJECTIVE_REFERENCE_DURATION),
  },
} as const;

export type OperatingLoopNodeId =
  | 'target'
  | 'allocation'
  | 'execution'
  | 'measurement'
  | 'settlement'
  | 'learning';

export type OperatingLoopNodeData = {
  id: OperatingLoopNodeId;
  sequence: string;
  label: string;
  detail: string;
  angle: number;
  activateAtRatio: SceneCueRatio;
};

export const OPERATING_LOOP_NODES: readonly OperatingLoopNodeData[] = [
  {
    id: 'target',
    sequence: '01',
    label: '目标',
    detail: '定义利润与风险约束',
    angle: -90,
    activateAtRatio: defineSceneCue(0, OPERATING_LOOP_REFERENCE_DURATION),
  },
  {
    id: 'allocation',
    sequence: '02',
    label: '配置',
    detail: '配置商品、价格与预算',
    angle: -30,
    activateAtRatio: defineSceneCue(110, OPERATING_LOOP_REFERENCE_DURATION),
  },
  {
    id: 'execution',
    sequence: '03',
    label: '执行',
    detail: '执行内容、获客与客户动作',
    angle: 30,
    activateAtRatio: defineSceneCue(220, OPERATING_LOOP_REFERENCE_DURATION),
  },
  {
    id: 'measurement',
    sequence: '04',
    label: '测量',
    detail: '实验与反事实测量增量',
    angle: 90,
    activateAtRatio: defineSceneCue(330, OPERATING_LOOP_REFERENCE_DURATION),
  },
  {
    id: 'settlement',
    sequence: '05',
    label: '结算',
    detail: '核算真实增量利润',
    angle: 150,
    activateAtRatio: defineSceneCue(440, OPERATING_LOOP_REFERENCE_DURATION),
  },
  {
    id: 'learning',
    sequence: '06',
    label: '学习',
    detail: '沉淀模型、规则与授权',
    angle: 210,
    activateAtRatio: defineSceneCue(550, OPERATING_LOOP_REFERENCE_DURATION),
  },
] as const;

export const loopSceneData = {
  heading: '经营系统按持续闭环运行',
  centerEyebrow: '每一轮经营',
  centerTitle: '用结果更新决策',
  feedback: {
    from: 'learning',
    to: 'target',
    fromLabel: '学习',
    toLabel: '目标',
    label: '学习结果回写目标与授权',
    detail: '更新下一轮目标、资源规则与自动执行边界',
  },
  subtitles: {
    cycle: '目标、配置、执行、测量、结算和学习，构成一轮完整经营闭环。',
    feedback: '学习结果必须回写目标和授权，才能真正进入下一轮。',
  },
  missingAssets: [],
  cues: {
    headingEntranceEnd: defineSceneCue(30, OPERATING_LOOP_REFERENCE_DURATION),
    feedback: defineSceneCue(690, OPERATING_LOOP_REFERENCE_DURATION),
    feedbackEntranceEnd: defineSceneCue(722, OPERATING_LOOP_REFERENCE_DURATION),
  },
} as const;

export type AuthorizationLevelId = 'automatic' | 'joint' | 'brand';
export type AuthorizationPhase = 'baseline' | 'expanding' | 'contracting';
export type AuthorizationTone = 'primary' | 'positive' | 'risk';
export type AuthorizationActionId =
  (typeof brandOperationsSceneCopy.S07.actions)[number]['id'];
export type AuthorizationActionPolicy =
  (typeof brandOperationsSceneCopy.S07.actions)[number]['policy'];
export type AuthorizationActionData = {
  id: AuthorizationActionId;
  label: string;
  expandedLabel?: string;
  policy: AuthorizationActionPolicy;
};

export type AuthorizationLevelData = {
  id: AuthorizationLevelId;
  sequence: string;
  label: string;
  owner: string;
  revealAtRatio: SceneCueRatio;
};

const authorizationLevelRevealFrames = [35, 105, 175] as const;

export const AUTHORIZATION_LEVELS: readonly AuthorizationLevelData[] =
  brandOperationsSceneCopy.S07.levels.map((level, index) => ({
    ...level,
    revealAtRatio: defineSceneCue(
      authorizationLevelRevealFrames[index],
      AUTHORIZATION_REFERENCE_DURATION,
    ),
  }));

export const AUTHORIZATION_ACTIONS: readonly AuthorizationActionData[] =
  brandOperationsSceneCopy.S07.actions;

export const authorizationSceneData = {
  sourceCopy: brandOperationsSceneCopy.S07,
  heading: brandOperationsSceneCopy.S07.screenText,
  headingEyebrow: brandOperationsSceneCopy.S07.headingEyebrow,
  phaseLabels: brandOperationsSceneCopy.S07.phaseLabels,
  subtitles: brandOperationsSceneCopy.S07.subtitles,
  missingAssets: brandOperationsSceneCopy.S07.missingAssets,
  cues: {
    headingEntranceEnd: defineSceneCue(28, AUTHORIZATION_REFERENCE_DURATION),
    expansion: defineSceneCue(300, AUTHORIZATION_REFERENCE_DURATION),
    contraction: defineSceneCue(490, AUTHORIZATION_REFERENCE_DURATION),
  },
} as const;

export type SystemLayerId = 'facts' | 'assets' | 'models' | 'workbench';

export type SystemLayerData = {
  id: SystemLayerId;
  sequence: string;
  label: string;
  detail: string;
  examples: readonly string[];
  revealAtRatio: SceneCueRatio;
};

const systemLayerRevealFrames = [40, 130, 220, 310] as const;

export const SYSTEM_LAYERS: readonly SystemLayerData[] =
  brandOperationsSceneCopy.S08.layers.map((layer, index) => ({
    ...layer,
    revealAtRatio: defineSceneCue(
      systemLayerRevealFrames[index],
      SYSTEM_REFERENCE_DURATION,
    ),
  }));

export type SystemFlowData = {
  id: 'data' | 'decision';
  label: string;
  direction: 'up' | 'down';
  tone: 'accent' | 'primary';
  dash: string;
};

export const SYSTEM_FLOWS: readonly SystemFlowData[] =
  brandOperationsSceneCopy.S08.flows;

export const systemSceneData = {
  sourceCopy: brandOperationsSceneCopy.S08,
  heading: brandOperationsSceneCopy.S08.heading,
  headingEyebrow: brandOperationsSceneCopy.S08.screenText,
  subtitles: brandOperationsSceneCopy.S08.subtitles,
  missingAssets: brandOperationsSceneCopy.S08.missingAssets,
  cues: {
    headingEntranceEnd: defineSceneCue(28, SYSTEM_REFERENCE_DURATION),
    dataFlow: defineSceneCue(380, SYSTEM_REFERENCE_DURATION),
    decisionFlow: defineSceneCue(500, SYSTEM_REFERENCE_DURATION),
  },
} as const;

export type CaseEquationId =
  | 'incremental-pre-ad'
  | 'incremental-contribution'
  | 'conservative-lower-bound'
  | 'marginal-cac'
  | 'safe-limit';

export type CaseEquationData = {
  id: CaseEquationId;
  phase: 'validated' | 'threshold';
  label: string;
  expression: string;
  unit: string;
  tone: 'primary' | 'positive' | 'risk';
  revealAtRatio: SceneCueRatio;
};

export const CASE_EQUATIONS: readonly CaseEquationData[] = [
  {
    id: 'incremental-pre-ad',
    phase: 'validated',
    label: brandOperationsSceneCopy.S09.equations.incrementalPreAd,
    expression: `${formatNumber(caseMetrics.actualPreAdContributionWan)} − ${formatNumber(caseMetrics.counterfactualProfitWan)} = ${formatNumber(caseMetrics.incrementalPreAdProfitWan)}`,
    unit: '万元',
    tone: 'primary',
    revealAtRatio: defineSceneCue(40, CASE_REFERENCE_DURATION),
  },
  {
    id: 'incremental-contribution',
    phase: 'validated',
    label: brandOperationsSceneCopy.S09.equations.incrementalContribution,
    expression: `${formatNumber(caseMetrics.incrementalPreAdProfitWan)} − ${formatNumber(caseMetrics.incrementalCostWan)} = ${formatNumber(caseMetrics.incrementalContributionWan)}`,
    unit: '万元',
    tone: 'positive',
    revealAtRatio: defineSceneCue(180, CASE_REFERENCE_DURATION),
  },
  {
    id: 'conservative-lower-bound',
    phase: 'validated',
    label: brandOperationsSceneCopy.S09.equations.conservativeLowerBound,
    expression: `${brandOperationsSceneCopy.S09.equations.conservativeLowerBound} ${formatNumber(caseMetrics.conservativeLowerBoundWan)}`,
    unit: '万元',
    tone: 'positive',
    revealAtRatio: defineSceneCue(320, CASE_REFERENCE_DURATION),
  },
  {
    id: 'marginal-cac',
    phase: 'threshold',
    label: brandOperationsSceneCopy.S09.equations.marginalCac,
    expression: `${formatNumber(caseMetrics.nextBudgetYuan)} ÷ ${formatNumber(caseMetrics.newCustomers)} = ${formatNumber(caseMetrics.marginalCacYuan)}`,
    unit: '元 / 人',
    tone: 'primary',
    revealAtRatio: defineSceneCue(540, CASE_REFERENCE_DURATION),
  },
  {
    id: 'safe-limit',
    phase: 'threshold',
    label: brandOperationsSceneCopy.S09.equations.safeLimit,
    expression: `${formatNumber(caseMetrics.marginalCacYuan)} > ${formatNumber(caseMetrics.safeCacLimitYuan)}`,
    unit: '元 / 人',
    tone: 'risk',
    revealAtRatio: defineSceneCue(720, CASE_REFERENCE_DURATION),
  },
] as const;

export const caseSceneData = {
  sourceCopy: brandOperationsSceneCopy.S09,
  heading: brandOperationsSceneCopy.S09.heading,
  exampleLabel: brandOperationsSceneCopy.S09.exampleLabel,
  phases: brandOperationsSceneCopy.S09.phases,
  decisions: brandOperationsSceneCopy.S09.decisions,
  subtitles: brandOperationsSceneCopy.S09.subtitles,
  missingAssets: brandOperationsSceneCopy.S09.missingAssets,
  musicDuckDb: -5,
  cues: {
    headingEntranceEnd: defineSceneCue(28, CASE_REFERENCE_DURATION),
    phaseTwo: defineSceneCue(500, CASE_REFERENCE_DURATION),
    thresholdBreach: defineSceneCue(744, CASE_REFERENCE_DURATION),
  },
} as const;

export type RoadmapStageId =
  (typeof brandOperationsSceneCopy.S10.stages)[number]['id'];
export type RoadmapStageData =
  (typeof brandOperationsSceneCopy.S10.stages)[number] & {
    revealAtRatio: SceneCueRatio;
  };

const roadmapRevealFrames = [40, 175, 310, 445] as const;

export const ROADMAP_STAGES: readonly RoadmapStageData[] =
  brandOperationsSceneCopy.S10.stages.map((stage, index) => ({
    ...stage,
    revealAtRatio: defineSceneCue(
      roadmapRevealFrames[index],
      ROADMAP_REFERENCE_DURATION,
    ),
  }));

export const roadmapSceneData = {
  sourceCopy: brandOperationsSceneCopy.S10,
  heading: brandOperationsSceneCopy.S10.heading,
  eyebrow: brandOperationsSceneCopy.S10.eyebrow,
  subtitles: brandOperationsSceneCopy.S10.subtitles,
  missingAssets: brandOperationsSceneCopy.S10.missingAssets,
  cues: {
    headingEntranceEnd: defineSceneCue(28, ROADMAP_REFERENCE_DURATION),
  },
} as const;

export type ConclusionConditionId =
  (typeof brandOperationsSceneCopy.S11.conditions)[number]['id'];
export type ConclusionConditionData =
  (typeof brandOperationsSceneCopy.S11.conditions)[number] & {
    revealAtRatio: SceneCueRatio;
  };

const conclusionRevealFrames = [30, 100, 170, 240, 310] as const;

export const CONCLUSION_CONDITIONS: readonly ConclusionConditionData[] =
  brandOperationsSceneCopy.S11.conditions.map((condition, index) => ({
    ...condition,
    revealAtRatio: defineSceneCue(
      conclusionRevealFrames[index],
      CONCLUSION_REFERENCE_DURATION,
    ),
  }));

export const conclusionSceneData = {
  sourceCopy: brandOperationsSceneCopy.S11,
  heading: brandOperationsSceneCopy.S11.heading,
  eyebrow: brandOperationsSceneCopy.S11.eyebrow,
  destination: brandOperationsSceneCopy.S11.destination,
  cta: brandOperationsSceneCopy.S11.cta,
  subtitles: brandOperationsSceneCopy.S11.subtitles,
  missingAssets: brandOperationsSceneCopy.S11.missingAssets,
  cues: {
    headingEntranceEnd: defineSceneCue(28, CONCLUSION_REFERENCE_DURATION),
    destination: defineSceneCue(390, CONCLUSION_REFERENCE_DURATION),
    cta: defineSceneCue(520, CONCLUSION_REFERENCE_DURATION),
  },
} as const;
