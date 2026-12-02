/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { HUT_FRAME, RIDGE_SAG, ridgeSag, roofTint, smoothBetween, stoneTint, trimTint, valueNoise, wallTint } from '../world/hutWeathering';

const SOURCE = Object.values(import.meta.glob<string>('../world/hutWeathering.ts', { query: '?raw', import: 'default', eager: true }))[0] ?? '';
const coordinate = fc.double({ min: -6, max: 6, noNaN: true });
const height = fc.double({ min: -0.5, max: 5, noNaN: true });

function inRange(tint: readonly number[]): void {
  expect(tint).toHaveLength(3);
  for (const channel of tint) {
    expect(Number.isFinite(channel)).toBe(true);
    expect(channel).toBeGreaterThanOrEqual(0);
    expect(channel).toBeLessThanOrEqual(1);
  }
}

describe('hut weathering', () => {
  it('is pure: no imports, no DOM, no timers, no Math.random', () => {
    const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toBe('');
    expect(code).not.toMatch(/^import\s/m);
    expect(code).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|Math\.random)\b/);
  });

  it('gives every tint in [0, 1], the same for the same point', () => {
    fc.assert(
      fc.property(coordinate, height, coordinate, fc.constantFrom(-1, 1), (x, y, z, side) => {
        for (const tint of [wallTint(x, y, z), roofTint(x, z, side), stoneTint(x, y, z), trimTint(x, y, z)]) inRange(tint);
        expect(wallTint(x, y, z)).toEqual(wallTint(x, y, z));
        const noise = valueNoise(x, y);
        expect(noise).toBeGreaterThanOrEqual(0);
        expect(noise).toBeLessThanOrEqual(1);
      }),
      { numRuns: 300 },
    );
  });

  it('darkens the foot of the walls with damp, more than the middle', () => {
    let foot = 0;
    let middle = 0;
    for (let x = -2.4; x <= 2.4; x += 0.1) {
      foot += wallTint(x, 0.35, HUT_FRAME.halfDepth)[1];
      middle += wallTint(x, 1.6, HUT_FRAME.halfDepth)[1];
    }
    expect(foot).toBeLessThan(middle * 0.8);
  });

  it('sags only above the eaves, most at the middle of the ridge, never more than RIDGE_SAG', () => {
    expect(ridgeSag(HUT_FRAME.eave, 0)).toBe(0);
    expect(ridgeSag(1, 0)).toBe(0);
    expect(ridgeSag(HUT_FRAME.ridge, 0)).toBeLessThan(ridgeSag(HUT_FRAME.ridge, 2));
    expect(ridgeSag(HUT_FRAME.ridge, 3)).toBe(0);
    fc.assert(
      fc.property(height, coordinate, (y, z) => {
        const sag = ridgeSag(y, z);
        expect(sag).toBeLessThanOrEqual(0);
        expect(sag).toBeGreaterThanOrEqual(-RIDGE_SAG);
      }),
      { numRuns: 300 },
    );
  });

  it('eases smoothly between its two edges, rising or falling', () => {
    expect(smoothBetween(0, 1, -1)).toBe(0);
    expect(smoothBetween(0, 1, 2)).toBe(1);
    expect(smoothBetween(1, 0, 0)).toBe(1);
    expect(smoothBetween(0, 1, 0.5)).toBeCloseTo(0.5, 9);
  });
});
