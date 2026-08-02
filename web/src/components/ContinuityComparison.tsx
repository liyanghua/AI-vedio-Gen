import type {ContinuitySummary} from "../continuity-presentation";
import {compareContinuitySummaries} from "../continuity-presentation";

const deltaText = (value: number | null) => {
  if (value === null) return "尚无基线";
  if (value === 0) return "与基线持平";
  return `${value > 0 ? "改善" : "变化"} ${Math.abs(value)}`;
};

export const ContinuityComparison = ({current, baseline, baselineLabel = "上一版"}: {current: ContinuitySummary; baseline?: ContinuitySummary | null; baselineLabel?: string}) => {
  const comparableBaseline = baseline?.hasSequencePlan ? baseline : null;
  const delta = compareContinuitySummaries(current, comparableBaseline);
  return <section className="continuity-comparison" role="region" aria-label="连续性改进">
    <header><div><h2>连续性改进</h2><p>{comparableBaseline ? `当前版本与${baselineLabel}的结构化对比` : "当前版本的结构化连续性摘要"}</p></div><span className="continuity-gate-note">自动门禁通过不等于人工审片通过</span></header>
    <div className="continuity-summary-grid">
      <div><strong>{current.actCount} 个叙事段</strong><small>把全片组织成连续的三段叙事</small></div>
      <div><strong>{current.coveredBoundaryCount} / {current.boundaryCount} 个边界有视觉接力</strong><small>{deltaText(delta.carriedBoundaries)} · 每次切换都有承接理由</small></div>
      <div><strong>{current.hardCutCount} 次硬切</strong><small>{deltaText(delta.hardCuts)} · 最长连续 {current.maxConsecutiveHardCuts} 次</small></div>
      <div><strong>{current.sharedElementCount} 次共享元素接力</strong><small>{deltaText(delta.sharedElements)} · 线索延续 {current.lineCarryCount} 次</small></div>
    </div>
    <details className="continuity-technical-details"><summary>查看技术指标</summary><p>声音词汇：{current.soundKinds.join(" / ") || "未设置"}</p><p>基线：{comparableBaseline ? `${comparableBaseline.boundaryCount} 个边界、${comparableBaseline.hardCutCount} 次硬切` : "未加载"}</p></details>
  </section>;
};
