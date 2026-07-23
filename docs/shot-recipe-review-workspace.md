# Shot Recipe 审片台规范

状态：产品与接口规范  
版本：1.0  
更新时间：2026-07-21

## 1. 目标

审片台是镜头配方的统一评估与调整入口。用户在同一视角内检查旁白、字幕、Claims、画面主结论、配方、四阶段、声音、播放时间和上下片段衔接，并以草稿方式批量应用修改。

项目进入 `awaiting_preview_approval` 后，质量页默认打开“审片台”；“总览”继续显示全片 Gate 和审核统计。

## 2. 布局

```text
┌ 片段导航 ┬──────── 中央播放器 ────────┬ 检查器 ┐
│ 章节/Beat │ 当前 Beat 循环 / 整片播放    │ 内容   │
│ 时间/警告 │ 上一结尾 / 当前主帧 / 下一开头│ 配方   │
│ 审核状态  │ 四轨时间线                    │ 衔接   │
│           │                               │ 评分   │
└───────────┴───────────────────────────────┴────────┘
```

- 左侧：章节、Beat、起止时间、当前配方、警告和审核状态。
- 中央：播放器默认循环当前 Beat，可切换整片；下方显示上一 Beat 结尾、当前 QA 主帧、下一 Beat 开头。
- 时间线：旁白 Cue、字幕 Cue、Recipe/Motion phase、音乐/音效 Cue 四轨。
- 右侧：内容、证据、配方、参数、anchor、衔接、质量问题和八项人工评分。

小于 1200px 时检查器进入抽屉；小于 900px 时导航、播放器和检查器变为标签页。播放器和固定操作栏在所有宽度下可操作。

## 3. 配方选择区

当前 Beat 展示：

- 当前配方名称、族、版本、适配分数和选择来源（Agent/用户/回退）。
- 三个推荐候选的本地循环预览、分数、推荐理由和风险。
- “查看全部兼容配方”入口；不兼容配方默认隐藏，可展开查看拒绝原因。
- 每个候选展示所需 anchor、当前映射、四阶段缩略时间线和 QA 帧。
- 选择候选只更新 review draft，不立即重建预览。

本地循环预览使用中性 fixture，明确标记“配方示例”；它不代表当前项目真实内容。选择后可在当前 Beat 的低成本局部预览中确认实际效果。

## 4. 参数检查器

- 枚举使用选择器，布尔值使用开关，有限数字使用滑块或步进输入。
- 控件范围、步长、默认值和单位全部来自 ShotRecipeRegistry。
- 不提供自由 JSON、CSS、表达式、代码编辑器或路径输入。
- 参数修改即时更新配方 fixture 或局部预览，但只保存到 review draft。
- “恢复配方默认值”只重置当前配方参数，不改变配方选择和 anchor。
- Camera 参数旁显示画面边界和文字可读性警告。

## 5. 四阶段时间线

固定轨道：

```text
旁白 Cue      | cue-1       | cue-2       | cue-3 |
字幕 Cue      | caption-1   | caption-2   | ...   |
视觉/配方     | anticipation| action | settle | hold |
音乐/音效     |             | impact |    |      |
```

- 拖动 phase 边界只能在配方允许比例和 Beat 总时长内进行。
- narration/subtitle Cue 的内容与时间不能在纯导演草稿中修改。
- Motion phase 可以绑定 narration cue；未绑定的结构动作必须标记 `structural`。
- 时间线实时显示 settle 最小时长、静止区间和越界风险。
- 修改旁白、字幕或时长时，草稿自动升级为内容变化并触发重新批准矩阵。

## 6. 上下片段解释

检查器必须用自然语言显示：

- 上一 Beat 留下的语义元素、最终动作和 hold。
- 当前 Beat 通过哪个 transition 接收哪个 anchor。
- 当前主动作完成什么认知变化。
- 下一 Beat 将接收的元素、方向和转场方式。
- hard cut 的理由或回退转场的警告。

用户可以单独替换 continuityIn/Out，但两个相邻 Beat 的边界作为一个原子单元保存，不能出现两端类型或 anchor 不一致。

## 7. 草稿与接口

接口在既有 Review Workspace 基础上扩展：

```http
GET  /api/projects/:id/review-workspace
GET  /api/projects/:id/shot-recipes?beatId=<beat-id>
PUT  /api/projects/:id/review-draft
POST /api/projects/:id/review-draft/validate
POST /api/projects/:id/review-draft/apply
POST /api/projects/:id/review-draft/preview-beat
```

`review-draft.json` 保存完整、已校验的 PlanningBundle 和 DirectorSpec 草稿，并绑定：

- `basePlanningHash`
- `baseDirectorHash`
- `registryVersion`
- `updatedAt`
- 操作者和变更摘要

不保存任意 JSON Patch。保存时 Hash 冲突返回 `409`，页面保留本地草稿并提示重新加载/比较，不能静默覆盖。

## 8. Diff 与应用

应用前固定展示：

- 修改的 Beat、配方、参数、anchor、阶段、转场和声音。
- 内容字段是否变化。
- 将创建的新修订 ID。
- 预计复用的 TTS/图片数量和需重新生成数量。
- 将失效的 MotionProgram、预览、QC、联系表和人工批准。
- 目标状态和下一步动作。

应用规则：

- 纯导演变化：创建新修订，继承服务端验证有效的策划、TTS、字幕、图片和字体，状态为 `assets_ready`。
- 内容变化：创建新修订，状态为 `awaiting_approval`，按 Hash 只重建失效资产。
- 应用成功后清除当前草稿，在运行记录中保留不可变 Diff 和输入/输出 Hash。
- 已批准项目永不原地修改。

## 9. 局部预览

- 配方 fixture 预览无需项目媒体，用于理解运动语法。
- Beat 局部预览使用当前项目数据和有效资产，只渲染当前 Beat 加转场手柄。
- 局部预览不替代整片预览，不产生技术 QC 通过状态。
- 局部预览按 `planningHash + directorDraftHash + beatId + registryVersion` 缓存。
- 停止局部预览只终止当前受控任务，不影响已保存草稿。

## 10. 审核与批准

每个 Beat 可标记：`pending|passed|warning|blocked`，并保存八项 1–5 分、评论和审核时间。点击问题可跳转到对应视频时间。

“批准预览”仅在以下条件满足时启用：

- 项目状态为 `awaiting_preview_approval`。
- Director、MotionProgram、预览和质量报告 Hash 一致。
- 全部硬 Gate 通过。
- 每个 Beat 都已人工通过。
- 整片评分满足平均 4/5、单项不低于 3/5。
- 当前不存在 review draft 或未应用修改。

批准操作继续使用绑定项目、动作和输入 Hash 的一次性确认令牌，五分钟失效且只能消费一次。

## 11. `r8/r9` A/B 模式

- `r8` 和 `r9` 使用同一 Beat 顺序时提供同步播放、同一时间跳转和并排 QA 帧。
- 两版共用一张评分表，但分数分别保存；差值按维度显示。
- 不把 `r8` 的人工批准复制到 `r9`。
- `r9` 必须明确展示复用的 TTS/图片 Hash，以及新生成的 Director、MotionProgram、预览和 QC Hash。
- A/B 模式不允许把旧版媒体当作新版产物链接。

## 12. 错误与空状态

| 情况 | 页面文案与操作 |
| --- | --- |
| DirectorSpec V1 | “旧版导演方案，仅支持查看”；提供创建 V2 修订 |
| DirectorSpec 缺失 | 显示生成导演方案入口，不展示空配方卡 |
| 推荐服务失败 | 展示本地规则候选和失败原因，可重试模型推荐 |
| 局部预览失败 | 保留草稿，显示失败阶段和恢复按钮 |
| Hash 冲突 | 展示服务器版/本地草稿 Diff，不覆盖任何一方 |
| 配方不兼容 | 指出 Scene、anchor、时长或 Claim 的具体冲突 |
| 无活动任务 | 停止按钮禁用，不发送 abort 请求 |

## 13. UI 验收

- 桌面、1200px、900px 三种布局无溢出、遮挡或不可操作控件。
- 键盘可切换 Beat、播放/暂停、打开候选和保存草稿。
- 当前 Beat、播放位置和四轨时间线保持同步。
- 刷新后草稿、选择、运行状态和审核结果恢复。
- 候选替换、参数修改和 transition 修改均准确进入 Diff。
- 未应用草稿存在时不能批准预览。
- 页面、SSE、错误和通知不包含密钥、Authorization 或完整上游响应。

