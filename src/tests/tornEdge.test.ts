/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  TORN_AMPLITUDE,
  TORN_EDGE_POINTS,
  TORN_MAX_STEP,
  TORN_MAX_TILT,
  TORN_VARIANTS,
  restingTilt,
  tornClipPath,
  writeTornEdge,
} from '../ui/page/tornEdge';
import tornSource from '../ui/page/tornEdge.ts?raw';
const seeds = fc.oneof(
  fc.integer(),
  fc.double({ noNaN: false }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0, 2 ** 32, 2 ** 53, 1e300, -1e300),
  fc.double({ min: -1e15, max: 1e15 }),
);
function edge(seed: number): Float64Array {
  const out = new Float64Array(TORN_EDGE_POINTS * 2);
  writeTornEdge(seed, out);
  return out;
}
const bytes = (a: Float64Array): string => Array.from(new Uint8Array(a.buffer)).join(',');
describe('torn edge', () => {
  it('Feature: graveyard-core, Property 102: The torn edge outline is deterministic, closed and close to the rectangle', () => {
    fc.assert(
      fc.property(seeds, seeds, (seed, other) => {
        const points = edge(seed);
        expect(points).toHaveLength(TORN_EDGE_POINTS * 2);
        for (let i = 0; i < TORN_EDGE_POINTS; i += 1) {
          const x = points[i * 2] as number;
          const y = points[i * 2 + 1] as number;
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          expect(x >= 0 && x <= 1 && y >= 0 && y <= 1).toBe(true);
          expect(Math.min(x, y, 1 - x, 1 - y)).toBeLessThanOrEqual(TORN_AMPLITUDE + 1e-12);
          const j = (i + 1) % TORN_EDGE_POINTS;
          const step = Math.hypot((points[j * 2] as number) - x, (points[j * 2 + 1] as number) - y);
          expect(step).toBeLessThanOrEqual(TORN_MAX_STEP);
        }
        // Same bytes for the same seed, in any order of calls.
        const first = bytes(edge(seed));
        edge(other);
        expect(bytes(edge(seed))).toBe(first);
        expect(first).toBe(bytes(points));
        const path = tornClipPath(seed);
        expect(path.startsWith('polygon(')).toBe(true);
        expect(path.match(/-?\d+(\.\d+)?% -?\d+(\.\d+)?%/g)).toHaveLength(TORN_EDGE_POINTS);
        expect(tornClipPath(seed)).toBe(path);
        const tilt = restingTilt(seed);
        expect(Number.isFinite(tilt)).toBe(true);
        expect(Math.abs(tilt)).toBeLessThanOrEqual(TORN_MAX_TILT);
      }),
      { numRuns: 200 },
    );
  });
  it('moves points inward only, so the clip stays inside the box', () => {
    for (const seed of [0, 1, 2, 3, 99]) {
      const points = edge(seed);
      for (let i = 0; i < TORN_EDGE_POINTS * 2; i += 1) {
        expect(points[i]).toBeGreaterThanOrEqual(0);
        expect(points[i]).toBeLessThanOrEqual(1);
      }
    }
  });
  it('counts NaN and infinities as seed 0', () => {
    const zero = bytes(edge(0));
    for (const seed of [Number.NaN, Infinity, -Infinity]) expect(bytes(edge(seed))).toBe(zero);
  });
  it('gives different outlines for different seeds and leaves a too short array untouched', () => {
    expect(bytes(edge(1))).not.toBe(bytes(edge(2)));
    const short = new Float64Array(10);
    writeTornEdge(1, short);
    expect(Array.from(short).every((value) => value === 0)).toBe(true);
  });
  it('builds one clip string per seed, so four page variants make at most four strings', () => {
    const strings = new Set<string>();
    for (let round = 0; round < 5; round += 1) {
      for (let variant = 0; variant < TORN_VARIANTS; variant += 1) strings.add(tornClipPath(variant));
    }
    expect(strings.size).toBe(TORN_VARIANTS);
    expect(tornClipPath(1)).toBe(tornClipPath(1));
    expect(tornClipPath(Number.NaN)).toBe(tornClipPath(0));
  });
  it('is pure: no React, Three.js, DOM, store or timers, no Math.random and no color literal', () => {
    const code = tornSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*)['"]/);
    expect(code).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|Math\.random|localStorage)\b/);
    expect(code).not.toMatch(/store/i);
    expect(code).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i);
  });
});
