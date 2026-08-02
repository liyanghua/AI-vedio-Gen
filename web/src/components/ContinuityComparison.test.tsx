// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {cleanup, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";
import {ContinuityComparison} from "./ContinuityComparison";

describe("ContinuityComparison", () => {
  afterEach(cleanup);
  it("explains the current sequence gains and keeps the automatic gate distinct from approval", () => {
    render(<ContinuityComparison current={{hasSequencePlan: true, actCount: 3, boundaryCount: 13, coveredBoundaryCount: 13, hardCutCount: 8, maxConsecutiveHardCuts: 2, lineCarryCount: 1, sharedElementCount: 4, soundKinds: ["tick", "whoosh"]}} baseline={{hasSequencePlan: false, actCount: 0, boundaryCount: 0, coveredBoundaryCount: 0, hardCutCount: 0, maxConsecutiveHardCuts: 0, lineCarryCount: 0, sharedElementCount: 0, soundKinds: []}} baselineLabel="上一版" />);
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("3 个叙事段");
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("13 / 13 个边界有视觉接力");
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("尚无基线");
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("自动门禁通过不等于人工审片通过");
  });

  it("describes fewer hard cuts than a real baseline as an improvement", () => {
    const current = {hasSequencePlan: true, actCount: 3, boundaryCount: 13, coveredBoundaryCount: 13, hardCutCount: 8, maxConsecutiveHardCuts: 2, lineCarryCount: 1, sharedElementCount: 4, soundKinds: ["tick"]};
    render(<ContinuityComparison current={current} baseline={{...current, hardCutCount: 10, maxConsecutiveHardCuts: 3}} baselineLabel="r11"/>);
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("改善 2");
    expect(screen.getByRole("region", {name: "连续性改进"})).toHaveTextContent("当前版本与r11的结构化对比");
  });
});
