# Shot Recipe Director 设计规范

状态：已批准，待实施  
规范版本：1.0  
更新时间：2026-07-21  
适用系统：MotionKit `ResearchVideo`

## 1. 目的

本文是镜头配方与导演语法升级的架构事实源。它定义 PlanningBundle V2 之后的导演层、配方注册表、确定性运动程序、审片交互和质量 Gate。具体配方参数以[镜头配方目录](../../shot-recipe-catalog.md)为准，渲染行为以[渲染契约](../../shot-recipe-renderer-contract.md)为准。

本次升级解决当前 DirectorSpec V1 的结构性问题：不同 Beat 虽然拥有多个 Motion Cue，但多数仍采用相近的 `reveal -> focus -> resolve` 节奏，缺少内容语义驱动的镜头编排、视觉状态变化和相邻片段接力。

系统升级后的主链路为：

```text
PlanningBundle V2
  -> DirectorSpec V2
  -> ShotRecipeRegistry
  -> recipe-recommendations.json
  -> MotionProgram V2
  -> Directed ResearchVideo
  -> 技术质量 Gate
  -> 审片台人工调整与批准
```

## 2. 目标与非目标

### 2.1 目标

- 把研究文档的内容语义映射为可复用、可审计、可替换的镜头配方。
- 让每个 Beat 至少有四个清晰视觉状态，并由旁白 Cue、Claim 和语义 anchor 驱动。
- 让 Agent 提供三个有解释的候选，而不是生成任意动画代码。
- 让用户在审片台调整配方与有界参数，并准确预知失效范围。
- 保持渲染确定性、资源包可复现性和现有审批 Gate。
- 形成自己的企业信息图视觉语言，不复制 Shotcraft 或其参考品牌的视觉身份。

### 2.2 非目标

- 不把 Shotcraft 的 106 张配方、TSX Demo 或完整模板直接移植到本项目。
- 不在首版支持网页录制、产品 UI 捕获、2.5D 页面摄影或宣传片模板。
- 不允许任意 CSS、JS、JSX、组件路径、表达式或 URL 进入项目数据。
- 不在首版按音乐 BPM 驱动剪辑；旁白实测时间仍是主时钟。
- 不自动批准预览，不绕过 Claims、TTS、资产 Hash、QC 或人工 Gate。

## 3. 规范优先级

发生冲突时按以下顺序解释：

1. 本文的架构、安全、兼容与数据所有权规则。
2. 配方目录中的配方级参数和兼容规则。
3. 渲染、Agent、质量和审片台专项契约。
4. `docs/research-video-quality-optimization.md` 中的一般质量建议。

运行时 Schema 在实现后必须与本规范一致。实现差异必须先修改规范并重新评审，不能只修改代码。

## 4. 模块边界

| 模块 | 职责 | 禁止承担 |
| --- | --- | --- |
| PlanningBundle V2 | 保存事实、Claims、章节、Beat、旁白和视觉数据 | 保存动画代码或镜头轨道 |
| DirectorSpec V2 | 保存选定配方、anchor 绑定、转场和声音意图 | 保存编译后的逐帧值 |
| ShotRecipeRegistry | 提供配方元数据、Zod 参数约束、默认值和编译器 | 读取项目文件或调用网络 |
| Recipe Selector | 过滤、评分并生成三个候选 | 绕过兼容性过滤或用户批准 |
| Motion Compiler | 把规划、导演、实测时间编译为帧级轨道 | 修改上游 PlanningBundle |
| Directed Renderer | 按 MotionProgram 渲染语义 anchor | 推断缺失配方或静默修复非法参数 |
| Review Desk | 预览、编辑草稿、展示 Diff 和人工评分 | 直接写项目根文件或声明资产可复用 |
| Quality Gates | 检查结构、运动、可读性、技术媒体和人工状态 | 用平均分抵消硬错误 |

## 5. 公共数据契约

### 5.1 DirectorSpec V2

```ts
interface DirectorSpecV2 {
  schemaVersion: 2;
  projectId: string;
  planningHash: Sha256;
  registryVersion: string;
  styleProfile: ArtDirection;
  chapters: ChapterDirection[];
  beats: BeatDirectionV2[];
}

interface BeatDirectionV2 {
  beatId: BeatId;
  recipe: RecipeBinding;
  continuityIn: TransitionRecipeBinding;
  continuityOut: TransitionRecipeBinding;
  soundPattern: SoundPattern;
  intentionalHolds: TimeRange[];
}

interface RecipeBinding {
  recipeId: ShotRecipeId;
  recipeVersion: number;
  anchorBindings: Record<RecipeAnchorSlot, SemanticAnchorId>;
  parameters: BoundedRecipeParameters;
  phaseOverrides?: Partial<Record<MotionPhase, TimeRange>>;
}
```

约束：

- `planningHash` 必须等于当前 PlanningBundle 的规范化 SHA-256。
- `registryVersion` 必须解析到本地内置的不可变注册表版本。
- 每个 Planning Beat 恰好对应一个 `BeatDirectionV2`，顺序必须一致。
- `recipeId` 和 `recipeVersion` 必须在注册表中存在。
- `anchorBindings` 的键必须来自配方定义，值必须来自该 Beat 的语义 anchor 清单。
- `parameters` 必须通过对应配方的 discriminated Zod Schema；未知字段拒绝。
- `phaseOverrides` 只能调整已有四阶段边界，不能添加脚本或第五种任意阶段。

### 5.2 推荐与派生产物

`recipe-recommendations.json` 是可重建审计产物，不是 DirectorSpec 的一部分：

```ts
interface RecipeRecommendationsArtifact {
  schemaVersion: 1;
  projectId: string;
  planningHash: Sha256;
  registryVersion: string;
  generatedAt: IsoDateTime;
  model?: string;
  beats: Array<{
    beatId: BeatId;
    selectedRecipeId: ShotRecipeId;
    candidates: [RecipeRecommendation, RecipeRecommendation, RecipeRecommendation];
  }>;
}

interface RecipeRecommendation {
  beatId: BeatId;
  recipeId: ShotRecipeId;
  score: number;
  reasons: string[];
  warnings: string[];
  proposedBinding: RecipeBinding;
}
```

`motion-program.json` 是 DirectorSpec、PlanningBundle、实测旁白时间和注册表共同编译出的只读产物。其 Hash 必须记录全部输入 Hash；任何输入变化都使其失效。

### 5.3 项目文件

DirectorSpec V2 项目新增：

```text
video-projects/<project-id>/
  director.json
  recipe-recommendations.json
  motion-program.json
  review-draft.json
  quality-report.json
```

这些文件继续使用临时文件和原子替换。`director.json` 是导演事实源；推荐和运动程序是可重建派生物；`review-draft.json` 是未应用草稿，不参与正式渲染。

## 6. 数据流与失效

```text
PlanningBundle 或实测 Cue 时间变化
  -> DirectorSpec planningHash 失效
  -> 推荐、MotionProgram、预览、QC、联系表、预览批准失效

仅配方、参数、anchor、转场或声音变化
  -> PlanningBundle、TTS、字幕、图片保持有效
  -> MotionProgram、预览、QC、联系表、预览批准失效

仅人工评分变化
  -> 不重建媒体
  -> 更新预览审核状态和审计记录
```

浏览器不能声明 TTS、图片或其他资产是否可复用。服务端按内容 Hash、资产 Hash、FFprobe 结果和变更矩阵计算。

## 7. 兼容策略

- PlanningBundle V1/V2 继续可读，现有转换行为不变。
- DirectorSpec V1 不静默升级，仍走现有 `DirectedResearchVideo` V1 路径。
- 没有 DirectorSpec 的历史项目继续走原有 Scene 渲染路径。
- 新项目和用户主动重新生成导演方案的新修订写 DirectorSpec V2。
- V1 项目在审片台显示“旧版导演方案”，只能查看；选择升级时创建新修订。
- `render-props.json`、`video:*`、`brand:*`、Composition ID 和审批令牌语义保持兼容。
- `agent-report-01-r8` 保持不可变；后续由它创建 `agent-report-01-r9`，只继承有效策划、TTS、字幕、图片、字体和必要台账。

## 8. 安全与确定性

- 项目 Schema 只允许注册表 ID、枚举、有限数字、短文本和相对资源标识。
- 禁止任意对象路径、文件系统绝对路径、目录穿越、URL、CSS、HTML、JSX、代码表达式和函数名。
- 编译器按 `planningHash + directorHash + measuredTimelineHash + registryVersion` 产生确定性输出。
- 配方实现不得调用网络、读取环境变量、使用 `Math.random()` 或依赖壁钟时间。
- 如确需伪随机布局，使用 `projectId + beatId + recipeId` 的固定种子和内置确定性算法。
- 日志、事件、推荐解释和运行快照不得包含密钥、Authorization 或完整上游响应。
- Shotcraft 媒体、音效和图片不进入本项目；所有第三方资产必须单独登记许可证和 Hash。

## 9. 错误处理

| 错误 | 行为 |
| --- | --- |
| 未知配方或版本 | `UNKNOWN_RECIPE`，阻断编译 |
| Scene kind 不兼容 | `RECIPE_INCOMPATIBLE`，阻断保存 |
| anchor 缺失 | `ANCHOR_BINDING_INVALID`，阻断保存 |
| 参数越界或未知字段 | `RECIPE_PARAMETERS_INVALID`，阻断保存 |
| 阶段越界或重叠 | `RECIPE_PHASE_INVALID`，阻断预览 |
| 注册表版本不存在 | `REGISTRY_VERSION_UNAVAILABLE`，阻断渲染并保留历史文件 |
| 推荐不足三个 | 使用不同族的确定性回退；仍不足则要求人工选择 |
| 运动程序与输入 Hash 不一致 | 删除派生程序并重编译，不修改上游内容 |
| 运行时 anchor 未注册 | 渲染失败，不静默退回无动画画面 |

## 10. 首次验收项目

`agent-report-01-r9` 必须满足：

- 从 `r8` 创建新修订，不覆盖 `r8` 的预览、QC 或审批记录。
- 保持约 14 个 Beat 和现有内容时长，不重新调用 TTS 或图片服务。
- 至少使用 8 个不同 Beat 配方，相邻 Beat 的配方族不同。
- 每个 Beat 具备 anticipation、action、settle、hold 四个可辨识阶段。
- 未声明 intentional hold 时不存在超过 1.5 秒的静止区间。
- 在工作台与 `r8` 并排播放，使用同一人工评分表。
- 内容准确、图文互补、视觉独特性、节奏、衔接、字幕、声音和整体完成度平均分不低于 4/5，任何维度不低于 3/5。
- 预览完成后停在 `awaiting_preview_approval`，不自动批准或生成正式 MP4。

## 11. 关联规范

- [镜头配方目录](../../shot-recipe-catalog.md)
- [渲染契约](../../shot-recipe-renderer-contract.md)
- [Agent 选择契约](../../shot-recipe-agent-selection.md)
- [质量 Gate](../../shot-recipe-quality-gates.md)
- [审片台规范](../../shot-recipe-review-workspace.md)
- [Shotcraft 归属说明](../../shotcraft-attribution.md)

