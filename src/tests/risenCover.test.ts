/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_FRAME_DELTA } from '../cinematics/burialTimeline';
import { RISEN_COVER, coverAngle, createRisenCover, pagesAllowed, tickRisenCover } from '../cinematics/risenCover';
import type { CoverDirection } from '../cinematics/risenCover';

const SOURCE = Object.values(
  import.meta.glob<string>('../cinematics/risenCover.ts', { query: '?raw', import: 'default', eager: true }),
)[0];

const RUNS = { numRuns: 200 };
const MAX_STEP = MAX_FRAME_DELTA / RISEN_COVER.seconds;
const EPSILON = 1e-9;

const dtArb = fc.oneof(
  fc.constant(0),
  fc.constant(Number.NaN),
  fc.constant(Number.POSITIVE_INFINITY),
  fc.constant(Number.NEGATIVE_INFINITY),
  fc.double({ min: -5, max: 0, noNaN: true }),
  fc.double({ min: 0, max: MAX_FRAME_DELTA, noNaN: true }),
  fc.double({ min: MAX_FRAME_DELTA, max: 10, noNaN: true }),
);
const directionArb = fc.constantFrom<CoverDirection>('open', 'close');
const stepArb = fc.record({ direction: directionArb, dt: dtArb, instant: fc.boolean() });

describe('risenCover', () => {
  it('Feature: graveyard-core, Property 101: The cover sequence is bounded, ordered and instant when reduced', () => {
    // Bounded, at most one clamped step per call, pages only when fully open, instant reaches the target.
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 80 }), (steps) => {
        const state = createRisenCover();
        for (const { direction, dt, instant } of steps) {
          const before = state.t;
          tickRisenCover(state, direction, dt, instant);
          expect(state.t).toBeGreaterThanOrEqual(0);
          expect(state.t).toBeLessThanOrEqual(1);
          if (instant) expect(state.t).toBe(direction === 'open' ? 1 : 0);
          else expect(Math.abs(state.t - before)).toBeLessThanOrEqual(MAX_STEP + EPSILON);
          if (!instant && direction === 'open') expect(state.t).toBeGreaterThanOrEqual(before);
          if (!instant && direction === 'close') expect(state.t).toBeLessThanOrEqual(before);
          expect(pagesAllowed(state)).toBe(state.t === 1);
          const angle = coverAngle(state);
          expect(angle).toBeGreaterThanOrEqual(0);
          expect(angle).toBeLessThanOrEqual(1);
        }
      }),
      RUNS,
    );

    // The same total time split differently below the clamp gives the same t.
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: MAX_FRAME_DELTA, noNaN: true }), { minLength: 1, maxLength: 20 }),
        directionArb,
        (dts, direction) => {
          const split = createRisenCover();
          const whole = createRisenCover();
          if (direction === 'close') {
            split.t = 1;
            whole.t = 1;
          }
          for (const dt of dts) tickRisenCover(split, direction, dt, false);
          let left = dts.reduce((sum, dt) => sum + dt, 0);
          while (left > 0) {
            const dt = Math.min(left, MAX_FRAME_DELTA);
            tickRisenCover(whole, direction, dt, false);
            left -= dt;
          }
          expect(split.t).toBeCloseTo(whole.t, 8);
        },
      ),
      RUNS,
    );

    // A reversal retraces the same values: no jump.
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: MAX_FRAME_DELTA, noNaN: true }), { minLength: 1, maxLength: 12 }), (dts) => {
        const state = createRisenCover();
        const seen: number[] = [state.t];
        for (const dt of dts) {
          tickRisenCover(state, 'open', dt, false);
          seen.push(state.t);
        }
        for (let i = dts.length - 1; i >= 0; i--) {
          tickRisenCover(state, 'close', dts[i] as number, false);
          expect(state.t).toBeCloseTo(seen[i] as number, 8);
        }
      }),
      RUNS,
    );
  });

  it('opens in 0.8 s of clamped frames and closes the same way', () => {
    const state = createRisenCover();
    const frames = Math.round(RISEN_COVER.seconds / MAX_FRAME_DELTA);
    for (let i = 0; i < frames - 1; i++) tickRisenCover(state, 'open', MAX_FRAME_DELTA, false);
    expect(pagesAllowed(state)).toBe(false);
    tickRisenCover(state, 'open', MAX_FRAME_DELTA, false);
    expect(state.t).toBe(1);
    expect(coverAngle(state)).toBe(1);
    for (let i = 0; i < frames; i++) tickRisenCover(state, 'close', MAX_FRAME_DELTA, false);
    expect(state.t).toBe(0);
    expect(coverAngle(state)).toBe(0);
  });

  it('counts NaN, negative and infinite steps as zero', () => {
    const state = createRisenCover();
    for (const dt of [Number.NaN, -1, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      tickRisenCover(state, 'open', dt, false);
      expect(state.t).toBe(0);
    }
  });

  it('mutates the state in place', () => {
    const state = createRisenCover();
    const same = state;
    tickRisenCover(state, 'open', 0.05, false);
    expect(state).toBe(same);
    expect(state.t).toBeGreaterThan(0);
  });

  it('imports no React, Three.js, DOM, store or timers and never draws a random number', () => {
    expect(SOURCE).toBeTruthy();
    const code = (SOURCE ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*|zustand)['"]/);
    expect(code).not.toMatch(/\/store\//);
    expect(code).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|localStorage)\b/);
    expect(code).not.toMatch(/Math\.random/);
  });
});
