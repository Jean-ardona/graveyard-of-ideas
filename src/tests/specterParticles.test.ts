/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as CAMERA_TIMINGS from '../cinematics/cameraTimings';
import {
  EMIT_END,
  PUFF_ALPHA,
  PUFF_LIFE_MIN,
  SMOKE_TEXTURE_SIZE,
  NEAR_FADE,
  SPECTER_BODY_COLOR,
} from '../cinematics/specterLook';
import {
  SPECTER_TRAITS,
  createSpecterBuffers,
  createSpecterSeeds,
  specterCenter,
  writeSpecter,
} from '../cinematics/specterParticles';
import type { SpecterBuffers, SpecterPoint, SpecterSeeds } from '../cinematics/specterParticles';
import { smokePixels } from '../cinematics/smokeTexture';
import {
  GROUP_B_TOTAL,
  RETURN_SECONDS,
  SPECTER_BUDGET,
  SPECTER_MAX_PUFFS,
  SPECTER_PHASES,
  SPECTER_TOTAL,
} from '../cinematics/specterTimings';
import { hexToRgb, isAmberHue, relativeLuminance } from '../ui/theme/colorMath';
import { TEXT_TOKENS, TOKENS } from '../ui/theme/tokens';
const PURE_SOURCES = import.meta.glob<string>(
  [
    '../cinematics/specterTimings.ts',
    '../cinematics/specterLook.ts',
    '../cinematics/specterParticles.ts',
    '../cinematics/smokeTexture.ts',
    '../cinematics/cameraTimings.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
function sourceOf(name: string): string {
  const entry = Object.entries(PURE_SOURCES).find(([file]) => file.endsWith(`/${name}.ts`));
  if (!entry) throw new Error(`missing source ${name}`);
  return entry[1];
}
/** The text of one exported function, from its signature to the closing brace at column 0. */
function bodyOf(source: string, name: string): string {
  const code = withoutComments(source);
  const start = code.indexOf(`export function ${name}(`);
  if (start < 0) throw new Error(`missing function ${name}`);
  const rest = code.slice(start);
  const end = rest.search(/\n\}\r?\n/);
  if (end < 0) throw new Error(`unterminated function ${name}`);
  return rest.slice(0, end + 2);
}
function sameBytes(a: Float32Array, b: Float32Array): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}
function alphasOf(buffers: SpecterBuffers): number[] {
  const alphas: number[] = [];
  for (let i = 0; i < buffers.count; i++) alphas.push(buffers.shape[i * 3 + 1]!);
  return alphas;
}
/** Times of every kind, around and far beyond the ends. */
const timeArb = fc.oneof(
  fc.double({ noNaN: false }),
  fc.double({ min: -10, max: 12, noNaN: true }),
  fc.double({ min: 0, max: SPECTER_TOTAL, noNaN: true }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0, SPECTER_TOTAL, SPECTER_TOTAL - 1e-9, 3.4, 6.8),
);
const headingArb = fc.oneof(
  fc.double({ noNaN: false }),
  fc.double({ min: -10, max: 10, noNaN: true }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, Math.PI),
);
const smallCountArb = fc.integer({ min: 0, max: 80 });
const anyCountArb = fc.oneof(
  fc.integer({ min: -50, max: SPECTER_MAX_PUFFS + 500 }),
  fc.double({ noNaN: false }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, SPECTER_MAX_PUFFS, SPECTER_MAX_PUFFS + 1),
);
function evaluate(count: number, time: number, heading: number) {
  const seeds = createSpecterSeeds(count);
  const buffers = createSpecterBuffers(count);
  const active = writeSpecter(seeds, time, heading, buffers);
  return { seeds, buffers, active };
}
/** Mean position of the puffs that are visible, projected on the way the specter leaves. */
function meanAway(buffers: SpecterBuffers, heading: number): number {
  let sum = 0;
  let visible = 0;
  for (let i = 0; i < buffers.count; i++) {
    if (buffers.shape[i * 3 + 1]! <= 0) continue;
    sum += -Math.sin(heading) * buffers.positions[i * 3]! - Math.cos(heading) * buffers.positions[i * 3 + 2]!;
    visible++;
  }
  return visible === 0 ? 0 : sum / visible;
}describe('specter pure modules', () => {
  it('import no React, Three.js, DOM, store, timers or random source', () => {
    expect(Object.keys(PURE_SOURCES)).toHaveLength(5);
    for (const [file, source] of Object.entries(PURE_SOURCES)) {
      const code = withoutComments(source);
      expect(code, file).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*)['"]/);
      expect(code, file).not.toMatch(/from\s+['"][^'"]*\/store[^'"]*['"]/);
      expect(code, file).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame)\b/);
      expect(code, file).not.toMatch(/Math\.random/);
    }
  });

  it('allocates nothing in the bodies of writeSpecter and specterCenter', () => {
    const source = sourceOf('specterParticles');
    for (const name of ['writeSpecter', 'specterCenter']) {
      const body = bodyOf(source, name);
      expect(body.length, name).toBeGreaterThan(200);
      expect(body, name).not.toMatch(/\bnew\s/);
      expect(body, name).not.toMatch(/=>/);
      expect(body, name).not.toMatch(/\bfunction\b\s*\(/);
      expect(body, name).not.toMatch(/[=(,:]\s*\[/);
      expect(body, name).not.toMatch(/(=|\(|,|return)\s*\{/);
      expect(body, name).not.toMatch(/\.(map|filter|slice|concat|from|clone)\(/);
    }
  });
});

describe('specter constants', () => {
  it('chains the phases and ends at SPECTER_TOTAL', () => {
    const { gather, form, depart, vanish } = SPECTER_PHASES;
    expect(gather).toEqual({ start: 0, duration: 2.0 });
    expect(form).toEqual({ start: 2.0, duration: 1.4 });
    expect(depart).toEqual({ start: 3.4, duration: 3.4 });
    expect(vanish).toEqual({ start: 6.8, duration: 1.0 });
    expect(vanish.start + vanish.duration).toBeCloseTo(SPECTER_TOTAL, 12);
    expect(SPECTER_TOTAL).toBe(7.8);
  });
  it('has one source for the return time and the group B total', () => {
    expect(RETURN_SECONDS).toBe(CAMERA_TIMINGS.RETURN_SECONDS);
    expect(GROUP_B_TOTAL).toBeCloseTo(9.4, 12);
  });
  it('keeps budgets ordered by quality and within the cap, and the puff alpha soft', () => {
    expect(SPECTER_BUDGET.low).toBeLessThan(SPECTER_BUDGET.medium);
    expect(SPECTER_BUDGET.medium).toBeLessThan(SPECTER_BUDGET.high);
    expect(SPECTER_BUDGET.high).toBeLessThanOrEqual(SPECTER_MAX_PUFFS);
    expect(PUFF_ALPHA).toBeGreaterThan(0.2);
    expect(PUFF_ALPHA).toBeLessThanOrEqual(0.8);
    expect(SMOKE_TEXTURE_SIZE.low).toBeLessThan(SMOKE_TEXTURE_SIZE.high);
    expect(EMIT_END + PUFF_LIFE_MIN * 0).toBeLessThan(SPECTER_TOTAL);
  });
  it('takes the body color from a token: full black, not amber and not text', () => {
    expect(SPECTER_BODY_COLOR).toBe(TOKENS.color.specterBody);
    expect(hexToRgb(SPECTER_BODY_COLOR)).toEqual([0, 0, 0]);
    expect(relativeLuminance(SPECTER_BODY_COLOR)).toBe(0);
    expect(isAmberHue(SPECTER_BODY_COLOR)).toBe(false);
    expect(TEXT_TOKENS).not.toContain('specterBody');
  });
  it('fades a puff out near the camera and keeps the fade distances ordered', () => {
    expect(NEAR_FADE.start).toBeGreaterThan(0);
    expect(NEAR_FADE.end).toBeGreaterThan(NEAR_FADE.start);
  });
});describe('specter smoke', () => {
  it('Feature: graveyard-core, Property 82: The specter state is finite for any time', () => {
    fc.assert(
      fc.property(anyCountArb, headingArb, timeArb, (count, heading, time) => {
        const { buffers, active } = evaluate(count, time, heading);
        for (const value of buffers.positions) expect(Number.isFinite(value)).toBe(true);
        for (const value of buffers.shape) expect(Number.isFinite(value)).toBe(true);
        const alphas = alphasOf(buffers);
        for (const alpha of alphas) {
          expect(alpha).toBeGreaterThanOrEqual(0);
          expect(alpha).toBeLessThanOrEqual(PUFF_ALPHA + 1e-6);
        }
        expect(active).toBe(alphas.filter((alpha) => alpha > 0).length);
      }),
      { numRuns: 150 },
    );
  });
  it('Feature: graveyard-core, Property 83: The same time gives the same specter state', () => {
    fc.assert(
      fc.property(smallCountArb, headingArb, fc.array(timeArb, { minLength: 1, maxLength: 6 }), (count, heading, times) => {
        const seeds = createSpecterSeeds(count);
        const references = times.map((time) => {
          const fresh = createSpecterBuffers(count);
          writeSpecter(seeds, time, heading, fresh);
          return { positions: fresh.positions.slice(), shape: fresh.shape.slice() };
        });
        const shared = createSpecterBuffers(count);
        const order = [...times.keys(), ...[...times.keys()].reverse(), ...times.keys()];
        for (const index of order) {
          writeSpecter(seeds, times[index]!, heading, shared);
          expect(sameBytes(shared.positions, references[index]!.positions)).toBe(true);
          expect(sameBytes(shared.shape, references[index]!.shape)).toBe(true);
          writeSpecter(seeds, times[index]!, heading, shared);
          expect(sameBytes(shared.positions, references[index]!.positions)).toBe(true);
          expect(sameBytes(shared.shape, references[index]!.shape)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
  it('Feature: graveyard-core, Property 84: All smoke is gone after the end', () => {
    const goneArb = fc.oneof(
      fc.double({ min: SPECTER_TOTAL }),
      fc.double({ max: 0 }),
      fc.constantFrom(Number.NaN, Infinity, -Infinity, 0, -0, SPECTER_TOTAL),
    );
    fc.assert(
      fc.property(smallCountArb, headingArb, goneArb, (count, heading, time) => {
        const seeds = createSpecterSeeds(count);
        const buffers = createSpecterBuffers(count);
        writeSpecter(seeds, 5, 0, buffers);
        expect(writeSpecter(seeds, time, heading, buffers)).toBe(0);
        for (const alpha of alphasOf(buffers)) expect(alpha).toBe(0);
        for (const value of buffers.positions) expect(value).toBe(0);
      }),
      { numRuns: 150 },
    );
  });
  it('Feature: graveyard-core, Property 85: The active puff count never exceeds the cap', () => {
    fc.assert(
      fc.property(anyCountArb, headingArb, timeArb, (count, heading, time) => {
        const { buffers, active } = evaluate(count, time, heading);
        const cap = Math.min(Math.max(0, Math.trunc(count) || 0), SPECTER_MAX_PUFFS);
        expect(buffers.count).toBe(cap);
        expect(buffers.positions.length).toBe(cap * 3);
        expect(buffers.shape.length).toBe(cap * 3);
        expect(active).toBeLessThanOrEqual(cap);
      }),
      { numRuns: 150 },
    );
    for (const quality of ['low', 'medium', 'high'] as const) {
      expect(evaluate(SPECTER_BUDGET[quality], 3, 0).buffers.count).toBe(SPECTER_BUDGET[quality]);
    }
  });
  it('Feature: graveyard-core, Property 79 (pure part): The specter is harmless', () => {
    fc.assert(
      fc.property(smallCountArb, headingArb, timeArb, (count, heading, time) => {
        const { buffers } = evaluate(count, time, heading);
        for (const alpha of alphasOf(buffers)) {
          expect(alpha).toBeGreaterThanOrEqual(0);
          expect(alpha).toBeLessThanOrEqual(1);
        }
        for (const edge of [0, SPECTER_TOTAL, SPECTER_TOTAL + 5]) expect(evaluate(count, edge, heading).active).toBe(0);
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(fc.double({ min: -10, max: 10, noNaN: true }), (heading) => {
        const point: SpecterPoint = { x: 0, y: 0, z: 0 };
        let previous = 0;
        const steps = 156;
        for (let step = 0; step <= steps; step++) {
          specterCenter((SPECTER_TOTAL * step) / steps, heading, point);
          expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
          const distance = Math.hypot(point.x, point.y, point.z);
          expect(distance).toBeGreaterThanOrEqual(previous - 1e-9);
          previous = distance;
        }
        specterCenter(SPECTER_TOTAL, heading, point);
        expect(point.x * -Math.sin(heading) + point.z * -Math.cos(heading)).toBeGreaterThan(20);
        specterCenter(SPECTER_PHASES.depart.start, heading, point);
        expect(point.x).toBe(0);
        expect(point.z).toBe(0);
      }),
      { numRuns: 100 },
    );
    fc.assert(
      fc.property(timeArb, headingArb, (time, heading) => {
        const point = specterCenter(time, heading, { x: 0, y: 0, z: 0 });
        expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
      }),
      { numRuns: 100 },
    );
    expect(specterCenter.length).toBe(3);
    expect(withoutComments(sourceOf('specterParticles'))).not.toMatch(/player/i);
  });
  it('allocates seeds and buffers once and never replaces them', () => {
    const seeds = createSpecterSeeds(120);
    const buffers = createSpecterBuffers(120);
    const { traits } = seeds;
    const { positions, shape } = buffers;
    const traitCopy = traits.slice();
    for (const time of [0.3, 2.5, 5, 7.7, 9, -1]) writeSpecter(seeds, time, 0.7, buffers);
    expect(seeds.traits).toBe(traits);
    expect(buffers.positions).toBe(positions);
    expect(buffers.shape).toBe(shape);
    expect(sameBytes(traits, traitCopy)).toBe(true);
  });
  it('is deterministic: two seed sets of the same count are identical', () => {
    const a: SpecterSeeds = createSpecterSeeds(300);
    const b: SpecterSeeds = createSpecterSeeds(300);
    expect(sameBytes(a.traits, b.traits)).toBe(true);
  });
  it('lets every puff be born in [0, EMIT_END] and be gone by SPECTER_TOTAL', () => {
    const seeds = createSpecterSeeds(SPECTER_MAX_PUFFS);
    for (let i = 0; i < seeds.count; i++) {
      const birth = seeds.traits[i * SPECTER_TRAITS.stride + SPECTER_TRAITS.birth]!;
      const life = seeds.traits[i * SPECTER_TRAITS.stride + SPECTER_TRAITS.life]!;
      expect(birth).toBeGreaterThanOrEqual(0);
      expect(birth).toBeLessThanOrEqual(EMIT_END);
      expect(life).toBeGreaterThan(0);
      expect(birth + life).toBeLessThanOrEqual(SPECTER_TOTAL + 1e-5);
    }
  });
  it('has nothing left an instant before the end', () => {
    const { buffers } = evaluate(SPECTER_BUDGET.low, SPECTER_TOTAL - 1e-6, 0.4);
    for (const alpha of alphasOf(buffers)) expect(alpha).toBeLessThan(1e-3);
  });
  it('builds up from nothing, is thick while it hovers and departs, and thins out at the end', () => {
    const n = SPECTER_BUDGET.low;
    expect(evaluate(n, 0.001, 0.4).active).toBe(0);
    expect(evaluate(n, 1, 0.4).active).toBeGreaterThan(10);
    expect(evaluate(n, 3.3, 0.4).active).toBeGreaterThan(evaluate(n, 1, 0.4).active);
    expect(evaluate(n, 5, 0.4).active).toBeGreaterThan(n * 0.3);
    expect(evaluate(n, 7.5, 0.4).active).toBeLessThan(evaluate(n, 5, 0.4).active);
  });
  it('leaves a trail: smoke born early stays behind while the center moves on', () => {
    const heading = 0.9;
    const n = SPECTER_BUDGET.high;
    const seeds = createSpecterSeeds(n);
    const buffers = createSpecterBuffers(n);
    writeSpecter(seeds, 6.2, heading, buffers);
    const center = specterCenter(6.2, heading, { x: 0, y: 0, z: 0 });
    const reach = -Math.sin(heading) * center.x - Math.cos(heading) * center.z;
    let behind = 0;
    for (let i = 0; i < buffers.count; i++) {
      if (buffers.shape[i * 3 + 1]! <= 0) continue;
      const away = -Math.sin(heading) * buffers.positions[i * 3]! - Math.cos(heading) * buffers.positions[i * 3 + 2]!;
      if (away < reach - 5) behind++;
    }
    expect(behind).toBeGreaterThan(5);
  });
  it('moves the whole smoke away from the tomb front, along the heading turned around, while it departs', () => {
    const heading = 0.9;
    const early = evaluate(SPECTER_BUDGET.low, 3.4, heading).buffers;
    const late = evaluate(SPECTER_BUDGET.low, 6, heading).buffers;
    expect(meanAway(late, heading)).toBeGreaterThan(meanAway(early, heading));
  });
  it('makes puffs bigger as they age', () => {
    const seeds = createSpecterSeeds(SPECTER_BUDGET.low);
    const young = createSpecterBuffers(SPECTER_BUDGET.low);
    const old = createSpecterBuffers(SPECTER_BUDGET.low);
    writeSpecter(seeds, 3.0, 0, young);
    writeSpecter(seeds, 3.9, 0, old);
    let compared = 0;
    for (let i = 0; i < young.count; i++) {
      if (young.shape[i * 3 + 1]! > 0 && old.shape[i * 3 + 1]! > 0) {
        expect(old.shape[i * 3]!).toBeGreaterThanOrEqual(young.shape[i * 3]! - 1e-6);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(10);
  });
});
describe('smoke texture', () => {
  it('is deterministic, opaque in alpha, peaks at 255, and is empty at the corners', () => {
    const a = smokePixels(64);
    expect(Array.from(smokePixels(64))).toEqual(Array.from(a));
    expect(a).toHaveLength(64 * 64 * 4);
    expect(Math.max(...Array.from(a).filter((_, index) => index % 4 === 0))).toBe(255);
    for (let index = 3; index < a.length; index += 4) expect(a[index]).toBe(255);
    for (const [x, y] of [[0, 0], [63, 0], [0, 63], [63, 63]] as const) expect(a[(y * 64 + x) * 4]).toBe(0);
  });
  it('is ragged and mottled: the middle is not one flat value', () => {
    const pixels = smokePixels(64);
    const values = new Set<number>();
    for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) values.add(pixels[(y * 64 + x) * 4]!);
    expect(values.size).toBeGreaterThan(8);
  });
  it('holds a bad size to a safe range', () => {
    expect(smokePixels(Number.NaN)).toHaveLength(8 * 8 * 4);
    expect(smokePixels(100000)).toHaveLength(512 * 512 * 4);
  });
});