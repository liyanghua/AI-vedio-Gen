type CollectionKind = 'cards' | 'process' | 'roadmap';
type HeroKind = 'hook' | 'statement' | 'conclusion';

export const getBeatItemOpacity = ({frame, index, enhanced}: {frame: number; index: number; enhanced: boolean}) => {
  if (!enhanced) return 1;
  const start = 8 + index * 18;
  return Math.max(0, Math.min(1, (frame - start) / 10));
};

export const getSceneImageLayout = (strategy?: 'infographic' | 'generated-image' | 'source-image') =>
  strategy === 'generated-image' || strategy === 'source-image'
    ? {top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', opacity: 1, borderRadius: 0} as const
    : {top: 125, right: 92, width: 420, height: 236, opacity: 0.18, borderRadius: 6} as const;

export const getSceneTitleLayout = (title: string) => {
  const length = [...title].length;
  const fontSize = length <= 24 ? 58 : length <= 36 ? 50 : 44;
  return {fontSize, lineHeight: 1.25, maxLines: 2} as const;
};

export const getHeroTextLayout = (kind: HeroKind, length: number) => {
  const fontSize =
    kind === 'hook'
      ? length <= 36
        ? 86
        : length <= 54
          ? 70
          : 58
      : length <= 60
        ? 66
        : length <= 100
          ? 54
          : 44;
  const maxLines = kind === 'hook' ? 5 : 7;
  return {fontSize, lineHeight: 1.3, maxLines} as const;
};

export const getCollectionLayout = (kind: CollectionKind, count: number) => {
  if (kind === 'cards') {
    return {columns: Math.min(3, count), rows: Math.ceil(count / 3)};
  }
  return {columns: count, rows: 1};
};

const CLAIM_REFERENCE_MAX_LENGTH = 52;

export const formatClaimReferences = (claimIds: readonly string[]) => {
  const joined = claimIds.join(' · ');
  if ([...joined].length <= CLAIM_REFERENCE_MAX_LENGTH) return joined;
  const remaining = Math.max(0, claimIds.length - 1);
  const suffix = remaining > 0 ? `… +${remaining}` : '…';
  const available = CLAIM_REFERENCE_MAX_LENGTH - [...suffix].length;
  return `${[...(claimIds[0] ?? '')].slice(0, available).join('')}${suffix}`;
};

export const splitNetworkLabel = (label: string) => {
  const characters = [...label];
  if (characters.length <= 6) return [label];
  return [characters.slice(0, 6).join(''), characters.slice(6, 12).join('')];
};

export const getCalculationResultLayout = (value: number, unit = '') => {
  const formattedLength = [...new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 2,
  }).format(value), ...unit].length;
  return {fontSize: formattedLength <= 10 ? 68 : formattedLength <= 16 ? 56 : 44};
};

export const getProcessDescriptionLayout = (description: string) => {
  const length = [...description].length;
  const fontSize = length <= 30 ? 22 : length <= 48 ? 19 : 17;
  return {fontSize, lineHeight: 1.35, maxLines: 6};
};

type NetworkNode = {id: string; label: string};
type NetworkEdge = {from: string; to: string; label?: string};

export const buildNetworkLayout = (
  nodes: readonly NetworkNode[],
  edges: readonly NetworkEdge[],
) => {
  const positions = nodes.map((node, index) => {
    const angle = (index / nodes.length) * Math.PI * 2 - Math.PI / 2;
    return {
      id: node.id,
      label: node.label,
      labelLines: splitNetworkLabel(node.label),
      x: 760 + Math.cos(angle) * 500,
      y: 310 + Math.sin(angle) * 230,
    };
  });
  const byId = new Map(positions.map((position) => [position.id, position]));
  return {
    nodes: positions,
    edges: edges.flatMap((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return [];
      return [
        {
          ...edge,
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          labelX: (from.x + to.x) / 2,
          labelY: (from.y + to.y) / 2 - 10,
        },
      ];
    }),
  };
};

type ChartSeries = {
  name: string;
  points: readonly {label: string; value: number}[];
};

const safeValue = (value: number) =>
  Number.isFinite(value) ? Math.max(-1e15, Math.min(1e15, value)) : 0;

export const buildChartLayout = (series: readonly ChartSeries[]) => {
  const safeSeries = series.map((item) => ({
    ...item,
    points: item.points.map((point) => ({
      ...point,
      value: safeValue(point.value),
    })),
  }));
  const values = safeSeries.flatMap((item) =>
    item.points.map((point) => point.value),
  );
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = Math.max(1, max - min);
  return {
    min,
    max,
    series: safeSeries.map((item) => ({
      name: item.name,
      points: item.points.map((point, pointIndex) => ({
        ...point,
        x:
          100 +
          (pointIndex / Math.max(1, item.points.length - 1)) * 1260,
        y: 420 - ((point.value - min) / range) * 320,
      })),
    })),
  };
};

export const getVisibleChartCategoryLabels = (
  layout: ReturnType<typeof buildChartLayout>,
) =>
  layout.series.flatMap((series, seriesIndex) =>
    series.points.map((point) => ({
      text: point.label,
      x: point.x,
      y: 478 - seriesIndex * 22,
      seriesIndex,
    })),
  );
