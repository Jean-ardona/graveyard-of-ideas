import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MODULE_ENABLED, atmosphereBudget } from '../world/atmosphere/budget';
import { GROUND_Y, LEAF_BOUNDS, MAX_LEAVES, MAX_LEAF_STEP, MAX_Y, createLeafState, stepLeaves } from '../world/atmosphere/leaves';
import type { LeafState } from '../world/atmosphere/leaves';
import { createWind, windAt } from '../world/atmosphere/wind';
const duration = fc.oneof(fc.double({ min: 0, max: 0.2, noNaN: true }), fc.constantFrom(0, -1, Number.NaN, Number.POSITIVE_INFINITY, 5));
const scale = fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(0.4, 1, 0, Number.NaN, -3, 7));
function insideBounds(state: LeafState): boolean {
  for (let i = 0; i < state.count; i += 1) {
    const { x, y, z } = { x: state.x[i] as number, y: state.y[i] as number, z: state.z[i] as number };
    if (![x, y, z].every(Number.isFinite)) return false;
    if (x < LEAF_BOUNDS.minX || x > LEAF_BOUNDS.maxX || z < LEAF_BOUNDS.minZ || z > LEAF_BOUNDS.maxZ) return false;
    if (y < GROUND_Y || y > MAX_Y) return false;
  }
  return true;
}
function snapshot(state: LeafState): number[][] {
  return [state.x, state.y, state.z, state.phase, state.spin].map((array) => Array.from(array));
}
describe('leaves', () => {
  // Feature: graveyard-core, Property 58: Leaves stay in the graveyard
  it('stay finite and inside the bounds for any seed, count, motion scale and sequence of steps', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 30, max: 60 }), scale, fc.array(duration, { minLength: 1, maxLength: 40 }), (seed, count, motion, steps) => {
        const state = createLeafState(count, LEAF_BOUNDS, seed);
        const wind = createWind();
        expect(insideBounds(state)).toBe(true);
        steps.forEach((dt, index) => {
          windAt(index * 7.3, wind);
          stepLeaves(state, dt, wind, motion, LEAF_BOUNDS);
          expect(insideBounds(state)).toBe(true);
          expect(state.count).toBe(count);
        });
      }),
      { numRuns: 100 },
    );
  });
  // Feature: graveyard-core, Property 58: Leaves stay in the graveyard
  it('a zero step, a bad step or a zero motion scale changes nothing', () => {
    fc.assert(
      fc.property(fc.integer(), fc.constantFrom(0, -2, Number.NaN), (seed, dt) => {
        const state = createLeafState(40, LEAF_BOUNDS, seed);
        const before = snapshot(state);
        const wind = createWind();
        windAt(12, wind);
        stepLeaves(state, dt, wind, 1, LEAF_BOUNDS);
        stepLeaves(state, 0.05, wind, 0, LEAF_BOUNDS);
        expect(snapshot(state)).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
  it('is the same leaves for the same seed and count, and holds the count to [0, MAX_LEAVES]', () => {
    expect(snapshot(createLeafState(30, LEAF_BOUNDS, 5))).toEqual(snapshot(createLeafState(30, LEAF_BOUNDS, 5)));
    expect(createLeafState(-4, LEAF_BOUNDS, 1).count).toBe(0);
    expect(createLeafState(Number.NaN, LEAF_BOUNDS, 1).count).toBe(0);
    expect(createLeafState(500, LEAF_BOUNDS, 1).count).toBe(MAX_LEAVES);
  });
  it('matches the atmosphere budget of every quality, and the leaves module is switched on', () => {
    expect(MODULE_ENABLED.leaves).toBe(true);
    for (const quality of ['low', 'medium', 'high'] as const) {
      expect(createLeafState(atmosphereBudget(quality).leaves, LEAF_BOUNDS, 1).count).toBe(atmosphereBudget(quality).leaves);
    }
  });
  it('are carried along the wind, and a longer step than the clamp moves no further than the clamp', () => {
    const wind = { dx: 1, dz: 0, strength: 1 };
    const a = createLeafState(30, LEAF_BOUNDS, 3);
    const b = createLeafState(30, LEAF_BOUNDS, 3);
    stepLeaves(a, MAX_LEAF_STEP, wind, 1, LEAF_BOUNDS);
    stepLeaves(b, 50, wind, 1, LEAF_BOUNDS);
    expect(snapshot(b)).toEqual(snapshot(a));
    const start = createLeafState(30, LEAF_BOUNDS, 3);
    let moved = 0;
    for (let i = 0; i < 30; i += 1) {
      const dx = (a.x[i] as number) - (start.x[i] as number);
      if (dx > 0 && dx < 1) moved += 1;
    }
    expect(moved).toBeGreaterThan(20);
  });
  it('calm mode slows the leaves and does not stop them', () => {
    const wind = { dx: 1, dz: 0, strength: 0.8 };
    const full = createLeafState(30, LEAF_BOUNDS, 9);
    const calm = createLeafState(30, LEAF_BOUNDS, 9);
    const start = createLeafState(30, LEAF_BOUNDS, 9);
    for (let i = 0; i < 10; i += 1) {
      stepLeaves(full, 0.05, wind, 1, LEAF_BOUNDS);
      stepLeaves(calm, 0.05, wind, 0.4, LEAF_BOUNDS);
    }
    let fullTravel = 0;
    let calmTravel = 0;
    for (let i = 0; i < 30; i += 1) {
      fullTravel += Math.abs((full.x[i] as number) - (start.x[i] as number));
      calmTravel += Math.abs((calm.x[i] as number) - (start.x[i] as number));
    }
    expect(calmTravel).toBeGreaterThan(0);
    expect(calmTravel).toBeLessThan(fullTravel);
  });
});
