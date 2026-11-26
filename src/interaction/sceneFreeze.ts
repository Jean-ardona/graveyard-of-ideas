/**
 * The gate that pauses the 3D scene while a summoned page is open. Pure: no React, Three.js, DOM, store
 * or timers. The player cannot move while a page is open, so the canvas stops rendering and the GPU is
 * free for the page streams.
 */
export interface SceneFreezeInput {
  /** A summoned page is open (from the start of its intro until its dismissal begins). */
  pageOpen: boolean;
  /** A burial or resurrection cinematic is under way: it is never frozen. */
  cinematicActive: boolean;
  /** The pause menu is open: the scene follows its own pause rules. */
  paused: boolean;
}

/** True exactly while a page is open, no cinematic is active and the menu is not paused. */
export function sceneFrozen(input: SceneFreezeInput): boolean {
  return input.pageOpen && !input.cinematicActive && !input.paused;
}

/** The render loop mode of the 3D canvas for a gate state. */
export function frameloopFor(frozen: boolean): 'always' | 'demand' {
  return frozen ? 'demand' : 'always';
}

/** Longest frame step in seconds that the page streams and the first frame after a thaw accept. */
export const MAX_FRAME_DELTA = 0.1;

/** A frame step: NaN and negative values count as 0, long ones are clamped to `MAX_FRAME_DELTA`. */
export function clampFrameDelta(delta: number): number {
  if (!(delta > 0)) return 0;
  return delta < MAX_FRAME_DELTA ? delta : MAX_FRAME_DELTA;
}

/**
 * How many renders the canvas must request after a change of the gate: one at a thaw, one for a resize while
 * it is closed, none otherwise. A resize while open needs none, because the loop renders every frame.
 */
export function renderRequests(wasFrozen: boolean, frozen: boolean, resized: boolean): 0 | 1 {
  if (wasFrozen && !frozen) return 1;
  if (frozen && resized) return 1;
  return 0;
}
