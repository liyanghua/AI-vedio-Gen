# Shot Recipe 质量 Gate

状态：规范性文档  
版本：1.0  
更新时间：2026-07-21

## 1. 目的

本文定义 DirectorSpec V2 从保存、编译、预览到人工批准的质量 Gate。硬 Gate 证明结构和媒体满足最低要求；自动警告提示风险；人工评分判断内容、画面和节奏是否真的有效。三者不能互相替代。

## 2. 质量层级

| 层级 | 主要问题 | 结论类型 |
| --- | --- | --- |
| 内容与证据 | 画面和旁白是否由 Claims 支持 | 硬 Gate + 人工 |
| 配方兼容 | Scene、语义、anchor、时长和参数是否可执行 | 硬 Gate |
| 导演节奏 | 是否有状态变化、停顿、衔接和重点 | 硬 Gate + 警告 + 人工 |
| 视觉可读性 | 文字、字幕、图表和构图是否可读 | 硬 Gate + 人工 |
| 声音 | cue 是否同步，是否掩盖旁白 | 硬 Gate + 人工 |
| 技术媒体 | 编码、帧、音轨、Hash 和文件是否完整 | 硬 Gate |
| 整体观感 | 是否形成统一、独特、专业的成片 | 人工 |

任一硬 Gate 失败即阻断预览或正式渲染，不能用平均分抵消。

## 3. DirectorSpec 保存 Gate

保存 `director.json` 前必须全部通过：

- `planningHash` 等于当前 PlanningBundle Hash。
- `registryVersion` 在本地可用，配方 ID 和版本唯一存在。
- 每个 Planning Beat 恰好有一个 BeatDirection，顺序一致。
- 配方与 `visualData.kind`、语义标签和 Beat 时长兼容。
- 必需 anchor slot 映射率 100%，且没有额外 slot。
- 参数通过配方严格 Schema；未知字段、NaN、Infinity 和越界值阻断。
- phase override 覆盖完整 Beat，按 anticipation、action、settle、hold 排列，无重叠和空隙。
- 相邻 Beat 的 continuityIn/Out 对称并引用正确 Beat。
- 相邻 Beat 不使用同一配方族；单个配方默认不超过三次。
- soundPattern 只引用内置声音 ID，并绑定合法阶段或 motion event。

## 4. MotionProgram 编译 Gate

- narration cue、subtitle cue、recipe phase 和 sound cue 的绑定完整率 100%。
- 每个事实 Beat 的 Claim 覆盖率 100%；数值配方必须引用 number Claim。
- MotionProgram 输入 Hash 与当前 planning、director、measured timeline 和 registry 完全一致。
- 所有轨道帧位于 Beat 内；transition 位于相邻边界允许的重叠窗口。
- 相机 scale 为 `0.94–1.12`，平移不超过画面 8%，rotation 为 `-3..3` 度。
- settle 至少 0.4 秒；intentional hold 有理由且不超过 2 秒。
- 除已声明 hold 外，结构状态不变区间不超过 1.5 秒。
- 每个 Beat 至少有四个可辨识状态，分别覆盖四个阶段。
- 字幕和文字 anchor 在全部检查帧中位于安全区，字号和对比度不低于既有 ResearchVideo 标准。
- 转场语义 anchor 必须存在；回退为 `cut` 时必须记录原因。

## 5. 状态变化与静止检测

一个“可辨识状态”至少满足以下一项：

- 主语义 anchor 出现、消失或完成位置变化。
- 两个语义 anchor 的关系从未连接变为连接，或从并列变为聚合。
- 相机焦点切换到不同语义 anchor，同时仍保持文字可读。
- 图表、路径、流程或数值完成一段具有意义的变化。
- 比较分隔、层级或排序发生可解释改变。

以下不单独计为状态：背景纹理漂移、装饰线透明度微变、阴影变化、无意义缩放、声音事件或字幕换行。

静止区间由 MotionProgram 的结构轨道边界计算，并用 QA 帧像素检查复核。只要主语义状态未变化，即使背景持续轻微运动，仍按静止计算。

## 6. QA 帧与像素检查

每个 Beat 至少保留两个 QA 帧：

1. action 完成后的主信息帧。
2. resolve/hold 内的最终强调帧。

自动检查：

- QA 帧必须位于对应 Beat 内，不能落在纯转场遮罩中。
- 两帧的运动 ROI 变化像素比例至少 1%；低于阈值标记 `INSUFFICIENT_VISUAL_CHANGE`。
- 非转场情况下，全屏变化比例超过 70% 且不能由配方主动作解释时，标记 `EXCESSIVE_GLOBAL_MOTION`。
- 检测阈值只用于发现风险，不能证明视觉变化有意义；状态数量仍以 MotionProgram 语义轨道为主。
- 像素检查忽略字幕区域和受允许的细微抗锯齿差异。
- 任何全黑、近空白、未加载字体、缺失图片或异常透明帧继续由现有技术 QC 阻断。

## 7. 文本与字幕 Gate

- 标题、数字、标签和 Claim 说明始终由 Remotion 绘制，不写进生成图片。
- 文字 anchor 在 camera track 全程不得离开 5% 画面安全边界。
- 字幕使用上下文感知双行区域，不能遮挡当前 `primary-value`、图表关键点或比较分隔线。
- 字幕 Cue 与对应音频误差不超过 200ms。
- 字幕阅读时间、行数、单行长度和 cue 边界继续服从 ResearchVideo 现有规则。
- 镜头倾斜、透视或缩放不能降低正文到不可读；信息密集 Scene 默认正视。
- 视觉文本、字幕和旁白不得机械复读完全相同的长句；旁白解释因果，画面呈现结构，字幕提炼记忆点。

## 8. 连续性 Gate

- 相邻 Beat TransitionContract 覆盖率 100%，显式 hard cut 也必须说明原因。
- `shared-element-match` 两端必须引用相同语义元素；文本不同只能匹配容器。
- `line-carry` 两端必须存在可解释的线/路径接力，不得只为装饰连续。
- 上一 Beat 的 hold 与下一 Beat anticipation 不能同时争夺视觉焦点。
- 同一视觉隐喻或主动作在相邻 Beat 不重复；单章节重复使用需在导演说明中解释。
- 章节切换可以增强转场差异，但不能破坏共享排版、色板和字幕规则。

## 9. 声音 Gate

- 每个声音 cue 必须绑定 MotionProgram 中存在的 action/resolve/transition 事件。
- 内置声音的文件 Hash、许可和响度进入资产台账。
- 旁白期间自动 duck；声音峰值不得超过项目允许阈值，不能掩盖关键字。
- 多元素连续入场不能逐项叠加相同音效造成“机枪感”；应合并为一次 whoosh 或有限节拍。
- 无声音比错误声音更可接受；声音缺失作为警告，关键声音资产损坏作为阻断。
- 首版不检查 BPM 对齐；音乐节拍网格延后到后续阶段。

## 10. 自动警告

以下不会单独阻断，但必须显示在审片台：

- `LOW_RECIPE_CONFIDENCE`：最高推荐分低于 65。
- `RECIPE_NEAR_DURATION_LIMIT`：时长距配方边界少于 0.25 秒。
- `RECIPE_USAGE_CONCENTRATED`：同一配方达到三次使用上限。
- `HIGH_TEXT_DENSITY`：文字密度可能削弱运动可读性。
- `FALLBACK_TRANSITION_USED`：首选转场不兼容并已回退。
- `CAMERA_ON_TEXT_DENSE_SCENE`：信息密集画面使用了 camera track。
- `PIXEL_CHANGE_NEAR_THRESHOLD`：运动 ROI 变化率为 1%–2%。
- `MODEL_RECOMMENDATION_UNAVAILABLE`：使用了本地确定性推荐。

## 11. 人工评分

逐 Beat 和整片均使用 1–5 分：

| 维度 | 5 分定义 |
| --- | --- |
| 内容准确 | 画面与旁白准确表达来源，无过度推断 |
| 图文互补 | 画面展示机制，旁白解释原因，字幕提炼重点 |
| 视觉独特性 | 配方与内容贴合，不像统一模板换字 |
| 片段节奏 | 动作、停顿和阅读时间自然，无空转或赶场 |
| 上下衔接 | 能看懂上一段留下什么、当前接什么、下一段怎么进入 |
| 字幕 | 同步、简洁、位置合理且不遮挡 |
| 声音 | 声音支持动作并服从旁白，无廉价或突兀感 |
| 整体完成度 | 视觉语言统一、信息清楚、达到可发布标准 |

预览批准条件：

- 所有硬 Gate 通过。
- 所有 Beat 已人工标记 `passed`，阻断项为 0。
- 整片平均分至少 4/5，任何维度不低于 3/5。
- 用户通过受 Hash 约束的一次性 `approve-preview` 确认。

## 12. 失效矩阵

| 变化 | 保留 | 失效 | 目标状态 |
| --- | --- | --- | --- |
| 配方、参数、anchor、transition、sound | 策划、TTS、字幕、有效图片 | MotionProgram、预览、QC、联系表、人工预览批准 | `assets_ready` |
| 旁白、字幕、时长、message、visualData、Claim | 原文及按 Hash 可复用资产 | 策划批准、相关 TTS/图片、MotionProgram、全部预览产物 | `awaiting_approval` |
| 图片候选选择 | 未变 TTS 和策划 | MotionProgram 视觉输入 Hash、预览、QC、批准 | `assets_ready` |
| 仅人工评分 | 全部媒体 | 仅审核汇总 | 状态不变 |

## 13. `agent-report-01-r9` A/B 验收

- `r8` 是不可变基线；`r9` 必须能在审片台同位置播放。
- `r9` 至少使用 8 个不同 Beat 配方，相邻配方族不重复。
- 所有 14 个 Beat 满足四阶段、状态数量和静止区间 Gate。
- TTS 和图片 Hash 与 `r8` 可复用项一致，不产生新的付费资产请求。
- `r9` 在图文互补、片段节奏、上下衔接和整体完成度上明显高于 `r8`。
- 完成技术预览后停在 `awaiting_preview_approval`。

