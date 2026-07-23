import {describe, expect, it} from 'vitest';
import {SUBTITLE_LAYOUT} from '../components/Subtitle';
import {SYSTEM_LAYERS_LAYOUT} from '../components/SystemLayers';

describe('SystemScene invariants', () => {
  it('reserves centralized subtitle clearance', () => {
    expect(SYSTEM_LAYERS_LAYOUT.subtitleClearance).toBeGreaterThanOrEqual(
      SUBTITLE_LAYOUT.requiredClearance,
    );
  });
});
