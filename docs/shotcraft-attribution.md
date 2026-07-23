# Shotcraft 参考与归属说明

状态：第三方参考台账  
更新时间：2026-07-21

## 1. 固定来源

- 项目：[Vincentwei1021/video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft)
- 固定提交：[`09a832f33277c328d4079a2c3149f8922b1711e1`](https://github.com/Vincentwei1021/video-shotcraft/tree/09a832f33277c328d4079a2c3149f8922b1711e1)
- 提交时间：2026-07-21T04:41:41Z
- 检查日期：2026-07-21
- 许可证：[Apache License 2.0](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/LICENSE)
- 上游版权声明：Copyright 2026 Wei Yihao

本项目当前只编写基于方法和概念的规范，没有复制 Shotcraft TSX、模板、截图、音频或其他媒体。后续若实际改编任何源码，必须在本文件增加文件级映射，并按 Apache-2.0 保留许可证和修改声明。

## 2. 借鉴范围

本项目吸收以下方法：

- 用“镜头配方卡”描述意图、适用场景、能量、时长、参数、动作阶段和已知风险。
- 把 anticipation、action、settle、hold 作为可审计的动作弧。
- 让镜头围绕一个主要语义动作，并为关键信息预留 settle/hold。
- 给每个配方设置 fixture、QA 帧、回退和使用限制。
- 在整片层面检查镜头多样性、节奏、转场接力、可读性和声音。
- 使用画廊/局部预览帮助用户选择镜头，而不是要求用户阅读代码。

本项目对这些方法作了实质性重新设计：

- 服务对象从产品宣传片改为研究文档解释视频。
- 真实页面截图和任意 TSX 实现改为 PlanningBundle、Claims 和语义 anchor 驱动。
- 镜头卡改为固定注册表、严格 Zod Schema 和确定性 MotionProgram。
- 音乐 BPM 驱动被延后，首版以实测旁白 Cue 为主时钟。
- Agent 只推荐受限配方，不能创建一次性 React 代码。
- 所有事实画面继续受 Claims 和人工预览批准约束。

## 3. 概念映射

| 本项目规范 | Shotcraft 固定提交参考 | 使用方式 |
| --- | --- | --- |
| 配方卡字段、单镜头主动作 | [`SKILL.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/SKILL.md) | 概念借鉴，重新定义为 JSON 注册表 |
| 分阶段制作、逐镜头 QA | [`references/pipeline.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/pipeline.md) | 概念借鉴，接入现有资源包和 RunRecord |
| hold、加速度、镜头可读性、声音自检 | [`references/aesthetic-rules.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/aesthetic-rules.md) | 质量原则借鉴，阈值按 ResearchVideo 重设 |
| `card-deal-accumulate` | [`deck-deal-flyin.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/deck-deal-flyin.md) | 发牌/累积语义借鉴，不复制参数和 Demo |
| `list-stack-press` | [`list-stack-press.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/list-stack-press.md) | 名称和物理隐喻借鉴，改为信息图 anchor |
| `row-embed` | [`row-embed.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/row-embed.md) | 名称和嵌入语义借鉴，不使用页面截图实现 |
| `draw-path-trace` | [`draw-svg-trace.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/draw-svg-trace.md) | 描线语法借鉴，路径仅来自 VisualData |
| `integration-hub-map` | [`integration-hub-map.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/integration-hub-map.md) | 配方名/关系语义借鉴，重新实现 |
| `comparison-scrub` | [`before-after-slider-scrub.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/before-after-slider-scrub.md) | 对比扫动语法借鉴，限定同维度数据 |
| `layered-runtime-dolly` | [`depth-layer-moves.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/depth-layer-moves.md) | 层级和受限推镜概念借鉴 |
| `metric-roll-resolve` | [`odometer-digit-roll.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/odometer-digit-roll.md) | 数值滚定语法借鉴，必须绑定 number Claim |
| `timeline-travel` | [`timeline-travel.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/timeline-travel.md) | 名称和里程碑推进语法借鉴 |
| `line-carry` | [`line-carry-transition.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/line-carry-transition.md) | 语义线接力概念借鉴 |
| `shared-element-match` | [`shot-transitions.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/shot-transitions.md) | 转场语法借鉴，要求显式共同 anchor |
| `fragmented-grid-build` | [`panel-grid-moves.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/panel-grid-moves.md) | 网格组织方法借鉴，重新定义割裂到整合语义 |
| `split-text-stagger` | [`text-column-converge.md`](https://github.com/Vincentwei1021/video-shotcraft/blob/09a832f33277c328d4079a2c3149f8922b1711e1/references/shots/text-column-converge.md) | 文本分栏与收束语法借鉴 |

`statement-spotlight`、`compile-pipeline`、`diagram-cascade`、`axis-rescale` 和 `dot-swarm-regroup` 是基于当前 ResearchVideo 场景需求定义的本项目配方。它们可能使用通用运动设计原则，但不对应单个 Shotcraft 文件。

## 4. 明确排除的内容

- `template/` 中的 Ink Press 项目、Composition、画面、截图和品牌素材。
- `demos/` 下的 React/TSX 实现、具体逐帧参数和样片文件。
- `assets/audio/` 中的任何音效和音乐。上游说明这些文件有各自来源与许可，不能仅凭仓库 Apache-2.0 假设可用。
- 上游 Gallery 的视频、GIF、封面和第三方产品截图。
- 上游引用的 ClickUp、Perplexity、Slack、Notion、Figma、Framer 等品牌资产或视觉身份。
- Shotcraft 对 Remotion 或其他依赖许可证的解释；本项目必须自行核对自身依赖许可。

## 5. 后续代码改编规则

如果实现阶段需要阅读或改编上游源码：

1. 先记录上游文件路径、固定提交、用途和许可证。
2. 优先重新实现接口和行为，不复制与研究视频无关的页面捕获、品牌或媒体逻辑。
3. 对包含实质性改编的文件增加显著修改说明。
4. 分发衍生代码时保留 Apache-2.0 许可证和相关版权/NOTICE 要求。
5. 不把上游商标作为本项目品牌或暗示官方关联。
6. 更新本文件“代码改编台账”；未登记不得合并。

当前代码改编台账：无。

## 6. 许可证摘要

Apache-2.0 允许在遵守条款的前提下使用、修改和分发源码及衍生作品。若分发实际改编代码，需要提供许可证副本、标注修改、保留适用的版权/归属声明，并处理上游 NOTICE（如存在）。本段仅是工程合规摘要，不替代许可证原文。

