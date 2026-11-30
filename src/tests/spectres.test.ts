/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GRAVE_SLOTS } from '../world/config';
import { MODULE_ENABLED, atmosphereBudget } from '../world/atmosphere/budget';
import {
  SPECTRE_BOUNDS,
  SPECTRE_FAR,
  SPECTRE_MAX_HEIGHT,
  SPECTRE_MAX_OPACITY,
  SPECTRE_MAX_SPEED,
  SPECTRE_MIN_HEIGHT,
  SPECTRE_NEAR,
  SPECTRE_SHOWN,
  WHISPER_COOLDOWN,
  createSpectreState,
  spectreOpacity,
  spectrePath,
  whisperDue,
} from '../world/atmosphere/spectres';
import type { Vec2, Vec3 } from '../world/atmosphere/spectres';
import { spectrePixels } from '../world/atmosphere/spectreTexture';
const anchorsArb = fc.array(
  fc.record({ x: fc.double({ min: -24, max: 24, noNaN: true }), z: fc.double({ min: -22, max: 28, noNaN: true }) }),
  { minLength: 2, maxLength: 16 },
);
const timeArb = fc.oneof(fc.double({ min: -1e4, max: 1e4, noNaN: true }), fc.constantFrom(0, 1e6, -1e6, Number.NaN, Number.POSITIVE_INFINITY));
const indexArb = fc.integer({ min: -3, max: 12 });
function at(i: number, t: number, anchors: readonly Vec2[]): Vec3 {
  const out: Vec3 = { x: 0, y: 0, z: 0 };
  spectrePath(i, t, anchors, out);
  return out;
}
describe('distant spectres', () => {
  // Feature: graveyard-core, Property 59: Spectre paths are continuous, bounded and harmless
  it('stay finite, inside the bounds and at a floating height, for any index, anchors and time', () => {
    fc.assert(
      fc.property(indexArb, anchorsArb, timeArb, (i, anchors, t) => {
        const p = at(i, t, anchors);
        expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(SPECTRE_BOUNDS.minX);
        expect(p.x).toBeLessThanOrEqual(SPECTRE_BOUNDS.maxX);
        expect(p.z).toBeGreaterThanOrEqual(SPECTRE_BOUNDS.minZ);
        expect(p.z).toBeLessThanOrEqual(SPECTRE_BOUNDS.maxZ);
        expect(p.y).toBeGreaterThanOrEqual(SPECTRE_MIN_HEIGHT);
        expect(p.y).toBeLessThanOrEqual(SPECTRE_MAX_HEIGHT);
      }),
      { numRuns: 200 },
    );
  });
  // Feature: graveyard-core, Property 59: Spectre paths are continuous, bounded and harmless
  it('never move faster than SPECTRE_MAX_SPEED', () => {
    fc.assert(
      fc.property(indexArb, anchorsArb, fc.double({ min: -1e3, max: 1e3, noNaN: true }), fc.double({ min: 0, max: 0.5, noNaN: true }), (i, anchors, t, dt) => {
        const a = at(i, t, anchors);
        const b = at(i, t + dt, anchors);
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThanOrEqual(SPECTRE_MAX_SPEED * dt + 1e-6);
      }),
      { numRuns: 200 },
    );
  });
  // Feature: graveyard-core, Property 59: Spectre paths are continuous, bounded and harmless
  it('have an opacity that is never above the cap, 0 closer than SPECTRE_NEAR, and non-decreasing in the distance', () => {
    fc.assert(
      fc.property(indexArb, timeArb, fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 50, noNaN: true }), (i, t, d, more) => {
        const near = spectreOpacity(i, t, d);
        const far = spectreOpacity(i, t, d + more);
        expect(near).toBeGreaterThanOrEqual(0);
        expect(far).toBeLessThanOrEqual(SPECTRE_MAX_OPACITY);
        expect(far).toBeGreaterThanOrEqual(near - 1e-12);
        if (d < SPECTRE_NEAR) expect(near).toBe(0);
      }),
      { numRuns: 200 },
    );
  });
  it('are invisible at the near distance and below it, at any time', () => {
    for (let i = 0; i < 5; i += 1) {
      for (let t = 0; t < 400; t += 7) {
        expect(spectreOpacity(i, t, SPECTRE_NEAR)).toBe(0);
        expect(spectreOpacity(i, t, 0)).toBe(0);
        expect(spectreOpacity(i, t, Number.NaN)).toBe(0);
        expect(spectreOpacity(i, t, -4)).toBe(0);
      }
    }
  });
  it('can be seen beyond SPECTRE_FAR at some time, but never above the cap', () => {
    let best = 0;
    for (let i = 0; i < 5; i += 1) for (let t = 0; t < 200; t += 1) best = Math.max(best, spectreOpacity(i, t, SPECTRE_FAR + 5));
    expect(best).toBeCloseTo(SPECTRE_MAX_OPACITY, 2);
    expect(best).toBeLessThanOrEqual(SPECTRE_MAX_OPACITY);
  });
  it('run through the grave slots the same way whatever the number of projects, and move', () => {
    const a = at(2, 30, GRAVE_SLOTS);
    expect(at(2, 30, GRAVE_SLOTS)).toEqual(a);
    expect(Math.hypot(at(2, 60, GRAVE_SLOTS).x - a.x, at(2, 60, GRAVE_SLOTS).z - a.z)).toBeGreaterThan(5);
  });
  it('stay in the middle of the bounds with fewer than two anchors', () => {
    const p = at(1, 5, [{ x: 3, z: 3 }]);
    expect(Number.isFinite(p.x + p.z)).toBe(true);
    expect(at(1, 5, [])).toEqual(p);
  });
  it('match the atmosphere budget (3 to 5, growing with quality) and the module is switched on', () => {
    expect(MODULE_ENABLED.spectres).toBe(true);
    const counts = (['low', 'medium', 'high'] as const).map((quality) => atmosphereBudget(quality).spectres);
    expect(counts).toEqual([3, 4, 5]);
    for (const quality of ['low', 'medium', 'high'] as const) expect(createSpectreState(atmosphereBudget(quality).spectres).count).toBe(atmosphereBudget(quality).spectres);
    expect(createSpectreState(99).count).toBe(5);
  });
});
describe('whispers', () => {
  it('fire once when a spectre becomes visible, and not again while it stays', () => {
    const state = createSpectreState(3);
    expect(whisperDue(state, 0, 0, 1)).toBe(false);
    expect(whisperDue(state, 0, SPECTRE_SHOWN + 0.01, 2)).toBe(true);
    expect(whisperDue(state, 0, 0.3, 3)).toBe(false);
  });
  it('respect the cooldown, for any spectre', () => {
    const state = createSpectreState(3);
    expect(whisperDue(state, 0, 0.3, 10)).toBe(true);
    expect(whisperDue(state, 1, 0.3, 10 + WHISPER_COOLDOWN - 1)).toBe(false);
    // Spectre 1 stays visible: it is not "newly" visible later, so it does not whisper late.
    expect(whisperDue(state, 1, 0.3, 10 + WHISPER_COOLDOWN + 5)).toBe(false);
    whisperDue(state, 0, 0, 100);
    expect(whisperDue(state, 0, 0.3, 10 + WHISPER_COOLDOWN)).toBe(true);
  });
  it('never fire for a bad index, opacity or time', () => {
    const state = createSpectreState(2);
    expect(whisperDue(state, 5, 0.3, 100)).toBe(false);
    expect(whisperDue(state, -1, 0.3, 100)).toBe(false);
    expect(whisperDue(state, 0, Number.NaN, 100)).toBe(false);
    expect(whisperDue(state, 1, 0.3, Number.NaN)).toBe(false);
  });
});
describe('spectre picture', () => {
  it('is deterministic, white with the cloud in alpha, peaks at 255, and is empty at the corners', () => {
    const a = spectrePixels(32, 64);
    expect(Array.from(spectrePixels(32, 64))).toEqual(Array.from(a));
    expect(a).toHaveLength(32 * 64 * 4);
    expect(Math.max(...Array.from(a).filter((_, index) => index % 4 === 3))).toBe(255);
    for (const [x, y] of [[0, 0], [31, 0], [0, 63], [31, 63]] as const) expect(a[(y * 32 + x) * 4 + 3]).toBe(0);
    expect(a[0]).toBe(255);
  });
  it('holds a bad size to a safe range', () => {
    expect(spectrePixels(Number.NaN, Number.NaN)).toHaveLength(8 * 8 * 4);
    expect(spectrePixels(1e6, 1e6)).toHaveLength(256 * 256 * 4);
  });
});
