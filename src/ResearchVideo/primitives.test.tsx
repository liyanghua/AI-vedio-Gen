import {describe, expect, it} from 'vitest';
import {Panel} from './primitives';

describe('Panel', () => {
  it('places a semantic anchor on the full visual container', () => {
    const panel = Panel({children: 'content', anchor: 'card-1'});

    expect(panel.props['data-director-anchor']).toBe('card-1');
  });
});
