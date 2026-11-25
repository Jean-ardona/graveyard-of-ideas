import { MAX_FRAME_DELTA } from './burialTimeline';
import { smoothstep } from './cameraPose';

/** The cover of the book of the risen: how long it takes to open or close. */
export const RISEN_COVER = { seconds: 0.8 } as const;

/** Distance to an end below which the cover counts as there. */
const END_SNAP = 1e-9;

/** Where the cover is going. */
export type CoverDirection = 'open' | 'close';

/** Progress of the cover from closed (0) to open (1). Mutated in place. */
export interface RisenCoverState {
  t: number;
}

export function createRisenCover(): RisenCoverState {
  return { t: 0 };
}

/** A frame step: NaN, negative and infinite values count as zero, large ones are clamped. */
function frameStep(dt: number): number {
  return Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_FRAME_DELTA) : 0;
}

/**
 * Moves the cover toward its target, in place. `instant` jumps to the target in one call.
 * The movement is linear in time; the easing is applied by `coverAngle`, so a reversal retraces the same values.
 */
export function tickRisenCover(state: RisenCoverState, direction: CoverDirection, dt: number, instant: boolean): void {
  const target = direction === 'open' ? 1 : 0;
  if (instant) {
    state.t = target;
    return;
  }
  const step = frameStep(dt) / RISEN_COVER.seconds;
  const next = target === 1 ? Math.min(1, state.t + step) : Math.max(0, state.t - step);
  // Rounding must not leave the cover a hair short of an end: the pages wait for exactly 1.
  state.t = Math.abs(next - target) < END_SNAP ? target : next;
}

/** Eased open fraction of the cover, in [0, 1]. */
export function coverAngle(state: RisenCoverState): number {
  return smoothstep(state.t);
}

/** The pages of the list may be summoned only once the cover is fully open. */
export function pagesAllowed(state: RisenCoverState): boolean {
  return state.t === 1;
}
