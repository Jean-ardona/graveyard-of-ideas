import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { WIND_MAX_STRENGTH_RATE, WIND_MAX_TURN_RATE, createWind, windAt } from '../world/atmosphere/wind';
const anyTime = fc.oneof(fc.double({ min: -1e5, max: 1e5, noNaN: true }), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, 1e300));
describe('wind', () => {
  // Feature: graveyard-core, Property 57: Wind is bounded and continuous
  it('is a finite unit direction with a strength in [0, 1] for any time', () => {
    fc.assert(
      fc.property(anyTime, (t) => {
        const wind = createWind();
        windAt(t, wind);
        expect(Number.isFinite(wind.dx) && Number.isFinite(wind.dz) && Number.isFinite(wind.strength)).toBe(true);
        expect(Math.hypot(wind.dx, wind.dz)).toBeCloseTo(1, 9);
        expect(wind.strength).toBeGreaterThanOrEqual(0);
        expect(wind.strength).toBeLessThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });
  // Feature: graveyard-core, Property 57: Wind is bounded and continuous
  it('changes in proportion to the time difference and gives the same wind for the same time', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e4, max: 1e4, noNaN: true }), fc.double({ min: 0, max: 0.1, noNaN: true }), (t, dt) => {
        const a = createWind();
        const b = createWind();
        const again = createWind();
        windAt(t, a);
        windAt(t + dt, b);
        windAt(t, again);
        expect(again).toEqual(a);
        expect(Math.abs(b.strength - a.strength)).toBeLessThanOrEqual(WIND_MAX_STRENGTH_RATE * dt + 1e-9);
        expect(Math.hypot(b.dx - a.dx, b.dz - a.dz)).toBeLessThanOrEqual(WIND_MAX_TURN_RATE * dt + 1e-9);
      }),
      { numRuns: 200 },
    );
  });
  it('gusts: the strength is not constant over a minute', () => {
    const wind = createWind();
    const seen = new Set<number>();
    for (let t = 0; t < 60; t += 1) {
      windAt(t, wind);
      seen.add(Math.round(wind.strength * 20));
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});
