import {describe, expect, it} from 'vitest';
import {
  buildChartLayout,
  buildNetworkLayout,
  formatClaimReferences,
  getCollectionLayout,
  getHeroTextLayout,
  getSceneTitleLayout,
  getVisibleChartCategoryLabels,
  splitNetworkLabel,
  getCalculationResultLayout,
  getProcessDescriptionLayout,
  getBeatItemOpacity,
  getSceneImageLayout,
} from './layout';
import {researchTextLimits} from './schema';

describe('ResearchVideo layout helpers', () => {
  it('reveals beat items progressively while legacy scenes remain visible', () => {
    expect(getBeatItemOpacity({frame: 10, index: 1, enhanced: true})).toBe(0);
    expect(getBeatItemOpacity({frame: 40, index: 1, enhanced: true})).toBe(1);
    expect(getBeatItemOpacity({frame: 0, index: 5, enhanced: false})).toBe(1);
  });

  it('uses generated images as full-bleed beat visuals instead of faint decoration', () => {
    expect(getSceneImageLayout('generated-image')).toMatchObject({top: 0, left: 0, right: 0, bottom: 0, opacity: 1});
    expect(getSceneImageLayout(undefined)).toMatchObject({top: 125, right: 92, width: 420, opacity: 0.18});
  });
  it('keeps maximum scene titles inside a deterministic two-line region', () => {
    const layout = getSceneTitleLayout(
      '研'.repeat(researchTextLimits.sceneTitle),
    );
    expect(layout.maxLines).toBe(2);
    expect(layout.fontSize * layout.lineHeight * layout.maxLines).toBeLessThanOrEqual(
      112,
    );
    expect(getSceneTitleLayout('短标题').fontSize).toBeGreaterThan(
      layout.fontSize,
    );
  });

  it('uses bounded grids at maximum card, process, and roadmap counts', () => {
    expect(getCollectionLayout('cards', 6)).toEqual({columns: 3, rows: 2});
    expect(getCollectionLayout('process', 5)).toEqual({columns: 5, rows: 1});
    expect(getCollectionLayout('roadmap', 5)).toEqual({columns: 5, rows: 1});
  });

  it('sizes maximum hook, statement, and conclusion copy into bounded regions', () => {
    for (const [kind, length] of [
      ['hook', researchTextLimits.hookKeyMessage],
      ['statement', researchTextLimits.statementBody],
      ['conclusion', researchTextLimits.conclusionSummary],
    ] as const) {
      const layout = getHeroTextLayout(kind, length);
      expect(layout.fontSize * layout.lineHeight * layout.maxLines).toBeLessThanOrEqual(
        430,
      );
    }
  });

  it('splits maximum network labels into at most two readable lines', () => {
    const label = '研究网络节点需要换行显示';
    const lines = splitNetworkLabel(label);
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => [...line].length <= 6)).toBe(true);
    expect(lines.join('')).toBe(label);
  });

  it('fits maximum calculation values and process descriptions', () => {
    expect(getCalculationResultLayout(1e15, '万元').fontSize).toBeLessThanOrEqual(56);
    const process = getProcessDescriptionLayout(
      '研'.repeat(researchTextLimits.processDescription),
    );
    expect(process.fontSize * process.lineHeight * process.maxLines).toBeLessThanOrEqual(150);
  });

  it('carries network edge labels into render geometry', () => {
    const layout = buildNetworkLayout(
      [
        {id: 'a', label: '研究输入节点'},
        {id: 'b', label: '研究输出节点'},
      ],
      [{from: 'a', to: 'b', label: '驱动关系'}],
    );
    expect(layout.edges[0]).toMatchObject({label: '驱动关系'});
    expect(layout.nodes[0]!.labelLines.join('')).toBe('研究输入节点');
  });

  it('carries chart category labels into finite render geometry', () => {
    const layout = buildChartLayout([
      {
        name: '趋势',
        points: [
          {label: '第一期', value: -100},
          {label: '第二期', value: 200},
        ],
      },
    ]);
    expect(layout.series[0]!.points.map((point) => point.label)).toEqual([
      '第一期',
      '第二期',
    ]);
    expect(
      layout.series[0]!.points.every(
        (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
      ),
    ).toBe(true);
  });

  it('keeps independent category labels from every chart series visible', () => {
    const layout = buildChartLayout([
      {
        name: '收入',
        points: [
          {label: '收入一期', value: 10},
          {label: '收入二期', value: 20},
        ],
      },
      {
        name: '利润',
        points: [
          {label: '利润一期', value: 2},
          {label: '利润二期', value: 5},
        ],
      },
    ]);
    expect(
      getVisibleChartCategoryLabels(layout).map((label) => label.text),
    ).toEqual(['收入一期', '收入二期', '利润一期', '利润二期']);
  });

  it('bounds long claim references for the fixed header region', () => {
    const formatted = formatClaimReferences([
      'claim-with-a-very-long-identifier-aaaaaaaaaaaaaaaaaaaaaaaa',
      'claim-with-a-very-long-identifier-bbbbbbbbbbbbbbbbbbbbbbbb',
      'claim-three',
      'claim-four',
    ]);
    expect([...formatted].length).toBeLessThanOrEqual(52);
    expect(formatted).toContain('+3');
  });
});
