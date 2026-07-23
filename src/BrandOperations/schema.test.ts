import {describe, expect, it} from 'vitest';
import {
  brandOperationsDefaults,
  brandOperationsSchema,
} from './schema';

describe('brandOperationsSchema', () => {
  it('accepts the Studio defaults', () => {
    expect(brandOperationsSchema.parse(brandOperationsDefaults)).toEqual(
      brandOperationsDefaults,
    );
  });

  it('rejects invalid colors and volume values', () => {
    expect(() =>
      brandOperationsSchema.parse({
        ...brandOperationsDefaults,
        primaryColor: 'navy',
      }),
    ).toThrow();
    expect(() =>
      brandOperationsSchema.parse({
        ...brandOperationsDefaults,
        narrationVolume: 1.1,
      }),
    ).toThrow();
    expect(() =>
      brandOperationsSchema.parse({
        ...brandOperationsDefaults,
        musicVolume: -0.1,
      }),
    ).toThrow();
  });

  it('accepts a 40-character Chinese title and rejects longer public titles', () => {
    const fortyCharacters =
      '品牌经营托管系统帮助企业持续优化经营资源配置提升增量利润保障现金安全稳健增长发展';

    expect([...fortyCharacters]).toHaveLength(40);
    expect(
      brandOperationsSchema.safeParse({
        ...brandOperationsDefaults,
        title: fortyCharacters,
      }).success,
    ).toBe(true);
    expect(
      brandOperationsSchema.safeParse({
        ...brandOperationsDefaults,
        title: `${fortyCharacters}新`,
      }).success,
    ).toBe(false);
  });
});
