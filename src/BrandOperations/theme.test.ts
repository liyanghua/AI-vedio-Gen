import {describe, expect, it} from 'vitest';
import {brandOperationsTheme} from './theme';

describe('brandOperationsTheme', () => {
  it('defines distinct semantic colors and the explicit Chinese font fallback', () => {
    expect(brandOperationsTheme.colors).toMatchObject({
      deepBlue: '#0B1F3A',
      brightBlue: '#2F80ED',
      positive: '#27AE60',
      risk: '#F2994A',
    });
    expect(new Set(Object.values(brandOperationsTheme.colors)).size).toBe(
      Object.values(brandOperationsTheme.colors).length,
    );
    expect(brandOperationsTheme.fonts.sans).toContain('Noto Sans CJK SC');
    expect(brandOperationsTheme.fonts.sans).not.toContain('PingFang SC');
  });
});
