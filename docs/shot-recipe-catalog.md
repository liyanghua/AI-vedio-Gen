# ResearchVideo 镜头配方目录

状态：规范性文档  
目录版本：`research-explainer-1`  
更新时间：2026-07-21

## 1. 目录契约

本目录定义 ResearchVideo 首版 18 个受限配方。配方不是 React 组件路径，也不是可执行脚本；它是内置注册表中的固定 ID、Schema、编译器和质量规则的集合。

```ts
interface ShotRecipeDefinition<Parameters> {
  id: ShotRecipeId;
  version: 1;
  family: RecipeFamily;
  kind: "beat" | "transition";
  purpose: string;
  compatibleSceneKinds: SceneKind[];
  semanticTags: SemanticTag[];
  durationRangeSeconds: [number, number];
  energyRange: [number, number];
  anchorSlots: RecipeAnchorSlot[];
  parameterSchema: "built-in-zod-schema-id";
  defaultParameters: Parameters;
  phases: PhaseTemplate;
  fallbackRecipeId: ShotRecipeId | "cut";
  usageLimits: UsageLimits;
  qualityRules: RecipeQualityRule[];
  fixtureId: string;
  qaFrameRatios: [number, number];
  attribution: AttributionReference;
}
```

全局规则：

- Beat 配方时长为 4–8 秒，转场为 0–1 秒。
- `energy` 为 0–1；首版研究视频建议 0.25–0.8。
- 四阶段比例总和必须为 1：anticipation 5%–15%、action 35%–55%、settle 15%–30%、hold 10%–30%。
- `staggerSeconds` 只能为 0.06–0.22 秒；镜头缩放、平移和旋转服从渲染契约全局边界。
- 每个配方默认一条视频最多使用三次；相邻 Beat 不能使用同一配方族。
- QA 帧默认取 action 稳定后的 55% 和 resolve 后的 88%，配方卡可在此范围内给出固定值。
- fallback 只在技术兼容性成立时使用，不能用回退掩盖内容或 anchor 缺失。

## 2. Editorial 配方

### 2.1 `statement-spotlight`

- 目的：把单一结论从上下文中收束为视觉焦点。
- Scene：`hook`、`statement`、`conclusion`。
- 语义：`claim`、`thesis`、`resolution`。
- Anchor：`title`、`message`、`primary-value`。
- 参数：`entryDirection: up|left|right`（默认 `up`）；`focusScale: 1.03–1.10`（默认 1.06）；`spotlightOpacity: 0.08–0.22`（默认 0.14）。
- 阶段：背景结构预示；主结论入场；聚光与轻推近；结论稳定。
- fallback：`split-text-stagger`。
- 限制：同一章节最多两次；不能用于三个以上并列事实。
- QA：0.52、0.88；必须看到焦点层级变化，最终文本保持完整可读。

### 2.2 `split-text-stagger`

- 目的：把问题、前提或结论拆成两组互补文字依次建立。
- Scene：`hook`、`statement`、`comparison`、`conclusion`。
- 语义：`contrast`、`premise-result`、`question-answer`。
- Anchor：`title`、`left|message`、`right|primary-value`。
- 参数：`splitAxis: horizontal|vertical`（默认 `horizontal`）；`staggerSeconds: 0.08–0.20`（默认 0.12）；`emphasisSide: left|right|balanced`（默认 `right`）。
- 阶段：分隔线/留白预示；两侧错峰进入；重点一侧增强；双侧稳定。
- fallback：`statement-spotlight`。
- 限制：两侧必须是同一比较维度；不得把长段落拆成逐字动画。
- QA：0.56、0.9；两侧信息均不得被裁切。

## 3. Modular 配方

### 3.1 `fragmented-grid-build`

- 目的：先呈现割裂模块，再通过对齐或聚合建立系统关系。
- Scene：`cards`、`network`、`process`。
- 语义：`fragmentation`、`alignment`、`consolidation`。
- Anchor：`title`、至少三个 `card-*|node-*|step-*`、`primary-value`。
- 参数：`columns: 2–4`（默认 3）；`scatterRatio: 0.05–0.22`（默认 0.12）；`resolveMode: align|converge|connect`（默认 `connect`）。
- 阶段：碎片分散；模块依次落位；网格/连线建立；整体结论高亮。
- fallback：`card-deal-accumulate`。
- 限制：至少三个信息单元；文字卡片不得旋转。
- QA：0.5、0.9；最终结构必须比初始状态更有序。

### 3.2 `card-deal-accumulate`

- 目的：用发牌式入场逐项累积并列事实或阶段。
- Scene：`cards`、`roadmap`。
- 语义：`enumeration`、`accumulation`、`portfolio`。
- Anchor：`title`、2–6 个 `card-*|milestone-*`。
- 参数：`dealDirection: left|right|bottom`（默认 `bottom`）；`staggerSeconds: 0.08–0.18`（默认 0.11）；`finalLayout: row|grid|stack`（默认 `grid`）。
- 阶段：落点预示；卡片逐张进入；卡组重新排布；关键卡/整体结果稳定。
- fallback：`list-stack-press`。
- 限制：最多六张卡；同屏堆叠时必须露出全部标题。
- QA：0.58、0.9；最终布局无卡片遮挡。

### 3.3 `list-stack-press`

- 目的：把一组列表压缩为有优先级的结论栈。
- Scene：`cards`、`process`、`roadmap`。
- 语义：`prioritization`、`checklist`、`compression`。
- Anchor：`title`、2–6 个 `card-*|step-*|milestone-*`、`primary-value`。
- 参数：`itemStaggerSeconds: 0.06–0.16`（默认 0.1）；`compressionRatio: 0.05–0.20`（默认 0.1）；`activeMode: sequential|narration`（默认 `narration`）。
- 阶段：栈位出现；条目向下推进；列表压紧并标出优先项；结果稳定。
- fallback：`row-embed`。
- 限制：条目必须是同一粒度；不得用压缩隐藏正文。
- QA：0.54、0.9；当前条目与最终优先项清晰。

### 3.4 `row-embed`

- 目的：让一个关键行进入已有结构，展示嵌入、归位或能力加入。
- Scene：`cards`、`process`、`layers`。
- 语义：`insertion`、`integration`、`capability-addition`。
- Anchor：`title`、`container`（映射到列表/层级父 anchor）、`active-row`、`primary-value`。
- 参数：`entryDirection: left|right`（默认 `right`）；`embedDepthRatio: 0.02–0.10`（默认 0.05）；`focusPulse: 0–2`（默认 1）。
- 阶段：结构留出槽位；关键行滑入；邻近行回弹归位；嵌入结果高亮。
- fallback：`list-stack-press`。
- 限制：必须能映射唯一容器和目标行。
- QA：0.52、0.88；目标行最终不得漂浮于容器之外。

## 4. Flow 配方

### 4.1 `compile-pipeline`

- 目的：把输入经过多个阶段转换为可运行结果。
- Scene：`process`、`layers`、`calculation`。
- 语义：`input-transform-output`、`compilation`、`pipeline`。
- Anchor：`title`、2–5 个 `step-*|layer-*`、`result|primary-value`。
- 参数：`flowDirection: left-to-right|top-to-bottom`（默认 `left-to-right`）；`pulseCount: 1–3`（默认 2）；`resultScale: 1.03–1.10`（默认 1.06）。
- 阶段：输入进入；处理节点按旁白依次激活；信号到达结果；输出稳定。
- fallback：`diagram-cascade`。
- 限制：过程必须有真实顺序，不能把并列项伪装为流水线。
- QA：0.6、0.9；信号方向和处理顺序明确。

### 4.2 `diagram-cascade`

- 目的：按层级或依赖顺序展开流程、网络或架构。
- Scene：`process`、`network`、`layers`。
- 语义：`dependency`、`hierarchy`、`propagation`。
- Anchor：`title`、至少三个语义节点、可选 `primary-value`。
- 参数：`cascadeDirection: down|right|radial`（默认 `down`）；`levelStaggerSeconds: 0.10–0.22`（默认 0.14）；`branchMode: breadth-first|depth-first`（默认 `breadth-first`）。
- 阶段：根节点预示；节点级联出现；连接关系完成；核心路径稳定。
- fallback：`compile-pipeline`。
- 限制：依赖图必须无循环或明确标记反馈环。
- QA：0.58、0.9；连接线不得穿过主要文字。

### 4.3 `draw-path-trace`

- 目的：沿路径解释关系、旅程、反馈或因果传播。
- Scene：`network`、`process`、`roadmap`。
- 语义：`trace`、`journey`、`causality`、`feedback`。
- Anchor：`title`、`path`、2–8 个节点、`primary-value`。
- 参数：`traceDirection: forward|reverse`（默认 `forward`）；`lineWidth: 2–8`（默认 4，1080p 像素）；`nodePulse: 0–2`（默认 1）。
- 阶段：路径端点预示；线段绘制；节点按到达顺序激活；终点结论稳定。
- fallback：`diagram-cascade`。
- 限制：路径必须由语义数据生成，不能用装饰曲线暗示不存在的关系。
- QA：0.62、0.9；路径与节点顺序可复述。

### 4.4 `integration-hub-map`

- 目的：展示中心能力与多个角色、系统或输入的连接。
- Scene：`network`。
- 语义：`hub-spoke`、`integration`、`ecosystem`。
- Anchor：`title`、`hub`、2–7 个 `node-*`、对应边。
- 参数：`orbitRadiusRatio: 0.20–0.38`（默认 0.29）；`connectionStaggerSeconds: 0.08–0.18`（默认 0.12）；`hubPulse: 0–2`（默认 1）。
- 阶段：中心节点出现；周边节点展开；连接依次建立；中心与整体网络稳定。
- fallback：`diagram-cascade`。
- 限制：只能有一个主中心；超过七个周边节点必须先聚类。
- QA：0.58、0.9；边和节点标签不重叠。

## 5. Quantitative 配方

### 5.1 `axis-rescale`

- 目的：通过坐标尺度或观察范围变化强调趋势、差距或结构变化。
- Scene：`chart`、`calculation`。
- 语义：`trend`、`range-change`、`scale`。
- Anchor：`title`、`axis`、至少一个 `series-*`、`primary-value|result`。
- 参数：`axisMode: x|y|both`（默认 `y`）；`rescaleFactor: 0.6–1.8`（默认 1.2）；`highlightSeries: 1–3`（默认 1）。
- 阶段：初始坐标建立；数据绘制；坐标平滑重标；关键趋势稳定。
- fallback：`metric-roll-resolve`。
- 限制：重标不得改变数据含义或隐藏零基线风险；必须引用 number Claim。
- QA：0.6、0.9；轴标签和单位始终可读。

### 5.2 `dot-swarm-regroup`

- 目的：将样本、角色或单位从散点聚合成有意义的分组。
- Scene：`chart`、`cards`、`network`。
- 语义：`distribution`、`segmentation`、`aggregation`。
- Anchor：`title`、`swarm`、2–5 个分组 anchor、`primary-value`。
- 参数：`dotCount: 12–48`（默认 24）；`clusterCount: 2–5`（默认 3）；`regroupPattern: cluster|lanes|rank`（默认 `cluster`）。
- 阶段：样本散布；运动趋势形成；样本归组；分组结论稳定。
- fallback：`axis-rescale`。
- 限制：点数是视觉编码，不得伪装为原文没有的精确样本量。
- QA：0.55、0.9；颜色/位置含义必须有图例或标签。

### 5.3 `comparison-scrub`

- 目的：用可控分隔线对比同一对象的两种状态或方案。
- Scene：`comparison`、`chart`。
- 语义：`before-after`、`option-comparison`、`state-change`。
- Anchor：`title`、`left`、`right`、`divider`、`primary-value`。
- 参数：`scrubAxis: horizontal|vertical`（默认 `horizontal`）；`dividerStart: 0.25–0.45`（默认 0.35）；`dividerEnd: 0.55–0.75`（默认 0.65）；`resolveSide: left|right|balanced`（默认 `right`）。
- 阶段：双侧预示；分隔线扫过；差异点依次高亮；结论侧稳定。
- fallback：`split-text-stagger`。
- 限制：两侧必须使用相同尺度和维度。
- QA：0.55、0.9；扫动前后均能读出比较标签。

### 5.4 `metric-roll-resolve`

- 目的：把一个有来源的指标或计算结果作为收束结论。
- Scene：`calculation`、`chart`、`statement`。
- 语义：`metric`、`result`、`quantified-conclusion`。
- Anchor：`title`、`inputs|series-*`、`result|primary-value`。
- 参数：`rollRatio: 0.25–0.55`（默认 0.4）；`decimalPlaces: 0–2`（默认取 Claim 精度）；`resolveScale: 1.02–1.10`（默认 1.06）。
- 阶段：输入/上下文出现；数字滚动；单位与比较基准锁定；结果稳定。
- fallback：`statement-spotlight`。
- 限制：必须引用 number Claim；滚动中间值不能被解读为真实数据点。
- QA：0.62、0.9；最终数值、单位、期间和口径完整。

## 6. Spatial 配方

### 6.1 `layered-runtime-dolly`

- 目的：通过受限景深和推镜展示系统层级与运行关系。
- Scene：`layers`、`process`。
- 语义：`architecture`、`runtime`、`stack`。
- Anchor：`title`、2–5 个 `layer-*`、`primary-value`。
- 参数：`depthScale: 0.94–1.10`（默认 1.06）；`layerGapRatio: 0.03–0.10`（默认 0.06）；`focusLayer: 1–5`（默认最后一层）。
- 阶段：层级轮廓预示；各层分离；镜头推向焦点层；全栈与焦点共同稳定。
- fallback：`compile-pipeline`。
- 限制：不使用透视变形影响文字；层级顺序必须来自视觉数据。
- QA：0.58、0.88；非焦点层仍可辨识。

### 6.2 `timeline-travel`

- 目的：沿路线推进里程碑、关卡或阶段性决策。
- Scene：`roadmap`、`process`。
- 语义：`progression`、`milestones`、`journey`。
- Anchor：`title`、2–5 个 `milestone-*|step-*`、`path`、`primary-value`。
- 参数：`travelDirection: right|down`（默认 `right`）；`milestoneStaggerSeconds: 0.10–0.22`（默认 0.15）；`cameraFollow: none|soft`（默认 `soft`）。
- 阶段：路线与起点预示；镜头/指示器推进；里程碑逐项确认；终点稳定。
- fallback：`draw-path-trace`。
- 限制：只用于有序阶段；镜头跟随不得使已讲内容完全离屏。
- QA：0.6、0.9；起点、当前位置和终点关系清楚。

## 7. Transition 配方

### 7.1 `line-carry`

- 目的：把上一 Beat 的线、路径或边延续为下一 Beat 的结构起点。
- 兼容：相邻 Beat 均能提供 `carry-line` 或可映射路径 anchor。
- 参数：`direction: left|right|up|down`（默认由空间关系决定）；`durationSeconds: 0.25–0.80`（默认 0.45）；`lineWidth: 2–8`（默认继承上个 Beat）。
- 阶段：旧线脱离；跨帧移动；接入新 anchor；新结构接管。
- fallback：`cut`。
- 限制：不得跨越字幕安全区；没有真实语义接力时不得使用。
- QA：转场前 0.2 秒与后 0.2 秒；线条身份和方向连续。

### 7.2 `shared-element-match`

- 目的：让同一语义元素在相邻 Beat 中通过位置、尺度和形态匹配完成接力。
- 兼容：相邻 Beat 必须声明同一 `semanticElement` 且两端 anchor 均存在。
- 参数：`matchMode: position|position-scale|position-scale-shape`（默认 `position-scale`）；`durationSeconds: 0.30–1.00`（默认 0.55）；`crossfadeRatio: 0.15–0.45`（默认 0.3）。
- 阶段：旧元素脱离布局；位置/尺度匹配；新元素接管；新 Beat 稳定。
- fallback：存在路径时 `line-carry`，否则 `cut`。
- 限制：文字变化时只能匹配容器，不得把不同文本伪装为同一事实。
- QA：转场中点与完成点；不能出现重复元素、闪烁或跳位。

## 8. Fixture 与归属

每个配方必须有一个本地、无网络、无外部媒体依赖的 fixture，使用虚构中性数据和 Noto Sans SC。Fixture 不得包含客户信息、Shotcraft Demo 截图或第三方品牌资产。

配方命名和语法受 Shotcraft 镜头卡方法启发，具体来源映射见[Shotcraft 归属说明](shotcraft-attribution.md)。当前目录是重新设计的研究视频 DSL，不表示已复制 Shotcraft 代码。

