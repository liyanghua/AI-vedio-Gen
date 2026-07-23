import {describe, expect, it} from 'vitest';
import {getHookTitleLayout} from './titleLayout';

describe('getHookTitleLayout', () => {
  it('uses deterministic size tiers and clamps the public title to two lines', () => {
    expect(getHookTitleLayout('短标题')).toMatchObject({
      fontSize: 48,
      lineClamp: 2,
    });
    expect(getHookTitleLayout('这是一个需要使用中等字号展示的品牌经营标题')).toMatchObject({
      fontSize: 42,
      lineClamp: 2,
    });
    expect(
      getHookTitleLayout(
        '品牌经营托管系统帮助企业持续优化经营资源配置提升增量利润保障现金安全稳健增长发展',
      ),
    ).toMatchObject({fontSize: 36, lineClamp: 2, maxWidth: 1400});

    expect(getHookTitleLayout('短标题').maxWidth).toBeLessThanOrEqual(
      1920 - 96 * 2,
    );
  });
});
