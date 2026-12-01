import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_FRAME_DELTA, clampFrameDelta } from '../interaction/frameDelta';

describe('frame delta clamp', () => {
  it('passes short steps and clamps long ones', () => {
    expect(clampFrameDelta(5)).toBe(MAX_FRAME_DELTA);
    expect(clampFrameDelta(0.01)).toBe(0.01);
    expect(clampFrameDelta(Number.NaN)).toBe(0);
    expect(clampFrameDelta(-1)).toBe(0);
  });

  it('always returns a step between 0 and MAX_FRAME_DELTA', () => {
    fc.assert(
      fc.property(fc.oneof(fc.double(), fc.constant(Number.NaN), fc.constant(Infinity), fc.constant(-Infinity)), (delta) => {
        const clamped = clampFrameDelta(delta);
        expect(clamped).toBeGreaterThanOrEqual(0);
        expect(clamped).toBeLessThanOrEqual(MAX_FRAME_DELTA);
      }),
      { numRuns: 200 },
    );
  });
});
