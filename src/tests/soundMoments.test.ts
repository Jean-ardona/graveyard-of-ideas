/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { BOOK_CLOSE_SOUND_COVER, BOOK_CLOSE_SOUND_LEAD, bookCloseSoundDue } from '../book/bookSequence';
import type { BookPhase } from '../book/bookSequence';
import { EMBERS_SECONDS, GHOST_RELEASE_SECONDS, ghostReleaseBetween, sequenceSeconds } from '../cinematics/resurrectionTimeline';
import { SEQUENCE_TIMINGS } from '../book/bookTimings';
import { SPECTER_PHASES } from '../cinematics/specterTimings';
import { FIRST_STEP_SHARE, FOOTSTEP_SECONDS, createFootsteps, stepFootsteps } from '../interaction/footsteps';
import { cancelCue, emitCue, subscribeCueCancels, subscribeCues } from '../world/atmosphere/cues';
import { FIRST_GHOSTS_SECONDS, GHOSTS_GAP, createGhostAmbience, stepGhostAmbience } from '../world/atmosphere/ghostAmbience';
import { mulberry32 } from '../world/atmosphere/rng';
import { PATHS } from '../world/config';
import { isOnPath, samplePath } from '../world/layout';

const SOURCES = import.meta.glob<string>(['../interaction/footsteps.ts', '../world/atmosphere/ghostAmbience.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const PHASES: BookPhase[] = ['closed', 'lifting', 'approaching', 'coverOpening', 'open', 'closing'];

describe('footsteps', () => {
  /** Times (s) at which footsteps sound over `seconds` of 60 fps frames. */
  function stepTimes(seconds: number, moving: boolean, sprinting: boolean): number[] {
    const state = createFootsteps();
    const times: number[] = [];
    for (let frame = 1; frame <= seconds * 60; frame += 1) if (stepFootsteps(state, 1 / 60, moving, sprinting)) times.push(frame / 60);
    return times;
  }

  it('sound every 1.2 s walking and every 0.65 s sprinting, and never while still', () => {
    for (const [sprinting, interval] of [
      [false, FOOTSTEP_SECONDS.walk],
      [true, FOOTSTEP_SECONDS.sprint],
    ] as const) {
      const times = stepTimes(20, true, sprinting);
      for (let index = 1; index < times.length; index += 1) {
        expect((times[index] as number) - (times[index - 1] as number)).toBeCloseTo(interval, 1);
      }
      expect(times.length).toBeGreaterThanOrEqual(Math.floor(20 / interval));
    }
    expect(FOOTSTEP_SECONDS.walk).toBe(1.2);
    expect(FOOTSTEP_SECONDS.sprint).toBe(0.65);
    // Standing still, or walking into a wall (no movement), is silent.
    expect(stepTimes(20, false, false)).toEqual([]);
  });

  it('gives the first step soon after the player starts to move, and never two in one frame', () => {
    const first = stepTimes(5, true, false)[0] ?? Infinity;
    expect(first).toBeLessThanOrEqual(FOOTSTEP_SECONDS.walk * (1 - FIRST_STEP_SHARE) + 0.02);
    fc.assert(
      fc.property(
        fc.array(fc.record({ dt: fc.oneof(fc.double({ min: -2, max: 5 }), fc.constantFrom(Number.NaN, Infinity)), moving: fc.boolean(), sprinting: fc.boolean() }), { maxLength: 200 }),
        (frames) => {
          const s = createFootsteps();
          for (const { dt, moving, sprinting } of frames) {
            stepFootsteps(s, dt, moving, sprinting);
            expect(Number.isFinite(s.elapsed)).toBe(true);
            expect(s.elapsed).toBeGreaterThanOrEqual(0);
            expect(s.elapsed).toBeLessThan(FOOTSTEP_SECONDS.walk);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('distant ghosts', () => {
  it('come first after 30 seconds, then every few minutes, and wait while the player is busy', () => {
    expect(FIRST_GHOSTS_SECONDS).toBe(30);
    const state = createGhostAmbience(mulberry32(7));
    let elapsed = 0;
    const times: number[] = [];
    for (let frame = 0; frame < 20 * 60 * 10; frame += 1) {
      elapsed += 0.1;
      if (stepGhostAmbience(state, 0.1, true)) times.push(elapsed);
    }
    expect(times[0]).toBeGreaterThanOrEqual(FIRST_GHOSTS_SECONDS - 0.2);
    expect(times[0]).toBeLessThanOrEqual(FIRST_GHOSTS_SECONDS + 0.2);
    for (let index = 1; index < times.length; index += 1) {
      const gap = (times[index] as number) - (times[index - 1] as number);
      expect(gap).toBeGreaterThanOrEqual(GHOSTS_GAP.min - 0.2);
      expect(gap).toBeLessThanOrEqual(GHOSTS_GAP.max + 0.2);
    }
    // Due while the player reads: it waits, then comes once, at the first moment back.
    const busy = createGhostAmbience(mulberry32(3));
    let heard = 0;
    for (let frame = 0; frame < (FIRST_GHOSTS_SECONDS + 60) * 10; frame += 1) if (stepGhostAmbience(busy, 0.1, false)) heard += 1;
    expect(heard).toBe(0);
    expect(stepGhostAmbience(busy, 0.1, true)).toBe(true);
    expect(stepGhostAmbience(busy, 0.1, true)).toBe(false);
  });

  it('never comes twice from one long or bad frame step', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.double({ min: -10, max: 1e6 }), fc.constantFrom(Number.NaN, Infinity)), { maxLength: 100 }), (steps) => {
        const state = createGhostAmbience(mulberry32(1));
        let heard = 0;
        for (const dt of steps) if (stepGhostAmbience(state, dt, true)) heard += 1;
        // Each step counts at most 0.1 s, so 100 steps can never reach even the first time.
        expect(heard).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it('keeps both rules pure', () => {
    for (const [file, source] of Object.entries(SOURCES)) {
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/^import\s/m);
      expect(code, file).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|Math\.random)\b/);
    }
  });
});

describe('the moments a recording marks', () => {
  it('starts the book sound half a second before the cover shuts, once per close, never while opening', () => {
    // Walk a real front-cover close: the cover progress eases from 1 to 0 over coverSeconds.
    const ease = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
    let fired = -1;
    let before = 1;
    for (let frame = 1; frame <= SEQUENCE_TIMINGS.coverSeconds * 60; frame += 1) {
      const left = SEQUENCE_TIMINGS.coverSeconds - frame / 60;
      const after = ease(Math.max(0, left) / SEQUENCE_TIMINGS.coverSeconds);
      if (bookCloseSoundDue('closing', before, left <= 0 ? 'closed' : 'closing', after)) {
        expect(fired).toBe(-1);
        fired = Math.max(0, left);
      }
      before = after;
    }
    expect(fired).toBeCloseTo(BOOK_CLOSE_SOUND_LEAD, 1);
    // A close that starts with the cover scrubbed nearly shut still sounds, at once; a cover that never opened does not.
    expect(bookCloseSoundDue('open', 1, 'closing', BOOK_CLOSE_SOUND_COVER / 2)).toBe(true);
    expect(bookCloseSoundDue('approaching', 0, 'closing', 0)).toBe(false);
    fc.assert(
      fc.property(fc.constantFrom(...PHASES), fc.double({ min: 0, max: 1 }), fc.constantFrom(...PHASES), fc.double({ min: 0, max: 1 }), (pb, before, pa, after) => {
        if (!bookCloseSoundDue(pb, before, pa, after)) return;
        expect(['closing', 'closed']).toContain(pa);
        expect(after).toBeLessThanOrEqual(BOOK_CLOSE_SOUND_COVER);
      }),
    );
  });

  it('starts the specter sound three seconds before it forms, once per resurrection, while the book still burns', () => {
    expect(GHOST_RELEASE_SECONDS).toBeCloseTo(EMBERS_SECONDS + SPECTER_PHASES.form.start - 3, 9);
    expect(GHOST_RELEASE_SECONDS).toBeLessThan(EMBERS_SECONDS);
    // A whole run in 60 fps steps: the embers fraction, then group B.
    let count = 0;
    let before = 0;
    for (let frame = 1; frame <= 12 * 60; frame += 1) {
      const t = frame / 60;
      const after = sequenceSeconds({ embers: Math.min(1, t / EMBERS_SECONDS), groupBTime: Math.max(0, t - EMBERS_SECONDS) });
      if (ghostReleaseBetween(before, after)) count += 1;
      before = after;
    }
    expect(count).toBe(1);
    expect(ghostReleaseBetween(Number.NaN, Number.NaN)).toBe(false);
    expect(sequenceSeconds({ embers: Number.NaN, groupBTime: -4 })).toBe(0);
  });

  it('tells the paving from the grass by the width of each path', () => {
    for (const path of PATHS) {
      const middle = samplePath(path)[10];
      if (middle === undefined) continue;
      expect(isOnPath(middle.x, middle.z)).toBe(true);
    }
    expect(isOnPath(-27, -27)).toBe(false);
  });

  it('carries cancellations to their own listeners only', () => {
    const played = vi.fn();
    const cancelled = vi.fn();
    const stopPlay = subscribeCues(played);
    const stopCancel = subscribeCueCancels(cancelled);
    cancelCue('ghostReleased');
    emitCue('bookClose');
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(cancelled).toHaveBeenCalledWith('ghostReleased');
    expect(played).toHaveBeenCalledTimes(1);
    stopPlay();
    stopCancel();
    cancelCue('ghostReleased');
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});
