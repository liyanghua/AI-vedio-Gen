import {interpolate, useCurrentFrame} from 'remotion';
import type {ComponentType} from 'react';
import type {SceneSpec} from './schema';
import {enter, Label, Panel, SceneFrame, ValueText} from './primitives';
import {researchTheme} from './theme';
import {
  buildChartLayout,
  buildNetworkLayout,
  getCollectionLayout,
  getHeroTextLayout,
  getCalculationResultLayout,
  getProcessDescriptionLayout,
  getBeatItemOpacity,
  getVisibleChartCategoryLabels,
} from './layout';

export type SceneRendererProps = {scene: SceneSpec};
export type SceneRenderer = ComponentType<SceneRendererProps>;

const HookScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'hook') return null;
  const progress = enter(frame, 8);
  const textLayout = getHeroTextLayout(
    'hook',
    [...scene.data.keyMessage].length,
  );
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'flex', alignItems: 'center'}}>
        <div data-director-anchor="message" style={{maxWidth: 1450, borderLeft: `12px solid ${researchTheme.colors.brightBlue}`, paddingLeft: 52}}>
          {scene.data.eyebrow ? <Label>{scene.data.eyebrow}</Label> : null}
          <div style={{fontSize: textLayout.fontSize, lineHeight: textLayout.lineHeight, fontWeight: 780, marginTop: 24, opacity: progress, maxHeight: textLayout.fontSize * textLayout.lineHeight * textLayout.maxLines, overflow: 'hidden'}}>
            {scene.data.keyMessage}
          </div>
        </div>
      </div>
    </SceneFrame>
  );
};

const StatementScene: SceneRenderer = ({scene}) => {
  if (scene.kind !== 'statement') return null;
  const textLayout = getHeroTextLayout(
    'statement',
    [...scene.data.body].length,
  );
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <div data-director-anchor="message" style={{fontSize: textLayout.fontSize, lineHeight: textLayout.lineHeight, fontWeight: 700, maxWidth: 1450, maxHeight: textLayout.fontSize * textLayout.lineHeight * textLayout.maxLines, overflow: 'hidden', textAlign: 'center'}}>
          {scene.data.body}
          {scene.data.emphasis ? (
            <div style={{color: researchTheme.colors.brightBlue, fontSize: 42, marginTop: 34}}>{scene.data.emphasis}</div>
          ) : null}
        </div>
      </div>
    </SceneFrame>
  );
};

const ComparisonScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'comparison') return null;
  const sides = [scene.data.left, scene.data.right];
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32, alignItems: 'stretch'}}>
        {sides.map((side, index) => (
          <Panel key={side.label} anchor={index === 0 ? 'left' : 'right'} style={{padding: 38, opacity: getBeatItemOpacity({frame, index, enhanced: Boolean(scene.visualBeat)}), borderTop: `8px solid ${index === 0 ? researchTheme.colors.muted : researchTheme.colors.brightBlue}`}}><div>
            <div style={{fontSize: 34, fontWeight: 780, marginBottom: 28}}>{side.label}</div>
            {side.items.map((item) => (
              <div key={item} style={{fontSize: 30, lineHeight: 1.35, padding: '18px 0', borderTop: `1px solid ${researchTheme.colors.line}`}}>{item}</div>
            ))}
          </div></Panel>
        ))}
      </div>
    </SceneFrame>
  );
};

const CardsScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'cards') return null;
  const layout = getCollectionLayout('cards', scene.data.cards.length);
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'grid', gridTemplateColumns: `repeat(${layout.columns}, 1fr)`, gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`, gap: 24, alignContent: 'center', overflow: 'hidden'}}>
        {scene.data.cards.map((card, index) => (
          <Panel key={card.title} anchor={`card-${index + 1}`} style={{minHeight: 0, padding: 26, overflow: 'hidden', opacity: getBeatItemOpacity({frame, index, enhanced: Boolean(scene.visualBeat)})}}><div>
            {card.metric ? <div style={{fontSize: 42, color: researchTheme.colors.brightBlue, fontWeight: 800, marginBottom: 18}}>{card.metric}</div> : null}
            <div style={{fontSize: 30, fontWeight: 780, marginBottom: 14}}>{card.title}</div>
            <div style={{fontSize: 24, lineHeight: 1.45, color: researchTheme.colors.muted}}>{card.body}</div>
          </div></Panel>
        ))}
      </div>
    </SceneFrame>
  );
};

const NetworkScene: SceneRenderer = ({scene}) => {
  if (scene.kind !== 'network') return null;
  const layout = buildNetworkLayout(scene.data.nodes, scene.data.edges);
  return (
    <SceneFrame scene={scene}>
      <svg viewBox="0 0 1520 620" style={{width: '100%', height: '100%'}}>
        {layout.edges.map((edge) => (
          <g key={`${edge.from}-${edge.to}`}>
            <line x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} stroke={researchTheme.colors.line} strokeWidth={5} />
            {edge.label ? <text x={edge.labelX} y={edge.labelY} textAnchor="middle" fill={researchTheme.colors.muted} stroke={researchTheme.colors.surface} strokeWidth={8} paintOrder="stroke" fontSize={20} fontWeight={650}>{edge.label}</text> : null}
          </g>
        ))}
        {layout.nodes.map((node) => (
          <g key={node.id} data-director-anchor={node.id}>
            <circle cx={node.x} cy={node.y} r={76} fill={researchTheme.colors.white} stroke={researchTheme.colors.brightBlue} strokeWidth={5} />
            <text x={node.x} y={node.y - ((node.labelLines.length - 1) * 15)} textAnchor="middle" fill={researchTheme.colors.ink} fontSize={22} fontWeight={700}>
              {node.labelLines.map((line, index) => <tspan key={line} x={node.x} dy={index === 0 ? 0 : 30}>{line}</tspan>)}
            </text>
          </g>
        ))}
      </svg>
    </SceneFrame>
  );
};

const ChartScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'chart') return null;
  const layout = buildChartLayout(scene.data.series);
  const categoryLabels = getVisibleChartCategoryLabels(layout);
  const colors = [researchTheme.colors.brightBlue, researchTheme.colors.green, researchTheme.colors.amber, researchTheme.colors.muted];
  return (
    <SceneFrame scene={scene}>
      <Panel style={{height: '100%', padding: '30px 42px 36px'}}>
        {scene.data.yAxisLabel ? <Label>{scene.data.yAxisLabel}</Label> : null}
        <svg viewBox="0 0 1450 500" style={{width: '100%', height: 500, overflow: 'visible'}}>
          {[0, 1, 2, 3, 4].map((line) => <line key={line} x1={80} x2={1400} y1={70 + line * 95} y2={70 + line * 95} stroke={researchTheme.colors.line} strokeWidth={2} />)}
          {layout.series.map((series, seriesIndex) => {
            const points = series.points;
            const reveal = interpolate(frame, [10, 45], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
            return (
              <g key={series.name} opacity={reveal} data-director-anchor={`series-${seriesIndex + 1}`}>
                <polyline points={points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={colors[seriesIndex]} strokeWidth={7} />
                {points.map((point) => <g key={point.label}><circle cx={point.x} cy={point.y} r={9} fill={colors[seriesIndex]} /><text x={point.x} y={point.y - 18} textAnchor="middle" fill={colors[seriesIndex]} fontSize={18} fontWeight={650}>{new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 1}).format(point.value)}</text></g>)}
                <text x={110 + seriesIndex * 260} y={35} fill={colors[seriesIndex]} fontSize={23} fontWeight={700}>{series.name}</text>
              </g>
            );
          })}
          {categoryLabels.map((label) => <text key={`${label.seriesIndex}-${label.text}`} x={label.x} y={label.y} textAnchor="middle" fill={researchTheme.colors.muted} fontSize={16}>{label.text}</text>)}
        </svg>
      </Panel>
    </SceneFrame>
  );
};

const ProcessScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'process') return null;
  const layout = getCollectionLayout('process', scene.data.steps.length);
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'grid', gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`, gap: 18, alignItems: 'center', overflow: 'hidden'}}>
        {scene.data.steps.map((step, index) => {
          const descriptionLayout = getProcessDescriptionLayout(step.description);
          return (
          <Panel key={step.title} anchor={`step-${index + 1}`} style={{height: 260, padding: 24, overflow: 'hidden', opacity: getBeatItemOpacity({frame, index, enhanced: Boolean(scene.visualBeat)}), borderTop: `6px solid ${researchTheme.colors.brightBlue}`}}><div>
              <Label>{String(index + 1).padStart(2, '0')}</Label>
              <div style={{fontSize: 29, fontWeight: 780, marginTop: 20}}>{step.title}</div>
              <div style={{fontSize: descriptionLayout.fontSize, lineHeight: descriptionLayout.lineHeight, maxHeight: descriptionLayout.fontSize * descriptionLayout.lineHeight * descriptionLayout.maxLines, color: researchTheme.colors.muted, marginTop: 14, overflow: 'hidden'}}>{step.description}</div>
          </div></Panel>
          );
        })}
      </div>
    </SceneFrame>
  );
};

const LayersScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'layers') return null;
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'flex', flexDirection: 'column-reverse', justifyContent: 'center', gap: 14}}>
        {scene.data.layers.map((layer, index) => (
          <div key={layer.label} data-director-anchor={`layer-${index + 1}`} style={{marginInline: index * 65, padding: '21px 30px', opacity: getBeatItemOpacity({frame, index, enhanced: Boolean(scene.visualBeat)}), backgroundColor: index % 2 === 0 ? researchTheme.colors.paleBlue : researchTheme.colors.white, border: `2px solid ${researchTheme.colors.line}`, borderRadius: 5, display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
            <div style={{fontSize: 29, fontWeight: 780}}>{layer.label}</div>
            <div style={{fontSize: 23, color: researchTheme.colors.muted}}>{layer.detail}</div>
          </div>
        ))}
      </div>
    </SceneFrame>
  );
};

const CalculationScene: SceneRenderer = ({scene}) => {
  if (scene.kind !== 'calculation') return null;
  const resultLayout = getCalculationResultLayout(
    scene.data.result.value,
    scene.data.result.unit,
  );
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 28, alignItems: 'center'}}>
        <Panel anchor="inputs" style={{padding: 34}}><div>
          {scene.data.inputs.map((input) => (
            <div key={input.label} style={{display: 'flex', justifyContent: 'space-between', fontSize: 29, padding: '18px 0', borderBottom: `1px solid ${researchTheme.colors.line}`}}>
              <span>{input.label}</span><strong><ValueText value={input.value} unit={input.unit} /></strong>
            </div>
          ))}
          <div style={{fontSize: 24, color: researchTheme.colors.muted, marginTop: 24}}>{scene.data.formulaLabel}</div>
        </div></Panel>
        <Panel anchor="result" style={{padding: 42, borderColor: researchTheme.colors.brightBlue, textAlign: 'center'}}><div>
          <Label>{scene.data.result.label}</Label>
          <div style={{fontSize: resultLayout.fontSize, fontWeight: 820, color: researchTheme.colors.brightBlue, marginTop: 25, overflowWrap: 'anywhere'}}><ValueText value={scene.data.result.value} unit={scene.data.result.unit} /></div>
        </div></Panel>
      </div>
    </SceneFrame>
  );
};

const RoadmapScene: SceneRenderer = ({scene}) => {
  const frame = useCurrentFrame();
  if (scene.kind !== 'roadmap') return null;
  const layout = getCollectionLayout('roadmap', scene.data.milestones.length);
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'flex', alignItems: 'center'}}>
        <div style={{width: '100%', display: 'grid', gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`, gap: 12, borderTop: `6px solid ${researchTheme.colors.brightBlue}`, paddingTop: 28, overflow: 'hidden'}}>
          {scene.data.milestones.map((milestone, index) => (
            <div key={milestone.label} data-director-anchor={`milestone-${index + 1}`} style={{padding: '0 20px', opacity: getBeatItemOpacity({frame, index, enhanced: Boolean(scene.visualBeat)}), borderLeft: `2px solid ${researchTheme.colors.line}`}}>
              <Label>{String(index + 1).padStart(2, '0')}</Label>
              <div style={{fontSize: 27, fontWeight: 780, marginTop: 18}}>{milestone.label}</div>
              <div style={{fontSize: 21, color: researchTheme.colors.muted, lineHeight: 1.45, marginTop: 12}}>{milestone.description}</div>
            </div>
          ))}
        </div>
      </div>
    </SceneFrame>
  );
};

const ConclusionScene: SceneRenderer = ({scene}) => {
  if (scene.kind !== 'conclusion') return null;
  const textLayout = getHeroTextLayout(
    'conclusion',
    [...scene.data.summary].length,
  );
  return (
    <SceneFrame scene={scene}>
      <div style={{height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center'}}>
        <div data-director-anchor="message" style={{maxWidth: 1420}}>
          <div style={{fontSize: textLayout.fontSize, lineHeight: textLayout.lineHeight, fontWeight: 780, maxHeight: textLayout.fontSize * textLayout.lineHeight * textLayout.maxLines, overflow: 'hidden'}}>{scene.data.summary}</div>
          {scene.data.cta ? <div style={{display: 'inline-block', marginTop: 45, padding: '18px 30px', borderTop: `4px solid ${researchTheme.colors.brightBlue}`, color: researchTheme.colors.blue, fontSize: 30, fontWeight: 750}}>{scene.data.cta}</div> : null}
        </div>
      </div>
    </SceneFrame>
  );
};

export const sceneRegistry = {
  hook: HookScene,
  statement: StatementScene,
  comparison: ComparisonScene,
  cards: CardsScene,
  network: NetworkScene,
  chart: ChartScene,
  process: ProcessScene,
  layers: LayersScene,
  calculation: CalculationScene,
  roadmap: RoadmapScene,
  conclusion: ConclusionScene,
} satisfies Record<SceneSpec['kind'], SceneRenderer>;
