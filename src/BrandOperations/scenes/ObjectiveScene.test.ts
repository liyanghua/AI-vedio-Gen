import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {OBJECTIVE_SCENE_LAYOUT} from './ObjectiveScene';
import {BUSINESS_CHART_LAYOUT} from '../components/BusinessChart';
import {SUBTITLE_LAYOUT} from '../components/Subtitle';

describe('ObjectiveScene invariants', () => {
  it('passes the public risk color into configurable visuals', () => {
    const source = readFileSync(new URL('./ObjectiveScene.tsx', import.meta.url), 'utf8');
    expect(source).toContain('riskColor={riskColor}');
    expect(source).not.toContain('brandOperationsTheme.colors.risk');
  });

  it('keeps heading, content and subtitle clearance within the safe area', () => {
    expect(
      OBJECTIVE_SCENE_LAYOUT.topPadding +
        OBJECTIVE_SCENE_LAYOUT.headingHeight +
        OBJECTIVE_SCENE_LAYOUT.headingMarginBottom +
        BUSINESS_CHART_LAYOUT.height,
    ).toBeLessThanOrEqual(
      896 - OBJECTIVE_SCENE_LAYOUT.subtitleClearance,
    );
    expect(OBJECTIVE_SCENE_LAYOUT.subtitleClearance).toBeGreaterThanOrEqual(
      SUBTITLE_LAYOUT.requiredClearance,
    );
    expect(OBJECTIVE_SCENE_LAYOUT.divergenceBottom).toBeGreaterThanOrEqual(
      SUBTITLE_LAYOUT.requiredClearance,
    );
  });
});
