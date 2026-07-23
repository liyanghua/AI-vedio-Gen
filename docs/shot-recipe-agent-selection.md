# Shot Recipe Agent 选择契约

状态：规范性文档  
版本：1.0  
更新时间：2026-07-21

## 1. 目标

Agent 为每个 VisualBeat 推荐三个可渲染、可解释、不同配方族的候选，并选出默认方案。Agent 负责语义判断，注册表和服务端负责结构约束；模型输出不能直接成为动画代码。

## 2. 输入

推荐器只接收经过裁剪的结构化上下文：

- Beat：purpose、message、visualStrategy、visualData、planned/measured duration。
- Narration Cue：ID、spokenText、captionText 和实测时间。
- Claims：ID、类型和 statement；不向选择器复制不需要的完整原文。
- Scene 提供的语义 anchor 清单。
- 上一/当前/下一 Beat 的 message、配方族和 transition 需求。
- ArtDirection、当前章节 pacing 和全片配方使用计数。
- 注册表公开元数据，不向模型暴露编译器代码。

## 3. 硬过滤

候选必须同时满足：

1. `kind` 为 `beat`，版本在当前注册表存在。
2. 当前 `visualData.kind` 位于 `compatibleSceneKinds`。
3. Beat 时长位于配方时长范围。
4. 必需 anchor slot 均存在唯一合法映射。
5. 配方所需语义能由 purpose、message 和 visualData 支持。
6. 数值配方只能用于具备 number Claim 的 chart/calculation 或合法的 statement 数值结果。
7. 配方不会违反单视频使用上限。
8. 与前一 Beat 不属于同一配方族。

硬过滤失败的配方不能因模型偏好或人工评分被重新加入。

## 4. 排名算法

每个通过过滤的候选按 100 分计算：

| 维度 | 分值 | 判断 |
| --- | ---: | --- |
| 语义匹配 | 35 | 配方是否直接表达 Beat 的信息关系 |
| 叙事目的 | 20 | 是否支持提出问题、解释机制、比较或收束 |
| 能量匹配 | 15 | 是否符合章节 pacing 和相邻节奏 |
| 上下衔接 | 15 | 是否能接收 continuityIn 并提供 continuityOut |
| 多样性 | 10 | 是否减少全片配方和构图重复 |
| 历史人工反馈 | 5 | 同类 Beat 的已批准评分；无数据时取中性 2.5 |

规则：

- 评分必须由确定性本地基础分和模型语义建议共同生成；模型不能修改权重。
- 三个候选必须来自不同配方族；不足三个时按注册表 fallback 链补齐。
- fallback 仍必须通过全部硬过滤。
- 最高分低于 65 时标记 `LOW_RECIPE_CONFIDENCE`，采用最高分合法候选但要求人工检查。
- 相同分数按 `semantic fit -> continuity -> registry order` 稳定排序。
- 推荐器不因“追求多样”选择与语义不匹配的配方。

## 5. 输出与解释

```ts
interface RecipeRecommendation {
  beatId: string;
  recipeId: ShotRecipeId;
  score: number;
  reasons: string[];
  warnings: string[];
  proposedBinding: RecipeBinding;
}
```

每个候选必须解释：

- 它表达的核心语义，而非只说“更有动感”。
- 必需 anchor 如何映射到当前 Scene。
- 四阶段分别响应哪一个 narration cue 或结构时刻。
- 与上一、下一 Beat 如何接力。
- 任何时长、可读性、数据含义或重复风险。

解释中不得包含系统提示、密钥、完整模型响应或任意代码片段。

## 6. 默认参数生成

- 首选配方使用目录默认值，再根据 Beat 时长和章节 energy 在合法范围内线性调整。
- 文字密集 Beat 将 stagger、camera 和 scatter 参数向保守端收缩。
- narration cue 少于两个时，不得制造与内容无关的五次以上微动作。
- narration cue 多于三个时，优先把 action 阶段内部状态绑定到 cue，不延长 Beat。
- Anchor 绑定优先选择 Claim 主体和 `primary-value`，不能优先选择纯装饰元素。
- 所有参数在服务端再次经过配方 Zod Schema；模型提供的未知字段删除后仍视为验证失败，不能静默接受。

## 7. Pi Agent 工具

Agent 的导演能力限定为：

```text
list_shot_recipes
recommend_shot_recipes
generate_director_spec
validate_director_spec
save_director_spec
propose_review_changes
```

- `list_shot_recipes`：只读返回筛选后的注册表摘要。
- `recommend_shot_recipes`：返回三个候选和可审计评分。
- `generate_director_spec`：为全部 Beat 生成 V2 草案，不批准项目。
- `validate_director_spec`：运行结构、兼容、质量和 Hash 检查。
- `save_director_spec`：仅保存通过验证且绑定当前 planningHash 的方案。
- `propose_review_changes`：写入 review draft，不直接改项目当前版本。

Agent 不能调用 Shell、读取任意路径、创建 React 文件、批准预览、生成付费资产或正式渲染。

## 8. 用户替换

- 审片台向用户展示当前选择和三个候选；用户可从整个兼容目录搜索替换。
- 用户替换仍必须通过硬过滤、参数 Schema 和 transition 校验。
- 替换理由和操作者写入运行事件；原候选和推荐分不删除。
- 用户明确选择优先于 Agent 排名，但不能绕过硬 Gate。
- 替换只写 review draft；应用后由服务端创建新修订并计算失效范围。

## 9. 失败与恢复

| 情况 | 行为 |
| --- | --- |
| 模型不可用 | 使用本地规则评分和固定 fallback，标记 `MODEL_RECOMMENDATION_UNAVAILABLE` |
| 合法候选为 0 | 阻断并指出缺少的 Scene/anchor/时长条件 |
| 合法候选为 1–2 | 展示现有候选并要求人工处理，不复制候选凑足三个 |
| 上游网关暂时失败 | 复用现有指数退避重试；相同输入 Hash 可恢复 |
| 响应包含未知配方 | 丢弃响应并重新使用本地候选，不保存未知 ID |
| planningHash 改变 | 推荐与 DirectorSpec 标记 stale，重新生成 |

## 10. 验收

- Fixture 覆盖 11 种 Scene kind、短/长 Beat、缺 anchor、无数字和数字 Claim。
- 对同一输入重复推荐，硬过滤结果和稳定排序一致。
- 每个正常 Beat 有三个不同族候选，低置信度和不足候选被准确说明。
- 相邻 Beat 不出现相同配方族；单个配方默认不超过三次。
- 推荐和日志不包含 `.env`、Authorization、URL 参数或完整上游响应。
- 用户替换后旧预览批准失效，但未变 TTS 和图片可按服务端 Hash 复用。

