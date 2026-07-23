# 品牌经营托管白皮书主视频实施计划

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 Remotion 项目中完成一条约 4 分 10 秒、包含中文 AI 配音、信息图、AI 商业场景、字幕和混音的 1080p 主视频。

**Architecture:** 新增独立 Composition，以类型化内容和时间轴为唯一事实来源，11 个场景分别作为局部帧 `Sequence`。信息图与数字由 React/Remotion 确定性绘制，AI 图片和分段旁白作为可审计的本地资产接入。

**Tech Stack:** Remotion 4、React 19、TypeScript、Zod、Vitest、OpenAI Image Generation、OpenAI TTS、Remotion CLI

---

## Chunk 1：内容、时间轴与 Composition 骨架

### Task 1：导入制作包并建立类型化内容

**Files:**
- Create: `references/brand-operations/`
- Create: `src/BrandOperations/content.ts`
- Create: `src/BrandOperations/content.test.ts`
- Create: `src/BrandOperations/schema.ts`

- [ ] 复制用户提供的 8 份制作材料到 `references/brand-operations/`，保持原文件名，作为只读制作依据。
- [ ] 先写失败测试，断言场景恰好为 S01–S11、时间连续、旁白非空、CTA 唯一、案例数值正确。
- [ ] 运行 `npm test -- --run src/BrandOperations/content.test.ts`，确认因模块缺失失败。
- [ ] 实现类型化内容数据和 Zod Props；案例数字存储为数值，显示文本通过格式化函数生成。
- [ ] 重跑测试并确认通过。

### Task 2：建立音频感知时间轴

**Files:**
- Create: `src/BrandOperations/timeline.ts`
- Create: `src/BrandOperations/timeline.test.ts`

- [ ] 先写失败测试：秒/帧转换、11 场连续、默认总时长 7500 帧、音频超长时延长尾部、字幕落在场景内。
- [ ] 实现默认时间码与音频校正函数；每场最少保留制作包时长，音频超出时增加 12 帧尾部缓冲。
- [ ] 最终时长由最后一个场景结束帧计算；不得在场景 JSX 中复制全局时间码。
- [ ] 运行定向测试并确认通过。

### Task 3：注册 Composition 与基础视觉系统

**Files:**
- Create: `src/BrandOperations/BrandOperationsWhitepaper.tsx`
- Create: `src/BrandOperations/theme.ts`
- Create: `src/BrandOperations/components/BrandFrame.tsx`
- Create: `src/BrandOperations/components/Subtitle.tsx`
- Modify: `src/Root.tsx`

- [ ] 注册 `BrandOperationsWhitepaper`，1920x1080、30fps，时长来自时间轴计算，保留 `MotionKitIntro`。
- [ ] 建立深蓝、亮蓝、绿色、风险橙和中性色 token；固定中文系统字体回退链，后续若加入本地字体则统一从 `public/fonts` 加载。
- [ ] 实现全局安全区、场景编号、进度、字幕层和开发态缺失资产提示。
- [ ] 运行 `npx remotion bundle src/index.ts --out-dir=work/brand-operations-bundle && npm run lint && npm run typecheck && npm test -- --run`。

## Chunk 2：11 场信息图粗剪

### Task 4：完成 S01–S03 认知冲突与定义

**Files:**
- Create: `src/BrandOperations/scenes/HookScene.tsx`
- Create: `src/BrandOperations/scenes/StructuralGapScene.tsx`
- Create: `src/BrandOperations/scenes/DefinitionScene.tsx`
- Create: `src/BrandOperations/components/MetricSignal.tsx`
- Create: `src/BrandOperations/components/ResourceNetwork.tsx`

- [ ] 为 MetricSignal 和资源决策状态写纯数据/格式化测试。
- [ ] S01 在 9 秒内完成预算、GMV、利润、库存和核心问题至少四个视觉节拍。
- [ ] S02 用三列局部目标汇聚到中央缺口，结束于“局部最优 ≠ 品牌整体最优”。
- [ ] S03 绘制六节点资源网络和 `EXPAND / TEST / HOLD / STOP` 状态，不把英文决策词交给 AI 图片。
- [ ] 将三场接入主 Composition，并渲染各自开头/中点/结尾 still 做人工检查。

### Task 5：完成 S04–S06 资产、目标与闭环

**Files:**
- Create: `src/BrandOperations/scenes/AssetsScene.tsx`
- Create: `src/BrandOperations/scenes/ObjectiveScene.tsx`
- Create: `src/BrandOperations/scenes/LoopScene.tsx`
- Create: `src/BrandOperations/components/AssetCard.tsx`
- Create: `src/BrandOperations/components/BusinessChart.tsx`
- Create: `src/BrandOperations/components/OperatingLoop.tsx`

- [ ] S04 六张资产卡片依次点亮，渠道保持外圈工具角色。
- [ ] S05 同图呈现 GMV 与利润/客户质量/现金安全背离，再切换原生公式和反事实解释。
- [ ] S06 使用六节点环形路径，高亮点完整走一圈并回写目标，不能退化为单向箭头。
- [ ] 关键数字/公式在屏幕保留不少于 30–45 帧。
- [ ] 渲染三场关键 still，检查中文、层级和安全区。

### Task 6：完成 S07–S08 授权与系统架构

**Files:**
- Create: `src/BrandOperations/scenes/AuthorizationScene.tsx`
- Create: `src/BrandOperations/scenes/SystemScene.tsx`
- Create: `src/BrandOperations/components/AuthorizationLadder.tsx`
- Create: `src/BrandOperations/components/SystemLayers.tsx`

- [ ] S07 显示自动执行、联合审批、品牌决策三级阶梯，并分别绑定真实动作；稳定时扩张，风险时收缩。
- [ ] S08 自下而上构建四层系统，数据箭头向上、决策箭头向下。
- [ ] 对状态到颜色的映射写测试，保证橙色只用于风险/超限。
- [ ] 接入主 Composition 并检查转场不遮挡字幕。

### Task 7：完成 S09–S11 案例、路线与 CTA

**Files:**
- Create: `src/BrandOperations/scenes/CaseScene.tsx`
- Create: `src/BrandOperations/scenes/RoadmapScene.tsx`
- Create: `src/BrandOperations/scenes/ConclusionScene.tsx`
- Create: `src/BrandOperations/components/NumberEquation.tsx`
- Create: `src/BrandOperations/components/Roadmap.tsx`

- [ ] 先写案例计算测试：`72−38=34`、`34−22=12`、`50000÷320=156.25`、`156.25>138.46`。
- [ ] S09 分两阶段展示当前策略成立与下一档预算不成立，始终显示“白皮书示例测算”，结论切到 `HOLD / TEST`。
- [ ] S10 四级阶梯依次出现，每级显示可验收结果。
- [ ] S11 五条件聚合为“品牌经营共同体”，最后只留“下载《品牌经营托管白皮书》”。
- [ ] 完成 11 场无音频粗剪，低分辨率预览总时长约 250 秒。

## Chunk 3：AI 图片、配音、字幕和混音

### Task 8：生成并审查四张 AI 商业场景

**Skills:** `imagegen`

**Files:**
- Create: `public/brand-operations/images/s01-control-room.png`
- Create: `public/brand-operations/images/s03-resource-allocation.png`
- Create: `public/brand-operations/images/s07-human-ai-approval.png`
- Create: `public/brand-operations/images/s08-data-system.png`
- Create: `public/brand-operations/assets.json`

- [ ] 使用内置 Image Generation 分别生成四张 16:9 横图；每个资产使用独立提示词，禁止批量用同一提示词变体替代不同场景。
- [ ] 共同约束：蓝白/蓝灰、真实克制、无文字、数字、Logo、水印和假界面；人物手部自然。
- [ ] 使用图像查看工具逐张检查主题、构图、裁切空间和瑕疵；每张最多先做一次单问题修正，仍失败则改用纯信息图回退。
- [ ] 将最终图片复制到项目并记录提示词、日期、生成路径、用途和 AI 标记。
- [ ] 在 S01/S03/S07/S08 中以低透明度、遮罩和缓慢镜头运动接入，不让图片影响文字可读性。

### Task 9：生成 11 段中文男声旁白

**Skills:** `speech`

**Files:**
- Create: `tmp/speech/brand-operations.jsonl`
- Create: `public/brand-operations/audio/narration/s01.mp3` … `s11.mp3`
- Create: `public/brand-operations/audio/narration/metadata.json`

- [ ] 执行前 Gate：仅检查 `OPENROUTER_API_KEY` 是否存在；缺失则暂停本 Task，不阻塞其他 Task，且绝不记录密钥。
- [ ] 调用 `https://openrouter.ai/api/v1/audio/speech` 按场景生成 MP3，模型 `x-ai/grok-voice-tts-1.0`、默认 voice `Ara`、`response_format=mp3`；输入文本保持旁白稿原文，仅将缩写读法规范化为发音友好的等义文本。
- [ ] 指令：沉稳专业、管理咨询/商业纪录片、中文普通话、语速稳定、案例段放慢、关键公式有短停顿。
- [ ] 披露 AI 配音；测量每段时长并记录模型、voice、指令、文本 hash、文件时长。
- [ ] 试听全部段落，检查 GMV、ROI、AI、Agent、数字、反事实和风险调整后的增量贡献利润；只针对单一问题重生成对应段落。
- [ ] 删除临时 JSONL，不删除最终元数据。

### Task 10：建立字幕同步与音频轨

**Files:**
- Create: `src/BrandOperations/subtitles.ts`
- Create: `src/BrandOperations/subtitles.test.ts`
- Create: `src/BrandOperations/components/AudioMix.tsx`
- Modify: `src/BrandOperations/timeline.ts`
- Modify: `src/BrandOperations/BrandOperationsWhitepaper.tsx`

- [ ] 将每场旁白拆成 8–24 汉字的句段，最多两行；为关键句定义权重，按实测音频时长生成初始 cue。
- [ ] 写测试确保 cue 非空、递增、不重叠、在对应场景内并预留底部安全区。
- [ ] 将 11 段 MP3 分场景接入；场景不足时延长 12 帧尾部，不裁音频。
- [ ] 人工校正每场第一句、最后一句、公式和 CTA 的字幕点位。
- [ ] 背景音乐 Gate：只有明确商业授权的本地音乐才接入；否则使用程序化低存在感氛围床或交付无音乐版本。
- [ ] 常态音乐低于旁白约 18–24 dB，S09 再降低 4–6 dB，片尾淡出；最多加入五类克制音效。

## Chunk 4：渲染、质量 Gate 与交付

### Task 11：建立资产与渲染前检查

**Files:**
- Create: `scripts/check-brand-operations-assets.mjs`
- Create: `scripts/render-brand-operations.mjs`
- Modify: `package.json`

- [ ] 资产检查验证 11 段旁白、4 张图片、资产台账、字幕、音频时长和授权字段；正式渲染缺任何必需项即失败。
- [ ] 新增 `brand:check`、`brand:preview`、`brand:render` 脚本；preview 使用较低分辨率/码率，final 使用 1920x1080 H.264 和 AAC。
- [ ] 保留 `npm run dev` 的本地 Studio 体验；现有 `MotionKitIntro` 命令不被破坏。
- [ ] 运行 lint、typecheck、测试、资产检查和 Remotion bundle。

### Task 12：视觉、音频和最终成片验收

**Files:**
- Create: `outputs/brand-operations-whitepaper-preview.mp4`
- Create: `outputs/brand-operations-whitepaper-1080p.mp4`
- Create: `outputs/brand-operations-assets.json`
- Create: `outputs/brand-operations-qc.md`

- [ ] 渲染低分辨率全片，逐场检查开头/中点/结尾和转场；检查前 9 秒视觉节拍、连续静态时长和关键数字停留时间。
- [ ] 检查 1920x1080 字幕、中文字体、图表、图片裁切、颜色语义、无重叠/越界和渲染日志。
- [ ] 完整试听：无爆音、断句异常、术语误读；S09 音乐正确 ducking，片尾自然收束。
- [ ] 执行制作包 `04_发布前检查清单.md`；案例数字与单一 CTA 必须全通过。理解测试属于用户发布前人工 Gate，在 QC 中标为待用户完成，不能伪造结果。
- [ ] 渲染最终 1080p MP4，使用媒体探测验证 1920x1080、30fps、H.264、音轨存在、时长 235–265 秒、文件非零。
- [ ] 最终交付 MP4、资产台账、QC 记录和 AI 配音披露。

## 执行 Gate 与默认值

- `.env` 中的 `OPENROUTER_API_KEY` 已用中文短句探针验证，可调用 `x-ai/grok-voice-tts-1.0` 返回 24kHz 单声道 MP3。不得记录或输出密钥。
- AI 图片使用内置 Image Generation，不要求 API Key；项目引用的最终图片必须复制进 workspace。
- 背景音乐没有明确授权来源时，不下载网络音乐；默认采用程序化氛围或无音乐版本。
- 当前目录不是 Git 仓库，实施期间不执行提交步骤，也不擅自初始化 Git。
- 最终成片只做 16:9 主版本；短版、正式 Logo、真人素材、真实系统录屏和二维码均不在本轮范围。
