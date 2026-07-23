export const BRAND_OPERATIONS_CTA = '下载《品牌经营托管白皮书》';

export const brandOperationsSceneCopy = {
  S07: {
    screenText: '授权是动态等级，不是一次性放权',
    headingEyebrow: '决策权限按风险与确定性分层',
    levels: [
      {
        id: 'automatic',
        sequence: 'L1',
        label: '自动执行',
        owner: '系统在边界内执行',
      },
      {
        id: 'joint',
        sequence: 'L2',
        label: '联合审批',
        owner: '系统建议，品牌确认',
      },
      {
        id: 'brand',
        sequence: 'L3',
        label: '品牌决策',
        owner: '品牌保留最终决定权',
      },
    ],
    actions: [
      {
        id: 'budget-adjustment',
        label: '小幅预算调节',
        expandedLabel: '更高但仍在阈值内的预算调节',
        policy: 'threshold-dynamic',
      },
      {
        id: 'material-toggle',
        label: '素材启停',
        policy: 'always-automatic',
      },
      {
        id: 'anomaly-stop',
        label: '异常止损',
        policy: 'always-automatic',
      },
      {
        id: 'low-risk-playbook',
        label: '同类低风险策略复用',
        policy: 'expansion-eligible',
      },
      {
        id: 'price-change',
        label: '价格变化',
        policy: 'always-joint',
      },
      {
        id: 'hero-product',
        label: '主推商品调整',
        policy: 'always-joint',
      },
      {
        id: 'cross-budget-migration',
        label: '跨预算池迁移',
        policy: 'always-joint',
      },
      {
        id: 'brand-positioning',
        label: '品牌定位',
        policy: 'always-brand',
      },
      {
        id: 'core-pricing',
        label: '核心价格体系',
        policy: 'always-brand',
      },
      {
        id: 'total-budget',
        label: '总预算',
        policy: 'always-brand',
      },
    ],
    phaseLabels: {
      baseline: '常态边界：按决策等级执行',
      expanding: '收益稳定 → 扩大自动执行边界',
      contracting: '漂移或重大风险 → 自动收缩授权',
    },
    subtitles: {
      baseline:
        '品牌保留核心决策，小幅调节与异常止损可以在明确边界内自动执行。',
      expanding: '收益越稳定，系统可自动执行的范围越大。',
      contracting:
        '一旦出现漂移或重大风险，授权自动收缩并回到审批。',
    },
    missingAssets: [],
  },
  S08: {
    screenText: '数据向上，决策向下',
    heading: '四层系统，把经营事实转化为受控决策',
    layers: [
      {
        id: 'facts',
        sequence: '01',
        label: '经营事实层',
        detail: '形成可追溯的统一经营事实',
        examples: ['订单与成本', '客户与商品', '内容与库存', 'CRM 动作与实验'],
      },
      {
        id: 'assets',
        sequence: '02',
        label: '统一指标与资产层',
        detail: '统一口径，沉淀经营资产',
        examples: ['增量利润', '客户质量', '商品效率', '现金安全'],
      },
      {
        id: 'models',
        sequence: '03',
        label: '模型与反事实层',
        detail: '评估不执行时的结果与响应曲线',
        examples: ['反事实', '客户价值', '价格弹性', '预算与库存模型'],
      },
      {
        id: 'workbench',
        sequence: '04',
        label: '工作台与风控层',
        detail: '输出动作，执行审批与风险控制',
        examples: ['经营工作台', '风控审批', '授权边界', '执行回写'],
      },
    ],
    flows: [
      {
        id: 'data',
        label: '数据向上聚合',
        direction: 'up',
        tone: 'accent',
        dash: '',
      },
      {
        id: 'decision',
        label: '决策向下执行',
        direction: 'down',
        tone: 'primary',
        dash: '16 12',
      },
    ],
    subtitles: {
      foundation:
        '订单、成本、客户、商品、内容、库存和实验，先形成统一经营事实。',
      models:
        '统一指标与资产进入模型和反事实层，形成可验证的经营判断。',
      decisions: '数据向上聚合，决策经过工作台与风控后向下执行。',
    },
    missingAssets: [],
  },
  S09: {
    screenText: 'HOLD / TEST',
    heading: '从增量成立，到边际扩张止步',
    exampleLabel: '白皮书示例测算',
    phases: {
      validated: '本轮策略有效',
      threshold: '下一档预算评估',
    },
    equations: {
      incrementalPreAd: '增量广告前利润',
      incrementalContribution: '增量贡献利润',
      conservativeLowerBound: '保守下界',
      marginalCac: '边际获客成本',
      safeLimit: '安全上限',
    },
    decisions: {
      expand: '当前策略成立',
      hold: '暂停扩张，回到商品、价格、内容或客群继续测试',
    },
    subtitles: {
      validated: '扣除反事实和新增成本后，本轮策略仍创造真实增量。',
      lowerBound: '保守下界仍为正，当前策略成立。',
      threshold: '下一档预算的边际获客成本，已经超过安全上限。',
      hold: '系统从扩大投入切换为暂停扩张、继续测试。',
    },
    missingAssets: [],
  },
  S10: {
    screenText: '账能算准 → 证明增量 → 稳定扩量 → 持续学习',
    heading: '从可核算试点，逐步走向动态授权',
    eyebrow: '四阶段实施路线',
    stages: [
      {
        id: 'profit-standard',
        sequence: '01',
        label: '统一利润口径',
        outcome: '验收：同一订单得到一致贡献利润',
      },
      {
        id: 'managed-pilot',
        sequence: '02',
        label: '单一经营单元试托管',
        outcome: '验收：用对照实验验证真实增量',
      },
      {
        id: 'variable-budget',
        sequence: '03',
        label: '接管新增可变预算',
        outcome: '验收：在风险阈值内稳定扩量',
      },
      {
        id: 'dynamic-system',
        sequence: '04',
        label: '多模型 / 多 Agent / 动态授权',
        outcome: '验收：经营结果持续回写规则与权限',
      },
    ],
    subtitles: {
      foundation: '先统一利润口径，让每一笔经营结果都能算准。',
      pilot: '再用单一经营单元证明真实增量。',
      scale: '随后接管新增可变预算，在风险边界内稳定扩量。',
      system: '最终形成多模型、多智能体和动态授权的经营系统。',
    },
    missingAssets: [],
  },
  S11: {
    screenText: '品牌经营共同体',
    heading: '五个条件同时成立，托管才能成为共同经营',
    eyebrow: '从服务关系到共同体',
    conditions: [
      {id: 'data', label: '真实经营数据'},
      {id: 'authorization', label: '品牌决策授权'},
      {id: 'counterfactual', label: '可验证反事实'},
      {id: 'supply-chain', label: '供应链协同'},
      {id: 'shared-upside', label: '增量利润利益共享'},
    ],
    destination: '品牌经营共同体',
    cta: BRAND_OPERATIONS_CTA,
    subtitles: {
      conditions: '数据、授权、反事实、供应链与利益共享，必须同时成立。',
      destination: '托管方才可能从服务商升级为品牌经营共同体。',
    },
    missingAssets: [],
  },
} as const;

export type BrandOperationsSceneId =
  | 'S01'
  | 'S02'
  | 'S03'
  | 'S04'
  | 'S05'
  | 'S06'
  | 'S07'
  | 'S08'
  | 'S09'
  | 'S10'
  | 'S11';

export type BrandOperationsSceneContent = {
  id: BrandOperationsSceneId;
  startSeconds: number;
  endSeconds: number;
  title: string;
  narration: string;
  screenText: string;
  cta?: string;
};

export const brandOperationsScenes: readonly BrandOperationsSceneContent[] = [
  {
    id: 'S01',
    startSeconds: 0,
    endSeconds: 9,
    title: '反常识开场',
    narration:
      '很多品牌的问题，不是广告投得不够、内容做得不够，也不是经营动作太少。真正的问题是，没有人持续回答：下一单位资源，究竟投向哪里最有价值？',
    screenText: '下一单位资源，投向哪里最有价值？',
  },
  {
    id: 'S02',
    startSeconds: 9,
    endSeconds: 30,
    title: '传统模式缺口',
    narration:
      '广告代投优化的是消耗、订单和平台 ROI；渠道代运营优化的是渠道 GMV；经营咨询提供的是策略建议。但品牌真正面对的，是商品、价格、内容、客户、库存和现金流共同作用的经营结果。',
    screenText: '局部最优 ≠ 品牌整体最优',
  },
  {
    id: 'S03',
    startSeconds: 30,
    endSeconds: 50,
    title: '新品类定义',
    narration:
      '品牌经营托管，是在品牌授权和风险约束下，对可变经营资源进行持续配置。它不是替品牌做更多事情，而是决定什么应该做、投入多少、什么时候停止，以及结果是否真正创造了增量价值。',
    screenText: '经营资本配置，而不是动作外包',
  },
  {
    id: 'S04',
    startSeconds: 50,
    endSeconds: 75,
    title: '六类经营资产',
    narration:
      '从纯品牌视角看，渠道只是触达和交易工具。真正需要经营的是六类资产：商品资产、价格资产、内容资产、客户资产、经营资本，以及组织的执行和学习能力。',
    screenText: '渠道只是工具，品牌资产才是中心',
  },
  {
    id: 'S05',
    startSeconds: 75,
    endSeconds: 98,
    title: '统一经营目标',
    narration:
      '因此，品牌经营不能只追求 GMV。低价、补贴和激进获客可以迅速放大销售额，却可能同时降低贡献利润、客户质量和现金安全。统一目标应该是：在规模和经营约束下，最大化风险调整后的增量贡献利润。',
    screenText: '真实增量利润 = 实际结果 − 反事实结果 − 新增成本',
  },
  {
    id: 'S06',
    startSeconds: 98,
    endSeconds: 125,
    title: '经营闭环',
    narration:
      '这套系统按照一个持续闭环运行：先设定经营目标，再配置商品、价格和预算；执行内容、获客和客户动作；通过实验和反事实测量增量；完成利润结算；最后把结果回写到模型、规则和授权等级中。',
    screenText: '结果用于更新下一轮决策',
  },
  {
    id: 'S07',
    startSeconds: 125,
    endSeconds: 147,
    title: '动态授权',
    narration:
      '关键并不是把所有决策交给 AI。品牌定位、核心价格体系和总预算仍然属于品牌。小幅预算调节、素材启停和异常止损，可以逐步自动执行。价格变化、主推商品调整和跨预算池迁移，则需要联合审批。授权是一种动态等级：收益越稳定，自动执行范围越大；一旦出现漂移或重大风险，系统就自动降级。',
    screenText: brandOperationsSceneCopy.S07.screenText,
  },
  {
    id: 'S08',
    startSeconds: 147,
    endSeconds: 172,
    title: '系统架构',
    narration:
      '要做到这一点，企业必须建立统一的经营事实层。订单、成本、客户、商品、内容、库存、CRM 动作和实验数据，先形成统一指标和经营资产，再进入反事实、客户价值、价格弹性、预算响应和库存模型，最终驱动经营工作台和风控审批。',
    screenText: brandOperationsSceneCopy.S08.screenText,
  },
  {
    id: 'S09',
    startSeconds: 172,
    endSeconds: 205,
    title: '经营案例',
    narration:
      '举一个简单案例。某家居饰品品牌，一个月实际广告前贡献利润是 72 万元。如果不执行本次策略，反事实利润预计为 38 万元，那么策略创造了 34 万元增量广告前利润。扣除 22 万元新增获客和经营成本，增量贡献利润为 12 万元，保守下界仍有 8.5 万元。但如果下一档新增 5 万元预算，只能增加 320 名客户，边际获客成本已经超过安全上限，系统就不会继续扩张，而是回到商品、价格、内容或客群重新优化。',
    screenText: brandOperationsSceneCopy.S09.screenText,
  },
  {
    id: 'S10',
    startSeconds: 205,
    endSeconds: 228,
    title: '实施路线',
    narration:
      '企业也不需要一步进入全自动经营。正确路径是四个阶段：先统一利润口径，让账能够算准；再选择一个经营单元试托管，证明真实增量；随后接管新增可变预算，稳定扩量；最后形成多模型、多 Agent 和动态授权的品牌经营系统。',
    screenText: brandOperationsSceneCopy.S10.screenText,
  },
  {
    id: 'S11',
    startSeconds: 228,
    endSeconds: 250,
    title: '结论与 CTA',
    narration:
      '品牌经营托管的本质，不是替品牌执行更多动作，而是建立一套能够持续回答“下一单位资源投向哪里最有价值”的经营系统。只有真实经营数据、品牌决策授权、可验证反事实、供应链协同和增量利润利益共享同时成立，托管方才可能从服务商升级为品牌经营共同体。',
    screenText: brandOperationsSceneCopy.S11.screenText,
    cta: brandOperationsSceneCopy.S11.cta,
  },
];

const caseInputs = {
  actualPreAdContributionWan: 72,
  counterfactualProfitWan: 38,
  incrementalCostWan: 22,
  conservativeLowerBoundWan: 8.5,
  nextBudgetYuan: 50_000,
  newCustomers: 320,
  safeCacLimitYuan: 138.46,
} as const;

export const caseMetrics = {
  ...caseInputs,
  incrementalPreAdProfitWan:
    caseInputs.actualPreAdContributionWan - caseInputs.counterfactualProfitWan,
  incrementalContributionWan:
    caseInputs.actualPreAdContributionWan -
    caseInputs.counterfactualProfitWan -
    caseInputs.incrementalCostWan,
  marginalCacYuan: caseInputs.nextBudgetYuan / caseInputs.newCustomers,
} as const;

export const formatNumber = (value: number) =>
  new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2}).format(value);

export const formatWan = (value: number) => `${formatNumber(value)} 万元`;

export const formatCac = (value: number) => `${formatNumber(value)} 元`;
