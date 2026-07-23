import {describe, expect, it} from 'vitest';
import {
  RESOURCE_DECISIONS,
  RESOURCE_NETWORK_LAYOUT,
  RESOURCE_NODES,
  getActiveResourceDecision,
} from './ResourceNetwork';

describe('RESOURCE_NODES', () => {
  it('places the approved six operating resources around the decision center', () => {
    expect(RESOURCE_NODES.map((node) => node.label)).toEqual([
      '商品',
      '价格',
      '内容',
      '获客',
      '客户经营',
      '库存与现金',
    ]);
    expect(new Set(RESOURCE_NODES.map((node) => node.angle)).size).toBe(6);
  });

  it('fits the network and decision list inside the 1920x1080 brand safe area', () => {
    const safeWidth = 1920 - 96 * 2;
    const safeHeight = 1080 - 72 - 112;

    expect(
      RESOURCE_NETWORK_LAYOUT.networkWidth +
        RESOURCE_NETWORK_LAYOUT.panelWidth +
        RESOURCE_NETWORK_LAYOUT.gap,
    ).toBeLessThanOrEqual(safeWidth);
    expect(RESOURCE_NETWORK_LAYOUT.networkHeight).toBeLessThanOrEqual(
      safeHeight,
    );
  });
});

describe('RESOURCE_DECISIONS', () => {
  it('keeps all four native decision labels and reserves risk tone for STOP', () => {
    expect(RESOURCE_DECISIONS.map((decision) => decision.state)).toEqual([
      'EXPAND',
      'TEST',
      'HOLD',
      'STOP',
    ]);
    expect(
      RESOURCE_DECISIONS.filter((decision) => decision.tone === 'risk').map(
        (decision) => decision.state,
      ),
    ).toEqual(['STOP']);
  });

  it('advances through decisions and reserves the final segment for STOP', () => {
    expect(getActiveResourceDecision(209, 600)).toBeNull();
    expect(getActiveResourceDecision(210, 600)?.state).toBe('EXPAND');
    expect(getActiveResourceDecision(330, 600)?.state).toBe('TEST');
    expect(getActiveResourceDecision(450, 600)?.state).toBe('HOLD');
    expect(getActiveResourceDecision(569, 600)?.state).toBe('HOLD');
    expect(getActiveResourceDecision(570, 600)?.state).toBe('STOP');
    expect(getActiveResourceDecision(599, 600)?.state).toBe('STOP');
  });

  it('scales the decision beats with an extended scene', () => {
    expect(getActiveResourceDecision(419, 1200)).toBeNull();
    expect(getActiveResourceDecision(420, 1200)?.state).toBe('EXPAND');
    expect(getActiveResourceDecision(1139, 1200)?.state).toBe('HOLD');
    expect(getActiveResourceDecision(1140, 1200)?.state).toBe('STOP');
  });
});
