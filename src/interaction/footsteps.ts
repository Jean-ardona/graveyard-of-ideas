/**
 * When a footstep sounds. Pure: no React, Three.js, DOM, store or timers. While the player really moves
 * (not standing still, not walking into a wall) a footstep falls every `FOOTSTEP_SECONDS`, longer apart when
 * walking than when sprinting. The first one comes soon after the player starts to move.
 */

/** Seconds between two footsteps, walking and sprinting. */
export const FOOTSTEP_SECONDS = { walk: 1.2, sprint: 0.65 } as const;
/** Share of the interval already gone when the player starts to move, so the first step is quick. */
export const FIRST_STEP_SHARE = 0.6;
/** Longest frame step that counts, in seconds: a pause never owes a burst of steps. */
const MAX_STEP = 0.1;

export interface FootstepState {
  /** Seconds of movement since the last footstep. */
  elapsed: number;
  /** The player moved on the last frame. */
  moving: boolean;
}

export function createFootsteps(): FootstepState {
  return { elapsed: 0, moving: false };
}

/**
 * Advances by `dt` seconds. `moving` is true when the player actually moved this frame. Returns true when a
 * footstep sounds now.
 */
export function stepFootsteps(state: FootstepState, dt: number, moving: boolean, sprinting: boolean): boolean {
  const interval = sprinting ? FOOTSTEP_SECONDS.sprint : FOOTSTEP_SECONDS.walk;
  if (!moving) {
    state.moving = false;
    state.elapsed = 0;
    return false;
  }
  // The first frame of a move starts part of the way into the interval, at the pace it starts with.
  if (!state.moving) {
    state.moving = true;
    state.elapsed = interval * FIRST_STEP_SHARE;
  }
  state.elapsed += dt > 0 ? (dt < MAX_STEP ? dt : MAX_STEP) : 0;
  if (state.elapsed < interval) return false;
  // Switching from a walk to a sprint never leaves a debt of steps.
  state.elapsed = Math.min(state.elapsed - interval, interval / 2);
  return true;
}
