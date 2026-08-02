import type {SequenceContinuityPlan} from "../../src/ResearchVideo/continuity";

type Boundary = SequenceContinuityPlan["boundaries"][number];
type BoundaryLike = Omit<Boundary, "visualCarryChannels"> & {
  visualCarryChannels: readonly Boundary["visualCarryChannels"][number][];
};

const relationLabels: Record<Boundary["semanticRelation"], string> = {
  elaboration: "继续解释",
  contrast: "对比转折",
  "cause-effect": "因果推进",
  progression: "进入下一阶段",
  resolution: "结论收束",
};

const transitionLabels: Record<Boundary["transition"]["type"], string> = {
  cut: "节奏硬切",
  "line-carry": "线索延续",
  "shared-element-match": "共享元素接力",
};

const carryLabels: Record<Boundary["visualCarryChannels"][number], string> = {
  anchor: "核心元素接力",
  color: "色彩信号延续",
  shape: "图形形态延续",
  line: "线条引导",
  camera: "镜头方向接力",
};

const cameraLabels: Record<Boundary["cameraDirection"], string> = {
  static: "保持稳定",
  "left-to-right": "从左向右推进",
  "right-to-left": "从右向左推进",
  "push-in": "镜头推进",
  "pull-back": "镜头拉远",
};

const colorLabels: Record<Boundary["colorCarry"], string> = {
  signal: "主信号色",
  positive: "正向状态色",
  negative: "风险状态色",
  none: "不延续色彩",
};

const shapeLabels: Record<Boundary["shapeCarry"], string> = {
  line: "线条",
  card: "卡片",
  node: "节点",
  frame: "框架",
  none: "无固定图形",
};

const soundLabels: Record<Boundary["soundBridge"]["kind"], string> = {
  tick: "节点提示",
  whoosh: "推进过渡",
  impact: "重点落点",
  riser: "段落升级",
};

export interface ContinuityBoundaryPresentation {
  relation: string;
  transition: string;
  carry: string[];
  camera: string;
  color: string;
  shape: string;
  sound: string;
  explanation: string;
  reviewCheck: string;
}

export const continuityBoundaryPresentation = (
  boundary: BoundaryLike,
  fromTitle: string,
  toTitle: string,
): ContinuityBoundaryPresentation => ({
  relation: relationLabels[boundary.semanticRelation],
  transition: transitionLabels[boundary.transition.type],
  carry: boundary.visualCarryChannels.map((channel) => carryLabels[channel]),
  camera: cameraLabels[boundary.cameraDirection],
  color: colorLabels[boundary.colorCarry],
  shape: shapeLabels[boundary.shapeCarry],
  sound: soundLabels[boundary.soundBridge.kind],
  explanation: `上一段${fromTitle}的结论沿着${boundary.shapeCarry === "line" ? "线条" : "视觉元素"}进入${toTitle}，帮助观众理解${relationLabels[boundary.semanticRelation]}。`,
  reviewCheck: boundary.transition.type === "cut"
    ? "检查硬切是否有明确的节奏理由，并确认颜色、构图或声音至少保留一项接力。"
    : `检查${boundary.transition.type === "line-carry" ? "线条" : "共享元素"}是否从上一段自然进入下一段，且没有突然消失。`,
});

export interface ContinuitySummary {
  hasSequencePlan: boolean;
  actCount: number;
  boundaryCount: number;
  coveredBoundaryCount: number;
  hardCutCount: number;
  maxConsecutiveHardCuts: number;
  lineCarryCount: number;
  sharedElementCount: number;
  soundKinds: string[];
}

export const continuitySummary = (plan: {acts: readonly unknown[]; boundaries: readonly BoundaryLike[]} | null | undefined): ContinuitySummary => {
  if (!plan) return {hasSequencePlan: false, actCount: 0, boundaryCount: 0, coveredBoundaryCount: 0, hardCutCount: 0, maxConsecutiveHardCuts: 0, lineCarryCount: 0, sharedElementCount: 0, soundKinds: []};
  let hardCutRun = 0;
  let maxConsecutiveHardCuts = 0;
  let hardCutCount = 0;
  for (const boundary of plan.boundaries) {
    if (boundary.transition.type === "cut") {
      hardCutCount += 1;
      hardCutRun += 1;
      maxConsecutiveHardCuts = Math.max(maxConsecutiveHardCuts, hardCutRun);
    } else hardCutRun = 0;
  }
  return {
    hasSequencePlan: true,
    actCount: plan.acts.length,
    boundaryCount: plan.boundaries.length,
    coveredBoundaryCount: plan.boundaries.filter((boundary) => boundary.visualCarryChannels.length > 0).length,
    hardCutCount,
    maxConsecutiveHardCuts,
    lineCarryCount: plan.boundaries.filter((boundary) => boundary.transition.type === "line-carry").length,
    sharedElementCount: plan.boundaries.filter((boundary) => boundary.transition.type === "shared-element-match").length,
    soundKinds: [...new Set(plan.boundaries.map((boundary) => boundary.soundBridge.kind))],
  };
};

export const compareContinuitySummaries = (current: ContinuitySummary, baseline: ContinuitySummary | null | undefined) => ({
  hardCuts: baseline ? baseline.hardCutCount - current.hardCutCount : null,
  maxConsecutiveHardCuts: baseline ? baseline.maxConsecutiveHardCuts - current.maxConsecutiveHardCuts : null,
  carriedBoundaries: baseline ? current.coveredBoundaryCount - baseline.coveredBoundaryCount : null,
  sharedElements: baseline ? current.sharedElementCount - baseline.sharedElementCount : null,
  lineCarries: baseline ? current.lineCarryCount - baseline.lineCarryCount : null,
});

export const imageModelDisplayName = (modelId: string): string => {
  const known: Record<string, string> = {
    "google/gemini-3.1-flash-lite-image": "Gemini 3.1 Flash Lite",
    "bytedance-seed/seedream-4.5": "Seedream 4.5",
    "openai/gpt-image-2": "GPT Image 2",
  };
  if (known[modelId]) return known[modelId];
  const [, ...rest] = modelId.split("/");
  return rest.join("/") || modelId;
};
