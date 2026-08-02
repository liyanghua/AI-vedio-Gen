# Kanvis 方案 2+：模型选择与连续性审片升级

## 目标

- 将 `bytedance-seed/seedream-4.5` 加入 OpenRouter 图片模型候选，仍由目录能力检查决定是否可用。
- 修复原生模型下拉框因完整模型 ID 过长导致的屏幕溢出。
- 将连续性边界从工程字段翻译成可审片的业务说明。
- 动态汇总当前修订及上一修订的连续性结构，不把自动 Gate 等同于人工通过。

## 实施范围

### 图片模型

- 默认候选为 Gemini 3.1 Flash Lite、Seedream 4.5 和 GPT Image 2。
- 下拉框仅显示短名称，完整 OpenRouter ID、能力和检查时间在选择器下方展示。
- 选项宽度最大 440px，并受父容器约束；完整 ID 允许安全换行。
- 模型不可用、无图片输出或不支持当前参考图时禁用，不自动切换模型。

### 连续性审片

- 每个边界展示来源片段、目标片段、语义关系、转场、视觉接力、镜头方向和声音桥。
- 增加“这次承接做什么”和“审片检查”说明；英文技术字段默认折叠。
- 点击边界仍沿用原有局部循环播放，不改变时间线、旁白、字幕或渲染数据。
- 连续性摘要由 `continuity-plan.json` 动态计算叙事段、边界覆盖、硬切、共享元素和声音词汇。
- 尝试读取上一修订的 Review Workspace 作为基线；读取失败时只展示当前摘要，不阻断审片。

## 安全与兼容

- 本阶段连续性控制只读，不开放直接修改转场或绕过 DirectorSpec 的任意图层编辑。
- 不触发图片生成、TTS、预览批准或正式渲染。
- 不创建 `agent-report-01-r13`；`r11` 和 `r12` 保持不变。
- PlanningBundle、DirectorSpec、`video:*`、`brand:*` 和现有审批 Gate 保持兼容。

## 验收

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run workbench:build
npm run video:check -- --project agent-report-01-r12 --formal
git diff --check
```

人工验收只需启动 Workbench，不需要执行付费图片调用：确认模型下拉不溢出、Seedream 状态可见、连续性地图可读、边界可循环播放，并对照 r11/r12 判断视觉与声音接力是否真实成立。
