/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { comfortFlags } from '../domain/comfort';
import { mulberry32 } from '../world/atmosphere/rng';
import { SCARE, createScareState, scareAllowed, shakeEnvelope, stepScare } from '../interaction/scareDirector';
import type { ScareInput } from '../interaction/scareDirector';
import { MODULE_ENABLED } from '../world/atmosphere/budget';

const SOURCES = import.meta.glob<string>(['../interaction/scareDirector.ts', '../interaction/ShakeApplier.tsx', '../interaction/PlayerController.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const pure = SOURCES['../interaction/scareDirector.ts'] as string;
const applier = SOURCES['../interaction/ShakeApplier.tsx'] as string;
const controller = SOURCES['../interaction/PlayerController.tsx'] as string;

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const stepArb = fc.oneof(fc.double({ min: 0, max: 0.05, noNaN: true }), fc.constantFrom(0, 0.1, 1, 50, 1e6, -1, Number.NaN, Number.POSITIVE_INFINITY));
const inputArb = fc.record({
  exploring: fc.boolean(),
  bookClosed: fc.boolean(),
  sequenceRunning: fc.boolean(),
  shakesEnabled: fc.boolean(),
  walking: fc.boolean(),
});
const OPEN: ScareInput = { exploring: true, bookClosed: true, sequenceRunning: false, shakesEnabled: true, walking: true };
/** Mostly allowed and walking, so that moments really happen in a run. */
const livelyInputArb = fc.oneof(
  { weight: 8, arbitrary: fc.constant(OPEN) },
  { weight: 1, arbitrary: inputArb },
);
const runArb = (inputs: fc.Arbitrary<ScareInput>) =>
  fc.record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    steps: fc.array(fc.tuple(fc.oneof(fc.constant(0.05), stepArb), inputs), { minLength: 1, maxLength: 3000 }),
  });

function clamped(delta: number): number {
  return delta > 0 ? Math.min(delta, SCARE.maxStep) : 0;
}

describe('scare director', () => {
  // Feature: graveyard-core, Property 63: Scare moments happen only where allowed
  it('has offset exactly zero and no moment unless exploring, book closed, no sequence and shakes on; starts only while walking', () => {
    fc.assert(
      fc.property(runArb(livelyInputArb), ({ seed, steps }) => {
        const state = createScareState(mulberry32(seed));
        for (const [delta, input] of steps) {
          const wasActive = state.active;
          stepScare(state, delta, input);
          if (!scareAllowed(input)) {
            expect(state.active).toBe(false);
            expect(Object.is(state.pitch, 0)).toBe(true);
            expect(Object.is(state.roll, 0)).toBe(true);
          }
          if (state.active && !wasActive) expect(input.walking).toBe(true);
          if (!state.active) {
            expect(Object.is(state.pitch, 0)).toBe(true);
            expect(Object.is(state.roll, 0)).toBe(true);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: graveyard-core, Property 64: The shake is bounded and smooth
  it('keeps the envelope in [0, 1] and zero at both ends, the offset under the peak, and changes smoothly', () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 5, noNaN: true }), fc.double({ min: 2, max: 3, noNaN: true }), (seconds, duration) => {
        const level = shakeEnvelope(seconds, duration);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
        expect(shakeEnvelope(0, duration)).toBe(0);
        expect(shakeEnvelope(duration, duration)).toBe(0);
        expect(shakeEnvelope(duration / 2, duration)).toBe(1);
      }),
      { numRuns: 200 },
    );
    fc.assert(
      fc.property(runArb(fc.constant(OPEN)), ({ seed, steps }) => {
        const state = createScareState(mulberry32(seed));
        let last = { pitch: 0, roll: 0 };
        for (const [delta, input] of steps) {
          stepScare(state, delta, input);
          expect(Math.abs(state.pitch)).toBeLessThanOrEqual(SCARE.peak);
          expect(Math.abs(state.roll)).toBeLessThanOrEqual(SCARE.peak);
          const limit = SCARE.peak * (Math.PI * 2 * SCARE.maxHz + 1.5 / SCARE.ramp) * clamped(delta) * 1.05 + 1e-9;
          expect(Math.abs(state.pitch - last.pitch)).toBeLessThanOrEqual(limit);
          expect(Math.abs(state.roll - last.roll)).toBeLessThanOrEqual(limit);
          last = { pitch: state.pitch, roll: state.roll };
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: graveyard-core, Property 65: Scare cooldown and duration
  it('lasts 2 to 3 seconds, runs one at a time, waits out the cooldown, and is the same for the same seed', () => {
    fc.assert(
      fc.property(runArb(fc.constant(OPEN)), ({ seed, steps }) => {
        const state = createScareState(mulberry32(seed));
        const again = createScareState(mulberry32(seed));
        let clock = 0;
        let startedAt = Number.NaN;
        let endedAt = Number.NEGATIVE_INFINITY;
        for (const [delta, input] of steps) {
          const wasActive = state.active;
          clock += clamped(delta);
          stepScare(state, delta, input);
          stepScare(again, delta, input);
          expect(again.pitch).toBe(state.pitch);
          expect(again.active).toBe(state.active);
          if (state.active && !wasActive) {
            expect(clock - endedAt).toBeGreaterThanOrEqual(SCARE.cooldown - 1e-6);
            expect(state.duration).toBeGreaterThanOrEqual(SCARE.minDuration);
            expect(state.duration).toBeLessThanOrEqual(SCARE.maxDuration);
            startedAt = clock;
          }
          if (!state.active && wasActive) {
            expect(clock - startedAt).toBeLessThanOrEqual(SCARE.maxDuration + SCARE.maxStep + 1e-6);
            endedAt = clock;
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it('waits 10 to 30 seconds of walking before the first moment, and does not count standing still', () => {
    for (let seed = 0; seed < 30; seed += 1) {
      const state = createScareState(mulberry32(seed));
      for (let t = 0; t < 200; t += 0.1) stepScare(state, 0.1, { ...OPEN, walking: false });
      expect(state.active).toBe(false);
      let walked = 0;
      while (!state.active && walked < 60) {
        stepScare(state, 0.1, OPEN);
        walked += 0.1;
      }
      expect(walked).toBeGreaterThanOrEqual(SCARE.minWalk - 0.2);
      expect(walked).toBeLessThanOrEqual(SCARE.maxWalk + 0.2);
    }
  });

  it('ramps out within 0.4 seconds when the player stops, and ends in that step when a condition fails', () => {
    const state = createScareState(mulberry32(5));
    while (!state.active) stepScare(state, 0.1, OPEN);
    for (let i = 0; i < 6; i += 1) stepScare(state, 0.1, OPEN);
    expect(state.active).toBe(true);
    for (let i = 0; i < 4; i += 1) stepScare(state, 0.1, { ...OPEN, walking: false });
    expect(state.active).toBe(false);
    expect(Object.is(state.pitch, 0)).toBe(true);
    const other = createScareState(mulberry32(5));
    while (!other.active) stepScare(other, 0.1, OPEN);
    stepScare(other, 0.1, { ...OPEN, exploring: false });
    expect(other.active).toBe(false);
    expect(Object.is(other.pitch, 0) && Object.is(other.roll, 0)).toBe(true);
  });

  it('never starts in calm mode or with reduced animations, through the real comfort flags', () => {
    for (const prefs of [
      { calmMode: true, reducedMotion: false },
      { calmMode: false, reducedMotion: true },
      { calmMode: true, reducedMotion: true },
    ]) {
      const { shakes } = comfortFlags(prefs);
      const state = createScareState(mulberry32(9));
      for (let t = 0; t < 600; t += 0.1) {
        expect(stepScare(state, 0.1, { ...OPEN, shakesEnabled: shakes })).toBe(false);
        expect(state.active).toBe(false);
      }
    }
    const { shakes } = comfortFlags({ calmMode: false, reducedMotion: false });
    const state = createScareState(mulberry32(9));
    let started = false;
    for (let t = 0; t < 600; t += 0.1) {
      stepScare(state, 0.1, { ...OPEN, shakesEnabled: shakes });
      if (state.active) started = true;
    }
    expect(started).toBe(true);
  });

  it('can ask for a whisper when a moment starts, and only then', () => {
    let whispers = 0;
    let starts = 0;
    for (let seed = 0; seed < 40; seed += 1) {
      const state = createScareState(mulberry32(seed));
      for (let t = 0; t < 120; t += 0.1) {
        const wasActive = state.active;
        const whisper = stepScare(state, 0.1, OPEN);
        if (state.active && !wasActive) starts += 1;
        if (whisper) {
          whispers += 1;
          expect(state.active && !wasActive).toBe(true);
        }
      }
    }
    expect(starts).toBeGreaterThan(0);
    expect(whispers).toBeGreaterThan(0);
    expect(whispers).toBeLessThanOrEqual(starts);
  });

  it('is switched on, imports nothing from React, Three.js or the DOM, and allocates nothing in frame callbacks', () => {
    expect(MODULE_ENABLED.scares).toBe(true);
    expect(pure).not.toMatch(/from '(react|three|@react-three)|document\.|window\.|setTimeout|setInterval|requestAnimationFrame/);
    const step = withoutComments(pure).slice(withoutComments(pure).indexOf('export function stepScare'));
    expect(step).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
    const frame = withoutComments(applier);
    const body = frame.slice(frame.indexOf('useFrame('), frame.indexOf('useEffect('));
    expect(body).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
    expect(withoutComments(applier)).not.toMatch(/camera/);
  });

  it('is added to the camera after the look is written, by assignment', () => {
    expect(controller).toMatch(/camera\.rotation\.set\(state\.look\.pitch \+ shakeOffset\.pitch, state\.look\.yaw, shakeOffset\.roll\)/);
    expect(controller).not.toMatch(/applyLook\([^)]*shakeOffset/);
  });
});
