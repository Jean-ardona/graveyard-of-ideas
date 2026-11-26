/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { toRoman } from '../ui/page/roman';
import romanSource from '../ui/page/roman.ts?raw';
const GRAMMAR = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
/** Test helper: reads a numeral back with the subtractive rule. */
function parseRoman(text: string): number {
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    const value = VALUES[text[i] as string] as number;
    const next = VALUES[text[i + 1] as string] ?? 0;
    total += value < next ? -value : value;
  }
  return total;
}
describe('toRoman', () => {
  it('Feature: graveyard-core, Property 103: toRoman is correct and total (1 to 3999)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3999 }), (n) => {
        const text = toRoman(n);
        expect(text).not.toBe('');
        expect(GRAMMAR.test(text)).toBe(true);
        expect(parseRoman(text)).toBe(n);
      }),
      { numRuns: 300 },
    );
  });
  it('Feature: graveyard-core, Property 103: toRoman is correct and total (anything else is empty and never throws)', () => {
    const other = fc.oneof(
      fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0, 4000, 4001, -1),
      fc.integer({ min: -100000, max: 0 }),
      fc.integer({ min: 4000, max: 1_000_000 }),
      fc.double({ noNaN: false }).filter((x) => !Number.isInteger(x) || x < 1 || x > 3999),
    );
    fc.assert(
      fc.property(other, (x) => {
        expect(() => toRoman(x)).not.toThrow();
        expect(toRoman(x)).toBe('');
      }),
      { numRuns: 300 },
    );
  });
  it('gives I to VII for 1 to 7', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(toRoman)).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']);
    expect(toRoman(3999)).toBe('MMMCMXCIX');
  });
  it('is pure', () => {
    expect(romanSource).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*)['"]/);
    expect(romanSource).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|Math\.random|localStorage)\b/);
  });
});
