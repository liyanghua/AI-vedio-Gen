import {describe, expect, it} from 'vitest';
import {motionKitDefaults, motionKitSchema} from './schema';

describe('motionKitSchema', () => {
  it('accepts the Studio defaults', () => {
    expect(motionKitSchema.parse(motionKitDefaults)).toEqual(motionKitDefaults);
  });

  it('rejects colors that cannot be rendered as hex colors', () => {
    expect(() =>
      motionKitSchema.parse({...motionKitDefaults, accentColor: 'coral'}),
    ).toThrow();
  });
});
