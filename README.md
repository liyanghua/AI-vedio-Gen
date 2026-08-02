# MotionKit Local Remotion

一个只在本地运行的 Remotion 工作区，用 React 和 TypeScript 制作、预览并导出可编程视频。

图片参考资产、候选生成与修订应用流程见 [Toonflow 式参考资产与图片工作台](docs/toonflow-reference-image-workbench.md)。

图片工作台支持 OpenRouter 和阿里云 DashScope。使用 DashScope 时配置 `IMAGE_PROVIDER=aliyun`、`image_alios_key`、`dash_scope_url` 和 `model_name`；Workbench 会直接读取项目根目录 `.env`，模型下拉框只展示当前配置的 DashScope 模型。`dash_scope_url` 可以是 OpenAI 兼容基地址（例如 `/compatible-mode/v1`，系统会补全 `/images/generations`）或 DashScope 多模态生成完整端点；只有多模态端点会启用参考图。TTS 仍独立使用 `OPENROUTER_API_KEY`。

使用 OpenRouter 图片时，通过 `OPENROUTER_IMAGE_MODELS` 配置可手动选择的模型白名单，`OPENROUTER_IMAGE_MODEL` 保留为默认模型。若公共目录未提供某个模型，界面会保留显示但禁用该选项；生成失败后不会自动切换模型，必须由用户重新选择并确认。

## 环境

- Node.js 20 或更高版本，推荐 Node.js 22
- npm
- FFmpeg 与 FFprobe，并且 FFmpeg 需要包含 `libmp3lame` 编码器

检查本地媒体工具：

```bash
ffmpeg -version
ffprobe -version
ffmpeg -hide_banner -h encoder=libmp3lame
```

渲染脚本通过当前 Node.js 进程直接执行 `@remotion/cli` 的跨平台入口，不依赖
Unix 专用的 `node_modules/.bin` 路径。Windows、macOS 和 Linux 均使用同一组
`npm run brand:*` 命令。

首次安装：

```bash
npm ci
```

如果你的全局 npm 缓存存在权限问题，可以使用临时缓存：

```bash
npm ci --cache /private/tmp/motionkit-npm-cache
```

## 本地编辑与预览

```bash
npm run dev
```

项目已使用 500ms 轮询监听文件，避免部分 macOS 环境的文件监听数量限制；保存代码后仍会自动刷新 Studio。

如果启动时仍出现 `EMFILE: too many open files, watch`，说明当前 macOS 桌面会话的文件限制过低。先在新的 Terminal 窗口运行：

```bash
ulimit -n 65536
npm run dev
```

若 `launchctl limit maxfiles` 的软限制仍显示 `256`，需要在系统终端会话中提高该限制后重新打开 Terminal。项目代码无需修改。

Remotion Studio 会打开本地页面。选择 `MotionKitIntro` 后，可以：

- 拖动时间轴逐帧预览
- 播放和暂停动画
- 在右侧 Props 面板修改标题、副标题、强调色和背景色
- 使用 Studio 的 Render 按钮导出视频

主要文件：

- `src/MotionKitIntro/MotionKitIntro.tsx`：画面和动画
- `src/MotionKitIntro/schema.ts`：可编辑参数及默认值
- `src/Root.tsx`：分辨率、帧率和时长
- `src/timeline.ts`：场景时间轴逻辑

## 命令行渲染

```bash
npm run render
```

输出文件：`out/motionkit-intro.mp4`

也可以覆盖参数：

```bash
npx remotion render src/index.ts MotionKitIntro out/custom.mp4 \
  --props='{"title":"我的视频","subtitle":"由 React 逐帧生成","accentColor":"#4fd1c5","backgroundColor":"#0b0d10"}'
```

## 检查

```bash
npm run lint
npm run typecheck
npm test -- --run
npm run compositions
```

首次执行 Composition 枚举或渲染时，Remotion 会下载约 85 MB 的 Headless Chrome。网络中断时可重新运行命令。

素材可放入 `public/`，然后在 Composition 中使用 Remotion 的 `staticFile()` 引用。

## 品牌白皮书视频字体

项目已在 `public/fonts/` 内置 OFL 授权的 Noto Sans SC 可变字体和
`OFL.txt` 许可证，并通过 `src/BrandOperations/font.tsx` 以
`BrandOperationsCJK` 字体族加载。品牌白皮书 Composition 会优先使用该字体，
避免依赖 macOS 系统字体导致跨机器字形、字重和换行不一致。

品牌视频的标准预览与正式渲染会显式启用旁白和程序化背景音乐：

```bash
npm run brand:preview
npm run brand:render
```

Studio 右侧 Props 面板中的 `narrationEnabled`、`musicEnabled` 和音量参数仍可
自由调整，不受命令行正式渲染参数影响。

### 品牌视频音频目录

- `public/brand-operations/audio/narration/raw/`：最近一次 Grok Voice 原始生成批次和原始 metadata；`brand:narration` 会先在同级临时目录完成 11 段生成和 hash 校验，再安全替换整个目录。
- `public/brand-operations/audio/narration/source/`：当前成片采用的原始旁白归档，便于审计和重新标准化。
- `public/brand-operations/audio/narration/final/`：经过最多 `1.1x` 轻量、保音高 `atempo` 处理的渲染输入。
- `public/brand-operations/audio/narration/metadata.json`：最终音频、hash 与实际 Composition 时间轴清单；混音响度记录在 `audio/music/metadata.json`。

固定的 `x-ai/grok-voice-tts-1.0` 模型未稳定响应语速指令，因此项目只对确实
超出分镜窗口的片段执行最多 `1.1x` 的轻量时间标准化，不再使用明显的加速。
重新生成旁白后的标准流程是：

```bash
npm run brand:narration
npm run brand:normalize
npm run brand:ambient
npm run brand:check
```

`work/`、预览 MP4 和临时输出被 Git 忽略；正式 1080p MP4、输出资产台账和
QC Markdown 保留在 `outputs/`，便于作为最终交付物访问。

程序化环境音乐会按实际 Composition 总时长一次性生成，并额外保留 2 秒尾部；
Remotion 中不循环播放，因此不存在 64 秒循环接缝。

## 调研文档视频 Agent

`ResearchVideo` 是通用 JSON 驱动 Composition。每个项目保存在
`video-projects/<project-id>/`，不生成一次性 React 文件；项目内自带字体、媒体、
claims 证据账本、状态、预览、QC 与最终 MP4，删除原始输入文件后仍可重新渲染。

支持带文本层的 PDF、DOCX、Markdown 和 TXT。扫描件或无文本 PDF 会返回
`OCR_REQUIRED`，首期不自动 OCR。

### 1. 创建与策划

```bash
npm run video:new -- --input /absolute/path/report.pdf --project report-demo
```

使用 `$research-video-generator` 填写资源包后执行：

```bash
npm run video:plan-ready -- --project report-demo
npm run video:check -- --project report-demo
```

此时状态为 `awaiting_approval`，流水线必须暂停。确认 brief、claims、旁白、场景、
图片请求和不确定性后，再显式批准：

```bash
npm run video:approve -- --project report-demo
```

从已批准或更晚状态创建仅重建连续性规划的新修订（例如 `r11` 到 `r12`）：

```bash
npm run video:continuity -- --project report-demo-r11
```

新连续性修订会在语义 Cue、音频、图片和内容 Hash 全部一致后自动继承非渲染质量数据。
若修订由旧版本代码创建且缺少 `quality-report.json`，可只刷新本地质量快照，不会调用
TTS 或图片模型：

```bash
npm run video:quality:refresh -- --project report-demo-r12
```

### 2. 生成与渲染

```bash
npm run video:assets -- --project report-demo
npm run video:studio -- --project report-demo
npm run video:preview -- --project report-demo
npm run video:render -- --project report-demo
```

或从当前已批准状态自动恢复到成片：

```bash
npm run video:build -- --project report-demo
```

`video:assets` 从根目录 `.env` 读取 `OPENROUTER_API_KEY`，默认使用
`x-ai/grok-voice-tts-1.0` 和 `Ara`。密钥不会写入日志或项目台账。旁白只在超过策划
窗口时做最多 `1.1x` 的保音高标准化；仍然过长时自动延长场景，绝不裁切音频。

### 3. 正式预检与输出

```bash
npm run video:check -- --project report-demo --formal
```

正式预检会阻断：未批准项目、未知场景、claims 不一致、无数字来源的图表/计算、
字幕越界、缺失旁白或音乐、目录逃逸、资产缺失/哈希变化、媒体无法解码。
预览阶段还会检查 H264/AAC、帧率、时长、响度、持续黑帧和抽样空白帧，并生成：

- `outputs/preview.mp4`
- `outputs/contact-sheet.jpg`
- `outputs/qc.md`
- `outputs/final-1080p.mp4`

失败时查看 `state.json.lastError`，修复后重复当前命令；已验证阶段不会被半成品覆盖。

三类策划回归材料在 `fixtures/research-video/`：无数字观点报告、含公式数据报告和
长篇多章节报告。

### 4. 导演层与镜头配方规范

ResearchVideo 的下一阶段导演层采用受限、JSON 驱动的镜头配方体系。该能力目前
处于规范完成、代码待实施状态；现有 DirectorSpec V1、`video:*` 和 `brand:*`
行为不受影响。

规范入口：

- [Shot Recipe Director 设计规范](docs/superpowers/specs/2026-07-21-shot-recipe-director-design.md)：架构、公共契约、兼容和安全边界。
- [镜头配方目录](docs/shot-recipe-catalog.md)：16 个 Beat 配方和 2 个转场配方。
- [渲染契约](docs/shot-recipe-renderer-contract.md)：语义 anchor、MotionProgram V2 和确定性渲染。
- [Agent 选择契约](docs/shot-recipe-agent-selection.md)：硬过滤、评分、三个候选和受控工具。
- [质量 Gate](docs/shot-recipe-quality-gates.md)：状态变化、静止、像素、可读性和人工批准标准。
- [审片台规范](docs/shot-recipe-review-workspace.md)：候选替换、四轨时间线、Diff 和 A/B 审核。
- [Shotcraft 参考与归属](docs/shotcraft-attribution.md)：固定上游版本、许可证和概念映射。
- [研究视频质量优化指南](docs/research-video-quality-optimization.md)：从来源、策划、素材到成片的完整质量框架。

首个实现验收项目将从 `agent-report-01-r8` 创建 `agent-report-01-r9`，复用有效
TTS 和图片，只重建 Director、MotionProgram、预览和 QC，并在
`awaiting_preview_approval` 停止等待人工审片。
