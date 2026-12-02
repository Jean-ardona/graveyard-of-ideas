/**
 * When the distant ghosts are heard. Pure: no React, Three.js, DOM, store or timers; the randomness comes
 * from the seeded generator it is given. The first time comes 30 seconds after the sound starts, then
 * again every few minutes. The clock runs all the time, but a ghost that is due waits until the player is
 * exploring (not in a book, a cinematic, the intro or the menu), and frame steps are clamped, so a pause or a
 * long frame never brings two at once.
 */

/** Seconds before the first time. */
export const FIRST_GHOSTS_SECONDS = 30;
/** Seconds between two times, drawn in this range. */
export const GHOSTS_GAP = { min: 240, max: 360 } as const;
/** Longest frame step that counts, in seconds. */
const MAX_STEP = 0.1;

export interface GhostAmbience {
  /** Seconds until the ghosts are due; at or below 0 they are due. */
  remaining: number;
  readonly random: () => number;
}

export function createGhostAmbience(random: () => number): GhostAmbience {
  return { remaining: FIRST_GHOSTS_SECONDS, random };
}

/** Advances by `dt` seconds. Returns true when the ghosts are heard now; only then is the next gap drawn. */
export function stepGhostAmbience(state: GhostAmbience, dt: number, allowed: boolean): boolean {
  const step = dt > 0 ? (dt < MAX_STEP ? dt : MAX_STEP) : 0;
  if (state.remaining > 0) state.remaining -= step;
  if (state.remaining > 0 || !allowed) return false;
  const draw = state.random();
  const share = Number.isFinite(draw) ? Math.max(0, Math.min(1, draw)) : 0.5;
  state.remaining = GHOSTS_GAP.min + (GHOSTS_GAP.max - GHOSTS_GAP.min) * share;
  return true;
}
