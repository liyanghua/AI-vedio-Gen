import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {SUBTITLE_LAYOUT} from '../components/Subtitle';
import {AUTHORIZATION_LADDER_LAYOUT} from '../components/AuthorizationLadder';

describe('AuthorizationScene invariants', () => {
  it('passes public semantic colors into the authorization visualization', () => {
    const source = readFileSync(
      new URL('./AuthorizationScene.tsx', import.meta.url),
      'utf8',
    );
    expect(source).toContain('riskColor={riskColor}');
    expect(source).toContain('positiveColor={brandOperationsTheme.colors.positive}');
    expect(source).not.toContain('brandOperationsTheme.colors.risk');
  });

  it('reserves centralized subtitle clearance', () => {
    expect(AUTHORIZATION_LADDER_LAYOUT.subtitleClearance).toBeGreaterThanOrEqual(
      SUBTITLE_LAYOUT.requiredClearance,
    );
  });
});
