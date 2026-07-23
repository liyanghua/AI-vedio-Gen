# Shot Recipe 渲染契约

状态：规范性文档  
版本：1.0  
更新时间：2026-07-21

## 1. 目的

本文定义 DirectorSpec V2 如何通过本地注册表编译为确定性的 `MotionProgramV2`，以及 Directed Renderer 如何只通过语义 anchor 应用运动。任何渲染实现都必须服从[架构规范](superpowers/specs/2026-07-21-shot-recipe-director-design.md)和[配方目录](shot-recipe-catalog.md)。

## 2. Anchor Motion Provider

每种 Scene Renderer 必须暴露稳定、可枚举的语义 anchor，不暴露 DOM selector：

```ts
interface AnchorDescriptor {
  id: SemanticAnchorId;
  role: "title" | "message" | "value" | "item" | "node" | "edge" | "path" | "container" | "result";
  textBearing: boolean;
  safeForCameraFocus: boolean;
  boundsPolicy: "fixed" | "content" | "derived";
}

interface AnchorMotionProvider {
  sceneKind: SceneKind;
  listAnchors(beat: VisualBeat): AnchorDescriptor[];
  resolveAnchor(id: SemanticAnchorId): AnchorHandle;
}
```

规则：

- anchor ID 由 Scene kind 和 VisualData 确定，例如 `title`、`primary-value`、`card-1`、`node-agent`。
- 同一 Schema 版本中 anchor 的语义不能改变；重命名必须升级 Scene/Registry 版本。
- 文本 anchor 的位置、透明度和尺度可动画，文字内容与排版不能由配方修改。
- Renderer 不查询任意 selector；DirectorSpec 不能提供 selector。
- 缺失 anchor 在编译期阻断，不能在渲染时静默跳过。

## 3. MotionProgram V2

```ts
interface MotionProgramV2 {
  schemaVersion: 2;
  projectId: string;
  fps: number;
  durationInFrames: number;
  inputs: {
    planningHash: Sha256;
    directorHash: Sha256;
    measuredTimelineHash: Sha256;
    registryVersion: string;
  };
  beats: CompiledBeatProgram[];
}

interface CompiledBeatProgram {
  beatId: string;
  recipeId: ShotRecipeId;
  startFrame: number;
  endFrame: number;
  phases: Record<MotionPhase, FrameRange>;
  tracks: {
    anchor: AnchorTrack[];
    camera: CameraTrack[];
    overlay: OverlayTrack[];
    path: PathTrack[];
    sound: SoundTrack[];
    transition: TransitionTrack[];
  };
  qaFrames: [number, number];
}
```

`MotionProgramV2` 是只读派生物。Workbench 可以展示，但不能保存对它的直接编辑。所有调整必须回写 `review-draft.json` 中的 DirectorSpec V2，再重新编译。

## 4. 编译顺序

1. 验证 PlanningBundle、Claims 和实测 cue 时间。
2. 验证 DirectorSpec 的 `planningHash` 和 `registryVersion`。
3. 为每个 Beat 查询 Scene 提供的 anchor 清单。
4. 解析配方并验证 Scene kind、语义、时长、参数和 anchor 绑定。
5. 以实测 Beat 起止帧分配四阶段；phase override 必须仍覆盖完整 Beat。
6. 编译 anchor、camera、overlay、path 和 sound 轨道。
7. 编译相邻 Beat 的 transition；同一边界只允许一个 transition 主导。
8. 计算 QA 帧、静止区间和可读性检查窗口。
9. 对规范化输出计算 SHA-256，原子写入 `motion-program.json`。

任何步骤失败都不得覆盖上一份已验证 MotionProgram。

## 5. 时间与阶段

- 旁白实测时间是主时钟；Motion Cue 必须绑定对应 narration cue 或明确标记 `structural`。
- anticipation 为主动作准备上下文，不得提前揭示最终答案。
- action 必须完成配方的主要语义变化。
- settle 必须持续至少 0.4 秒，并让运动速度回落。
- hold 用于阅读和结论保留；未声明 intentional hold 时，任何视觉状态不变区间不得超过 1.5 秒。
- 每个 Beat 至少形成四个可区分状态；仅改变装饰透明度不算独立状态。
- phase override 不能越出 Beat、相互重叠、留空隙或改变顺序。
- 转场重叠时间不改变旁白 Cue 边界；两个 Beat 的可听内容不得因转场同时播放。

## 6. 轨道约束

### 6.1 Anchor Track

- 支持 `opacity`、`translateX/Y`、`scale`、`rotation`、`clipProgress`、`emphasis`。
- 缩放范围 `0.94–1.12`；文字 anchor 最小缩放 0.98。
- 平移不超过画面宽或高的 8%；rotation 范围 `-3..3` 度，文字 anchor 默认 0。
- 所有数值必须是有限数；超界在编译期失败。

### 6.2 Camera Track

- Camera 只作用于声明 `safeForCameraFocus` 的容器。
- 默认不改变透视；首版仅支持二维平移和等比缩放。
- Camera 运动期间字幕层固定在画布坐标，不随镜头缩放。
- 焦点变化后必须保留完整标题或提供上下文标签。

### 6.3 Overlay 与 Path Track

- Overlay 只能使用注册表内置的聚光、遮罩、分隔线和强调框。
- Path 必须来自 VisualData 的节点/边或内置几何，不允许项目提供 SVG/Canvas 代码。
- 线条不得穿过文本安全框；无法绕开时编译器必须降低配方兼容评分或阻断。

### 6.4 Sound Track

- 声音 ID 只能来自内置确定性声音库：`tick|whoosh|impact|pulse|riser`。
- 声音时间与 action/resolve 边界绑定；不得由任意 URL 或文件路径指定。
- 旁白存在时自动 duck；峰值、综合响度和台账仍服从现有音频质量规则。

### 6.5 Transition Track

- `line-carry` 和 `shared-element-match` 使用相邻 Beat 的显式 anchor 契约。
- 不兼容时按目录规则回退到 `line-carry` 或 `cut`，并写入推荐警告。
- 转场不得遮挡字幕超过两帧，不得引入未登记的全屏闪白。

## 7. Easing 与确定性

- 只允许注册表内置 easing：`linear`、`ease-in`、`ease-out`、`ease-in-out` 和有限参数 spring preset。
- Spring preset 固定为 `calm|precise|snappy`，具体 damping、mass、stiffness 在注册表版本中锁定。
- 不允许项目传入贝塞尔表达式或 spring 任意物理参数。
- 所有计算只依赖当前帧、fps 和已验证输入。
- 布局不能依赖运行时字体回退、网络图片尺寸或 DOM 异步测量。
- 需要分布效果时使用固定种子；相同输入在不同渲染机器上应产生相同轨道和等价像素结果。

## 8. 编译错误

| Code | 条件 | 恢复 |
| --- | --- | --- |
| `MOTION_INPUT_STALE` | 任一输入 Hash 不匹配 | 重新编译 |
| `RECIPE_INCOMPATIBLE` | Scene、语义或时长不兼容 | 重新选择配方 |
| `ANCHOR_BINDING_INVALID` | slot 缺失或 anchor 不存在 | 修改绑定或配方 |
| `RECIPE_PARAMETERS_INVALID` | 参数越界、非有限或未知 | 恢复默认值 |
| `RECIPE_PHASE_INVALID` | 阶段越界、重叠或不完整 | 恢复目录阶段模板 |
| `CAMERA_BOUNDS_EXCEEDED` | 镜头变换越界 | 降低参数或换配方 |
| `TEXT_SAFE_AREA_VIOLATION` | 文字离开安全区 | 修改布局/配方，阻断预览 |
| `TRANSITION_CONTRACT_INVALID` | 相邻 anchor 不匹配 | 使用合法回退 |

## 9. 渲染验收

- 对同一 fixture 连续编译两次，规范化 JSON Hash 完全一致。
- 每个配方 fixture 可在 30fps 正确渲染，QA 帧存在且位于 Beat 内。
- 每个 Beat 有四个结构状态，且未声明 hold 的静止区间不超过 1.5 秒。
- 相邻 transition 没有闪烁、重复元素或音频重叠。
- 文字 safe area、字幕层、颜色对比和 1080p/0.5 scale 预览一致。
- DirectorSpec V1、无 DirectorSpec 和 `brand:*` Composition 的渲染结果不变。

