import {describe, expect, it} from "vitest";
import {
  continuityBoundaryPresentation,
  continuitySummary,
  compareContinuitySummaries,
  imageModelDisplayName,
} from "./continuity-presentation";

const boundary = {
  id: "boundary-01",
  fromBeatId: "b01",
  toBeatId: "b02",
  semanticRelation: "cause-effect" as const,
  carriedAnchors: ["title", "card-1"],
  cameraDirection: "left-to-right" as const,
  colorCarry: "signal" as const,
  shapeCarry: "line" as const,
  visualCarryChannels: ["anchor", "line", "color"] as const,
  transition: {type: "line-carry" as const, durationSeconds: 0.5, direction: "right" as const, lineWidth: 4},
  soundBridge: {kind: "whoosh" as const, durationSeconds: 0.6, gainDb: -24},
  actBoundary: false,
};

describe("continuity presentation", () => {
  it("translates a technical boundary into an actionable business explanation", () => {
    expect(continuityBoundaryPresentation(boundary, "发现问题", "进入方案")).toEqual(expect.objectContaining({
      relation: "因果推进",
      transition: "线索延续",
      carry: ["核心元素接力", "线条引导", "色彩信号延续"],
      explanation: "上一段发现问题的结论沿着线条进入进入方案，帮助观众理解因果推进。",
      reviewCheck: "检查线条是否从上一段自然进入下一段，且没有突然消失。",
    }));
  });

  it("summarizes continuity gates without relying on hardcoded revision labels", () => {
    const current = continuitySummary({acts: [{}, {}, {}], boundaries: [boundary, {...boundary, id: "boundary-02", transition: {type: "cut" as const, durationSeconds: 0}}]});
    expect(current).toMatchObject({actCount: 3, boundaryCount: 2, coveredBoundaryCount: 2, hardCutCount: 1, lineCarryCount: 1, sharedElementCount: 0, maxConsecutiveHardCuts: 1});
    expect(compareContinuitySummaries(current, {...current, hardCutCount: 2, maxConsecutiveHardCuts: 2})).toEqual(expect.objectContaining({hardCuts: 1, maxConsecutiveHardCuts: 1}));
  });

  it("keeps model picker labels short while retaining the full ID for details", () => {
    expect(imageModelDisplayName("bytedance-seed/seedream-4.5")).toBe("Seedream 4.5");
    expect(imageModelDisplayName("google/gemini-3.1-flash-lite-image")).toBe("Gemini 3.1 Flash Lite");
    expect(imageModelDisplayName("vendor/custom-model")).toBe("custom-model");
  });
});
