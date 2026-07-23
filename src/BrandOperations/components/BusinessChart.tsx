import {interpolate} from 'remotion';
import {resolveSceneCue, scaleFrameToReference} from '../cues';
import {
  OBJECTIVE_METRICS,
  OBJECTIVE_REFERENCE_DURATION,
  objectiveSceneData,
  type ObjectiveMetricData,
} from '../sceneData';
import {brandOperationsTheme} from '../theme';

export const BUSINESS_CHART_LAYOUT = {
  width: 1660,
  height: 560,
  plotWidth: 1450,
  plotHeight: 430,
} as const;

export const BUSINESS_SERIES_STYLES = {
  gmv: {dash: '', marker: 'circle', labelOffsetY: 0},
  profit: {dash: '', marker: 'circle', labelOffsetY: 0},
  'customer-quality': {dash: '14 10', marker: 'square', labelOffsetY: -25},
  'cash-safety': {dash: '3 10', marker: 'diamond', labelOffsetY: 20},
} as const;

export type ObjectivePhase = 'divergence' | 'formula' | 'counterfactual';

export const getObjectivePhase = (
  frame: number,
  durationInFrames = OBJECTIVE_REFERENCE_DURATION,
): ObjectivePhase => {
  if (
    frame >=
    resolveSceneCue(objectiveSceneData.cues.counterfactual, durationInFrames)
  ) {
    return 'counterfactual';
  }
  if (
    frame >= resolveSceneCue(objectiveSceneData.cues.formula, durationInFrames)
  ) {
    return 'formula';
  }
  return 'divergence';
};

type BusinessChartProps = {
  frame: number;
  durationInFrames: number;
  accentColor: string;
  riskColor: string;
};

export const BusinessChart = ({
  frame,
  durationInFrames,
  accentColor,
  riskColor,
}: BusinessChartProps) => {
  const designFrame = scaleFrameToReference(
    frame,
    durationInFrames,
    OBJECTIVE_REFERENCE_DURATION,
  );
  const drawProgress = interpolate(designFrame, [35, 220], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const plotX = 130;
  const plotY = 45;
  const colorFor = (metric: ObjectiveMetricData) =>
    metric.tone === 'risk' ? riskColor : accentColor;
  return <div style={{width: BUSINESS_CHART_LAYOUT.width, height: BUSINESS_CHART_LAYOUT.height, backgroundColor: brandOperationsTheme.colors.white, border: `2px solid ${brandOperationsTheme.colors.line}`, borderRadius: 6}}>
    <svg width={BUSINESS_CHART_LAYOUT.width} height={BUSINESS_CHART_LAYOUT.height}>
      {OBJECTIVE_METRICS.map((metric, index) => <g key={`legend-${metric.id}`} transform={`translate(${150 + index * 360} 28)`}><line x1={0} x2={54} y1={0} y2={0} stroke={colorFor(metric)} strokeWidth={6} strokeDasharray={BUSINESS_SERIES_STYLES[metric.id].dash}/><circle cx={27} cy={0} r={6} fill={colorFor(metric)}/><text x={70} y={7} fill={brandOperationsTheme.colors.ink} fontSize={20} fontWeight={750}>{metric.label}</text></g>)}
      {[0, 25, 50, 75, 100].map((tick) => <line key={tick} x1={plotX} x2={plotX + BUSINESS_CHART_LAYOUT.plotWidth} y1={plotY + BUSINESS_CHART_LAYOUT.plotHeight * (1 - tick / 100)} y2={plotY + BUSINESS_CHART_LAYOUT.plotHeight * (1 - tick / 100)} stroke={brandOperationsTheme.colors.line} strokeWidth={2}/>) }
      {OBJECTIVE_METRICS.map((metric) => {
        const visibleCount = Math.max(1, Math.ceil(drawProgress * metric.values.length));
        const points = metric.values.slice(0, visibleCount).map((value, index) => `${plotX + index * BUSINESS_CHART_LAYOUT.plotWidth / (metric.values.length - 1)},${plotY + BUSINESS_CHART_LAYOUT.plotHeight * (1 - value / 100)}`).join(' ');
        const style = BUSINESS_SERIES_STYLES[metric.id];
        const endX = plotX + BUSINESS_CHART_LAYOUT.plotWidth;
        const endY = plotY + BUSINESS_CHART_LAYOUT.plotHeight * (1 - (metric.values.at(-1) ?? 0) / 100);
        return <g key={metric.id}><polyline points={points} fill="none" stroke={colorFor(metric)} strokeWidth={metric.id === 'gmv' ? 9 : 6} strokeDasharray={style.dash} strokeLinecap="round" strokeLinejoin="round"/>{style.marker === 'square' ? <rect x={endX - 8} y={endY - 8} width={16} height={16} fill={colorFor(metric)}/> : style.marker === 'diamond' ? <polygon points={`${endX},${endY - 10} ${endX + 10},${endY} ${endX},${endY + 10} ${endX - 10},${endY}`} fill={colorFor(metric)}/> : <circle cx={endX} cy={endY} r={8} fill={colorFor(metric)}/>}<line x1={endX} y1={endY} x2={endX - 70} y2={endY + style.labelOffsetY} stroke={colorFor(metric)} strokeWidth={2}/><text x={endX - 80} y={endY + style.labelOffsetY + 7} textAnchor="end" fill={colorFor(metric)} fontSize={22} fontWeight={800}>{metric.label}</text></g>;
      })}
    </svg>
  </div>;
};
