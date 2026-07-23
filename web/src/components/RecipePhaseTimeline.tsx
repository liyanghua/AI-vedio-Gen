import type {RecipeBinding} from '../../../src/ResearchVideo/recipes/contracts';

type Phases = {anticipation: number; action: number; settle: number; hold: number};

interface RecipePhaseTimelineProps {
  phases: Phases;
  overrides?: RecipeBinding['phaseOverrides'];
  onChange: (overrides: NonNullable<RecipeBinding['phaseOverrides']>) => void;
}

const labels = {anticipation: '预备', action: '动作', settle: '收束', hold: '停留'} as const;

export const RecipePhaseTimeline = ({phases, overrides, onChange}: RecipePhaseTimelineProps) => {
  const anticipationEnd = overrides?.anticipation?.endRatio ?? phases.anticipation;
  const actionEnd = overrides?.action?.endRatio ?? phases.anticipation + phases.action;
  const settleEnd = overrides?.settle?.endRatio ?? 1 - phases.hold;
  const ranges = {
    anticipation: overrides?.anticipation ?? {startRatio: 0, endRatio: anticipationEnd},
    action: overrides?.action ?? {startRatio: anticipationEnd, endRatio: actionEnd},
    settle: overrides?.settle ?? {startRatio: actionEnd, endRatio: settleEnd},
    hold: overrides?.hold ?? {startRatio: settleEnd, endRatio: 1},
  };
  return <section className="recipe-phase-timeline">
    <h3>四阶段时间线</h3>
    <div className="recipe-phase-track">{Object.entries(ranges).map(([phase, range]) => <span key={phase} className={`phase-${phase}`} style={{width: `${(range.endRatio - range.startRatio) * 100}%`}}>{labels[phase as keyof typeof labels]}</span>)}</div>
    <label>动作结束<input aria-label="动作阶段结束比例" type="range" min={Math.max(0.25, anticipationEnd + 0.1)} max={Math.min(0.75, settleEnd - 0.08)} step="0.01" value={actionEnd} onChange={(event) => {
      const next = Number(event.target.value);
      onChange({anticipation: ranges.anticipation, action: {...ranges.action, endRatio: next}, settle: {...ranges.settle, startRatio: next}, hold: ranges.hold});
    }}/><output>{Math.round(actionEnd * 100)}%</output></label>
  </section>;
};
