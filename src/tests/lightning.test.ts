/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { comfortFlags } from '../domain/comfort';
import { emitCue, subscribeCues } from '../world/atmosphere/cues';
import { LIGHT_BASE } from '../world/config';
import { MODULE_ENABLED } from '../world/atmosphere/budget';
import { mulberry32 } from '../world/atmosphere/rng';
import {
  FLASH_SECONDS,
  GAP_MAX,
  GAP_MIN,
  MAX_BOOST,
  MAX_GAIN,
  MAX_STEP,
  MAX_THUNDER_DELAY,
  MIN_GAIN,
  MIN_INTERVAL,
  RISE_SECONDS,
  createLightning,
  lightningMultiplier,
  stepLightning,
  thunderDelaySeconds,
  thunderGain,
} from '../world/atmosphere/lightning';

const stepArb = fc.oneof(
  fc.double({ min: 0, max: 0.05, noNaN: true }),
  fc.constantFrom(0, 0.1, 1, 30, 1e6, -1, Number.NaN, Number.POSITIVE_INFINITY),
);
const runArb = fc.record({
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  steps: fc.array(fc.tuple(stepArb, fc.boolean()), { minLength: 1, maxLength: 4000 }),
});
const distanceArb = fc.oneof(fc.double({ min: 0, max: 1e5, noNaN: true }), fc.constantFrom(0, -5, Number.NaN, Number.POSITIVE_INFINITY, 1e300));

describe('lightning', () => {
  // Feature: graveyard-core, Property 60: Lightning respects the flash limits
  it('starts flashes at least MIN_INTERVAL apart, keeps the multiplier in [1, 1.6] and exactly 1 outside a flash, and never starts when not allowed', () => {
    fc.assert(
      fc.property(runArb, ({ seed, steps }) => {
        const state = createLightning(mulberry32(seed));
        let lastStart = state.lastStart;
        const starts: number[] = [];
        for (const [delta, allowed] of steps) {
          stepLightning(state, delta, allowed);
          if (state.lastStart !== lastStart) {
            expect(allowed).toBe(true);
            starts.push(state.lastStart);
            lastStart = state.lastStart;
          }
          expect(state.multiplier).toBeGreaterThanOrEqual(1);
          expect(state.multiplier).toBeLessThanOrEqual(1 + MAX_BOOST);
          if (state.flashTime < 0) expect(state.multiplier).toBe(1);
          if (!allowed) {
            expect(state.multiplier).toBe(1);
            expect(state.flashTime).toBe(-1);
          }
        }
        for (let i = 1; i < starts.length; i += 1) {
          expect((starts[i] as number) - (starts[i - 1] as number)).toBeGreaterThanOrEqual(MIN_INTERVAL);
          expect((starts[i] as number) - (starts[i - 1] as number)).toBeGreaterThanOrEqual(1);
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: graveyard-core, Property 61: Thunder follows the flash by the distance delay
  it('delays thunder by min(distance / 343, 12) seconds and gives it a gain in [0.05, 0.6] that never grows with distance', () => {
    fc.assert(
      fc.property(distanceArb, distanceArb, (a, b) => {
        const delay = thunderDelaySeconds(a);
        expect(delay).toBeGreaterThanOrEqual(0);
        expect(delay).toBeLessThanOrEqual(MAX_THUNDER_DELAY);
        if (a > 0 && Number.isFinite(a)) expect(delay).toBe(Math.min(a / 343, 12));
        const gain = thunderGain(a);
        expect(gain).toBeGreaterThanOrEqual(MIN_GAIN);
        expect(gain).toBeLessThanOrEqual(MAX_GAIN);
        if (a > 0 && b > 0 && a <= b) expect(thunderGain(b)).toBeLessThanOrEqual(thunderGain(a));
      }),
      { numRuns: 200 },
    );
  });

  it('delivers each thunder after its flash, once, and never when the run was not allowed', () => {
    fc.assert(
      fc.property(runArb, ({ seed, steps }) => {
        const state = createLightning(mulberry32(seed));
        let flashes = 0;
        let thunders = 0;
        let lastStart = state.lastStart;
        for (const [delta, allowed] of steps) {
          const thunder = stepLightning(state, delta, allowed);
          if (state.lastStart !== lastStart) {
            flashes += 1;
            lastStart = state.lastStart;
          }
          if (thunder) {
            thunders += 1;
            expect(allowed).toBe(true);
            expect(thunders).toBeLessThanOrEqual(flashes);
            expect(state.thunderGain).toBeGreaterThanOrEqual(MIN_GAIN);
            expect(state.thunderGain).toBeLessThanOrEqual(MAX_GAIN);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it('makes one smooth pulse: 1 at both ends, the peak 1.6 at the end of the rise, and no second peak', () => {
    expect(lightningMultiplier(0)).toBe(1);
    expect(lightningMultiplier(-1)).toBe(1);
    expect(lightningMultiplier(FLASH_SECONDS)).toBe(1);
    expect(lightningMultiplier(Number.NaN)).toBe(1);
    expect(lightningMultiplier(RISE_SECONDS)).toBeCloseTo(1 + MAX_BOOST, 12);
    let last = 1;
    for (let t = 0; t <= RISE_SECONDS; t += 0.005) {
      expect(lightningMultiplier(t)).toBeGreaterThanOrEqual(last - 1e-12);
      last = lightningMultiplier(t);
    }
    for (let t = RISE_SECONDS; t < FLASH_SECONDS; t += 0.005) {
      expect(lightningMultiplier(t)).toBeLessThanOrEqual(last + 1e-12);
      last = lightningMultiplier(t);
    }
  });

  it('draws gaps between GAP_MIN and GAP_MAX and does not flash at once when allowed again', () => {
    const state = createLightning(mulberry32(7));
    stepLightning(state, 0.016, true);
    expect(state.nextAt - state.clock).toBeGreaterThanOrEqual(GAP_MIN - 0.02);
    expect(state.nextAt - state.clock).toBeLessThanOrEqual(GAP_MAX);
    for (let t = 0; t < 400; t += 0.1) stepLightning(state, 0.1, false);
    expect(state.flashTime).toBe(-1);
    stepLightning(state, 0.1, true);
    expect(state.flashTime).toBe(-1);
  });

  it('ends a flash in progress at exactly 1 when flashes stop being allowed', () => {
    const state = createLightning(mulberry32(3));
    let guard = 0;
    while (state.flashTime < 0 && guard++ < 10000) stepLightning(state, MAX_STEP, true);
    expect(state.flashTime).toBeGreaterThanOrEqual(0);
    stepLightning(state, 0.03, true);
    expect(state.multiplier).toBeGreaterThan(1);
    stepLightning(state, 0.03, false);
    expect(state.multiplier).toBe(1);
    expect(state.flashTime).toBe(-1);
  });

  it('never flashes or thunders in calm mode or with reduced animations, through the real comfort flags', () => {
    const heard = vi.fn();
    const stop = subscribeCues(heard);
    for (const prefs of [
      { calmMode: true, reducedMotion: false },
      { calmMode: false, reducedMotion: true },
      { calmMode: true, reducedMotion: true },
    ]) {
      const { flashes } = comfortFlags(prefs);
      const state = createLightning(mulberry32(11));
      for (let t = 0; t < 3000; t += 0.1) {
        if (stepLightning(state, 0.1, flashes)) emitCue('thunder', state.thunderGain);
        expect(state.multiplier).toBe(1);
      }
    }
    expect(heard).not.toHaveBeenCalled();
    const state = createLightning(mulberry32(11));
    const { flashes } = comfortFlags({ calmMode: false, reducedMotion: false });
    let flashed = false;
    for (let t = 0; t < 3000; t += 0.1) {
      if (stepLightning(state, 0.1, flashes)) emitCue('thunder', state.thunderGain);
      if (state.multiplier > 1) flashed = true;
    }
    expect(flashed).toBe(true);
    expect(heard).toHaveBeenCalled();
    stop();
  });

  it('is on in the module switches', () => {
    expect(MODULE_ENABLED.lightning).toBe(true);
    expect(LIGHT_BASE.ambient).toBeGreaterThan(0);
  });
});
