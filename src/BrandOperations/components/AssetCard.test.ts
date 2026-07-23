import {describe, expect, it} from 'vitest';
import {ASSET_GRID_LAYOUT, getVisibleOperatingAssets} from './AssetCard';
import {OPERATING_ASSETS, assetsSceneData} from '../sceneData';
import {brandOperationsTheme} from '../theme';

describe('operating asset data', () => {
  it('defines the approved six assets and keeps channel outside the asset set', () => {
    expect(OPERATING_ASSETS.map((asset) => asset.label)).toEqual([
      '商品',
      '价格',
      '内容',
      '客户',
      '经营资本',
      '组织学习',
    ]);
    expect(OPERATING_ASSETS.some((asset) => asset.label === '渠道')).toBe(false);
    expect(assetsSceneData.channel.label).toBe('渠道');
    expect(assetsSceneData.channel.role).toContain('外圈');
  });

  it('reserves orange for risk instead of normal asset states', () => {
    expect(OPERATING_ASSETS.map((asset) => asset.color)).not.toContain(
      brandOperationsTheme.colors.risk,
    );
    expect(OPERATING_ASSETS.map((asset) => asset.color)).not.toContain(
      brandOperationsTheme.colors.positive,
    );
  });

  it('fits the six-card grid and channel rail inside the brand safe area', () => {
    const safeWidth = 1920 - brandOperationsTheme.safeArea.horizontal * 2;
    const safeHeight =
      1080 -
      brandOperationsTheme.safeArea.top -
      brandOperationsTheme.safeArea.bottom;

    expect(
      ASSET_GRID_LAYOUT.gridWidth +
        ASSET_GRID_LAYOUT.channelWidth +
        ASSET_GRID_LAYOUT.gap,
    ).toBeLessThanOrEqual(safeWidth);
    expect(ASSET_GRID_LAYOUT.gridHeight).toBeLessThanOrEqual(safeHeight);
  });

  it('scales asset reveal beats with an extended scene', () => {
    expect(getVisibleOperatingAssets(44, 750)).toHaveLength(0);
    expect(getVisibleOperatingAssets(45, 750)).toHaveLength(1);
    expect(getVisibleOperatingAssets(89, 1500)).toHaveLength(0);
    expect(getVisibleOperatingAssets(90, 1500)).toHaveLength(1);
  });
});
