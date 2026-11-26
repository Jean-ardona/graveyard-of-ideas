/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { contrastRatio, isAmberHue, relativeLuminance } from '../ui/theme/colorMath';
import { FIBER_COUNT, STAIN_MAX_ALPHA, TEXT_SAFE, TONE_ORDER, opTouches, paperPlan } from '../ui/page/paperPlan';
import type { PaperOp } from '../ui/page/paperPlan';
import { CONTRAST_PAIRS, TOKENS } from '../ui/theme/tokens';
import planSource from '../ui/page/paperPlan.ts?raw';
const colors = TOKENS.color as Record<string, string>;
describe('paper plan', () => {
  it('is deterministic for a seed, including odd seeds', () => {
    fc.assert(
      fc.property(fc.oneof(fc.integer(), fc.double({ noNaN: false })), (seed) => {
        expect(paperPlan(seed)).toEqual(paperPlan(seed));
      }),
      { numRuns: 50 },
    );
    expect(paperPlan(Number.NaN)).toEqual(paperPlan(0));
    expect(paperPlan(1)).not.toEqual(paperPlan(2));
  });
  it('has one base fill, about 200 fibers, 4 to 6 stains, a rim band and one fold', () => {
    for (const seed of [0, 1, 7, 1707, 99999]) {
      const { ops } = paperPlan(seed);
      const count = (kind: PaperOp['kind']): number => ops.filter((op) => op.kind === kind).length;
      expect(ops[0]).toEqual({ kind: 'fill', color: 'parchment' });
      expect(count('fill')).toBe(1);
      expect(count('fiber')).toBe(FIBER_COUNT);
      expect(count('stain')).toBeGreaterThanOrEqual(4);
      expect(count('stain')).toBeLessThanOrEqual(6);
      expect(count('rim')).toBeGreaterThan(0);
      expect(count('fold')).toBe(1);
      const fold = ops.find((op) => op.kind === 'fold');
      expect(fold && fold.kind === 'fold' ? fold.y : 0).toBeCloseTo(1 / 3, 5);
    }
  });
  it('names only tokens, none in the amber hue range', () => {
    const { ops } = paperPlan(1707);
    const names = new Set<string>();
    for (const op of ops) {
      if ('color' in op) names.add(op.color);
      if (op.kind === 'fold') {
        names.add(op.dark);
        names.add(op.light);
      }
    }
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) {
      expect(colors[name], name).toBeDefined();
      expect(isAmberHue(colors[name] as string), name).toBe(false);
    }
  });
  it('caps stains at STAIN_MAX_ALPHA and keeps every alpha in [0, 1]', () => {
    for (const seed of [0, 1, 5, 42, 1707]) {
      for (const op of paperPlan(seed).ops) {
        if (op.kind === 'stain') expect(op.alpha).toBeLessThanOrEqual(STAIN_MAX_ALPHA);
        if ('alpha' in op) {
          expect(op.alpha).toBeGreaterThanOrEqual(0);
          expect(op.alpha).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  it('paints nothing darker than parchmentAged where text sits', () => {
    const limit = relativeLuminance(TOKENS.color.parchmentAged);
    for (const seed of [0, 1, 5, 42, 1707]) {
      const { ops, textSafe } = paperPlan(seed);
      expect(textSafe).toEqual(TEXT_SAFE);
      for (const op of ops) {
        if (!opTouches(op, textSafe)) continue;
        const tones: string[] = op.kind === 'fold' ? [op.dark, op.light] : [op.color];
        for (const tone of tones) {
          expect(relativeLuminance(colors[tone] as string), `${op.kind} ${tone}`).toBeGreaterThanOrEqual(limit - 1e-9);
          expect(TONE_ORDER.indexOf(tone as (typeof TONE_ORDER)[number])).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  it('lets only the rim reach parchmentEdge, and keeps the rim out of the text area', () => {
    for (const op of paperPlan(1707).ops) {
      if ('color' in op && op.color === 'parchmentEdge') {
        expect(op.kind).toBe('rim');
        expect(opTouches(op, TEXT_SAFE)).toBe(false);
      }
    }
  });
  it('keeps every contrast pair at 7:1, the margin and fresh ink pairs included', () => {
    const wanted: [string, string][] = [
      ['ink', 'parchmentEdge'],
      ['inkMuted', 'parchmentEdge'],
      ['inkFresh', 'parchment'],
      ['inkFresh', 'parchmentAged'],
    ];
    for (const [fg, bg] of wanted) {
      expect(CONTRAST_PAIRS.some((pair) => pair.fg === fg && pair.bg === bg), `${fg} on ${bg}`).toBe(true);
    }
    for (const pair of CONTRAST_PAIRS) {
      expect(contrastRatio(colors[pair.fg] as string, colors[pair.bg] as string), `${pair.fg} on ${pair.bg}`).toBeGreaterThanOrEqual(7);
    }
  });
  it('keeps the wax tokens out of the amber hue range', () => {
    expect(isAmberHue(TOKENS.color.wax)).toBe(false);
    expect(isAmberHue(TOKENS.color.waxHighlight)).toBe(false);
  });
  it('is pure: no React, Three.js, DOM, store or timers, no Math.random and no color literal', () => {
    const code = planSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*)['"]/);
    expect(code).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|Math\.random|localStorage)\b/);
    expect(code).not.toMatch(/store/i);
    expect(code).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i);
  });
});
