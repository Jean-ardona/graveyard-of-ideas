/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { AURA_TOKEN, MAGIC_COLORS } from '../ui/summon/magicColors';
import { contrastRatio, hueOf, isAmberHue } from '../ui/theme/colorMath';
import { tokenMap } from '../ui/theme/themeCss';
import { TEXT_TOKENS, TOKENS } from '../ui/theme/tokens';
import type { ColorToken } from '../ui/theme/tokens';

const CODE = import.meta.glob<string>(['../**/*.{ts,tsx,css}', '!../tests/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const FAMILY: Readonly<Record<string, readonly [number, number]>> = {
  magicBlue: [200, 250],
  magicCyan: [170, 200],
  magicViolet: [250, 290],
  magicTeal: [150, 175],
};
const MAGIC_TOKENS = Object.keys(FAMILY) as ColorToken[];

describe('magic colors', () => {
  it('Feature: graveyard-core, Property 118: Magic colors come from one data place and avoid amber', () => {
    const names = [...MAGIC_COLORS.map((entry) => entry.token), AURA_TOKEN];
    fc.assert(
      fc.property(fc.constantFrom(...names), fc.double({ min: 0, max: 1, noNaN: true }), (token, alpha) => {
        expect(Object.keys(TOKENS.color)).toContain(token);
        expect(alpha).toBeGreaterThanOrEqual(0);
        expect(isAmberHue(TOKENS.color[token])).toBe(false);
      }),
      { numRuns: 100 },
    );
    expect(MAGIC_COLORS.every((entry) => entry.weight > 0)).toBe(true);
    expect(MAGIC_COLORS.reduce((sum, entry) => sum + entry.weight, 0)).toBeCloseTo(1, 12);
    const share = (token: ColorToken): number => MAGIC_COLORS.find((entry) => entry.token === token)?.weight ?? 0;
    expect(share('magicBlue') + share('magicCyan')).toBeGreaterThanOrEqual(0.5);
    expect(MAGIC_COLORS.map((entry) => entry.token)).toEqual(['magicBlue', 'magicCyan', 'magicViolet', 'magicTeal', 'revealGlow']);
    expect(AURA_TOKEN).toBe('magicBlue');
  });

  it('puts the four new tokens in the theme variables, each in its family, visible on the night and never text', () => {
    const variables = tokenMap();
    for (const token of MAGIC_TOKENS) {
      const hex = TOKENS.color[token];
      const [min, max] = FAMILY[token] as readonly [number, number];
      expect(Object.values(variables), token).toContain(hex);
      expect(hueOf(hex), token).toBeGreaterThanOrEqual(min);
      expect(hueOf(hex), token).toBeLessThanOrEqual(max);
      expect(isAmberHue(hex), token).toBe(false);
      expect(contrastRatio(hex, TOKENS.color.night900), token).toBeGreaterThanOrEqual(3);
      expect(TEXT_TOKENS).not.toContain(token);
    }
  });

  it('references the magic tokens only in the color data and the theme files', () => {
    expect(Object.keys(CODE).length).toBeGreaterThan(50);
    for (const [file, source] of Object.entries(CODE)) {
      const allowed = /\/ui\/summon\/magicColors\.ts$/.test(file) || /\/ui\/theme\//.test(file);
      if (allowed) continue;
      for (const token of MAGIC_TOKENS) expect(source.includes(token), `${file}: ${token}`).toBe(false);
    }
  });

  it('keeps ember references inside the cinematics', () => {
    for (const [file, source] of Object.entries(CODE)) {
      if (/\/(cinematics|ui\/theme)\//.test(file)) continue;
      expect(/TOKENS\.ember/.test(source), file).toBe(false);
    }
  });
});
