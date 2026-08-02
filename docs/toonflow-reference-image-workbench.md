# Toonflow 式参考资产与图片工作台

## 定位

图片工作台位于 `PlanningBundle V2 -> DirectorSpec -> Remotion` 流程中，负责镜头级图片输入、参考资产、候选生成和人工应用。它不替代 Claims、导演方案、技术 QC 或逐 Beat 预览批准。

核心流程：

```text
编辑生成草稿
-> 检查服务端最终 Prompt 与参考图 Hash
-> 确认图片调用
-> 候选进入独立 Run 快照
-> 人工选择候选或接受信息图回退
-> 创建新修订并失效旧预览
```

## 生成输入

每个 Beat 的草稿保存在 `image-generation-drafts/<beat-id>.json`，包含主体、动作、环境、构图、镜头、光线、风格、文字规则、禁止项、候选数和参考资产 ID。服务端额外绑定 Beat 的叙事目的、主结论、旁白语义和视觉策略。

参考图片来自三类受控来源：

- 用户上传到项目的 `public/images/references/`。
- `refine` 模式下当前 Beat 已选择的图片。
- `continuity` 模式下上一或前后 Beat 已选择的图片。

图片只能是 PNG、JPEG 或 WebP，单张不超过 10MB，每次最多 4 张。项目 Schema 不接受网络 URL、Base64 或上游临时 URL。

## 运行与修订

生成结果保存在：

```text
runs/<run-id>/artifacts/image-generation/
  draft.json
  resolved-request.json
  diagnostics.json
  result.json
  candidates/
```

生成失败不会创建空修订。候选应用或人工接受信息图回退时才创建新修订，并继承有效旁白、音乐、字体和未变化图片。旧预览、QC、联系表和人工批准不进入新修订。

`401/403` 归类为 `IMAGE_PROVIDER_UNAVAILABLE`；候选数为零时状态为“需要素材审核”，不得显示为成功。

## Toonflow 借鉴与授权边界

参考仓库：[HBAI-Ltd/Toonflow-app](https://github.com/HBAI-Ltd/Toonflow-app)。本阶段只借鉴资产复用、镜头级生成输入、候选迭代和连续性控制等工作流概念。

当前实现为本仓库独立编写，没有复制 Toonflow 源码、图片、音频或其他媒体。由于本实施环境没有获取并固定 Toonflow 的许可证文件和提交 SHA，任何文件级代码改编都被明确禁止。后续如需改编，必须先记录固定提交、许可证、来源文件、目标文件和改编范围。
