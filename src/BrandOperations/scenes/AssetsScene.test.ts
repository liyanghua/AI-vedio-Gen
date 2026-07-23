import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

describe('AssetsScene color semantics', () => {
  it('does not use positive green for ordinary explanatory content', () => {
    const source = readFileSync(
      new URL('./AssetsScene.tsx', import.meta.url),
      'utf8',
    );

    expect(source).not.toContain('brandOperationsTheme.colors.positive');
  });
});
