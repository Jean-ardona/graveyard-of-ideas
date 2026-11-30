/**
 * Lightning: a rare, soft pulse of the existing moon and ambient light, and the thunder that follows it
 * after the time the sound needs to travel. Pure: no React, Three.js, DOM, store or timers. Time is the
 * sum of the (clamped) steps it is given, so a long pause or a bad step never causes a burst of flashes.
 */
/** Seconds between two flash starts, at the least. One flash per second can never happen. */
export const MIN_INTERVAL = 25;
/** The gap to the next flash is drawn between these two, in seconds. */
export const GAP_MIN = 25;
export const GAP_MAX = 70;
/** The light multiplier of a flash peaks at `1 + MAX_BOOST`: five times the resting light, so it is plainly seen. */
export const MAX_BOOST = 4;
/** Seconds up to the peak, and seconds back down. */
export const RISE_SECONDS = 0.06;
export const FALL_SECONDS = 0.45;
export const FLASH_SECONDS = RISE_SECONDS + FALL_SECONDS;
/** The longest step that counts. */
export const MAX_STEP = 0.1;
/** Speed of sound in meters per second, and the longest thunder delay in seconds. */
export const SOUND_SPEED = 343;
export const MAX_THUNDER_DELAY = 12;
/** Thunder volume: loudest at `NEAR_STRIKE` meters or closer, never below `MIN_GAIN` or above `MAX_GAIN`. */
export const MAX_GAIN = 0.6;
export const MIN_GAIN = 0.05;
export const NEAR_STRIKE = 300;
/** Distances of a strike from the player, in meters. */
export const STRIKE_MIN = 300;
export const STRIKE_MAX = 3500;
export interface LightningState {
  readonly random: () => number;
  /** Seconds of accepted time. */
  clock: number;
  /** Time at which the next flash may start, or NaN while nothing is scheduled. */
  nextAt: number;
  /** Time of the last flash start. */
  lastStart: number;
  /** Seconds since the flash began, or -1 when there is none. */
  flashTime: number;
  /** Time at which the thunder is due, or NaN when none is pending. */
  thunderAt: number;
  thunderGain: number;
  /** The light multiplier of the last step, in [1, 1 + MAX_BOOST]. */
  multiplier: number;
}
export function createLightning(random: () => number): LightningState {
  return {
    random,
    clock: 0,
    nextAt: Number.NaN,
    lastStart: Number.NEGATIVE_INFINITY,
    flashTime: -1,
    thunderAt: Number.NaN,
    thunderGain: MIN_GAIN,
    multiplier: 1,
  };
}
function smoothstep(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}
/** The light multiplier `seconds` after a flash began: one smooth pulse, exactly 1 outside it. */
export function lightningMultiplier(seconds: number): number {
  if (!(seconds > 0 && seconds < FLASH_SECONDS)) return 1;
  const level = seconds < RISE_SECONDS ? smoothstep(seconds / RISE_SECONDS) : 1 - smoothstep((seconds - RISE_SECONDS) / FALL_SECONDS);
  return 1 + MAX_BOOST * level;
}
/** Seconds from the flash to the thunder for a strike `distance` meters away. */
export function thunderDelaySeconds(distance: number): number {
  if (!(distance > 0)) return 0;
  return Math.min(distance / SOUND_SPEED, MAX_THUNDER_DELAY);
}
/** Thunder volume for a strike `distance` meters away: non-increasing, in [`MIN_GAIN`, `MAX_GAIN`]. */
export function thunderGain(distance: number): number {
  if (!(distance > 0)) return MAX_GAIN;
  const gain = (MAX_GAIN * NEAR_STRIKE) / Math.max(distance, NEAR_STRIKE);
  return gain < MIN_GAIN ? MIN_GAIN : gain;
}
/** Ends any flash and forgets the schedule and the pending thunder. The multiplier is exactly 1 after. */
function stop(state: LightningState): void {
  state.flashTime = -1;
  state.nextAt = Number.NaN;
  state.thunderAt = Number.NaN;
  state.multiplier = 1;
}
function drawGap(state: LightningState): number {
  return GAP_MIN + state.random() * (GAP_MAX - GAP_MIN);
}
/**
 * Moves the lightning forward by `delta` seconds. While `allowed` is false nothing flashes, nothing is
 * scheduled and a flash in progress ends at once; when it becomes true again a fresh gap is drawn. Returns
 * true on the step at which a thunder is due (then `state.thunderGain` is its volume). Allocates nothing.
 */
export function stepLightning(state: LightningState, delta: number, allowed: boolean): boolean {
  if (!allowed) {
    stop(state);
    return false;
  }
  const step = delta > 0 ? Math.min(delta, MAX_STEP) : 0;
  state.clock += step;
  if (Number.isNaN(state.nextAt)) state.nextAt = state.clock + drawGap(state);
  if (state.flashTime >= 0) {
    state.flashTime += step;
    if (state.flashTime >= FLASH_SECONDS) state.flashTime = -1;
  }
  if (state.flashTime < 0 && state.clock >= state.nextAt && state.clock - state.lastStart >= MIN_INTERVAL) {
    const distance = STRIKE_MIN + state.random() * (STRIKE_MAX - STRIKE_MIN);
    state.flashTime = 0;
    state.lastStart = state.clock;
    state.nextAt = state.clock + drawGap(state);
    state.thunderAt = state.clock + thunderDelaySeconds(distance);
    state.thunderGain = thunderGain(distance);
  }
  state.multiplier = state.flashTime < 0 ? 1 : lightningMultiplier(state.flashTime);
  if (state.thunderAt <= state.clock) {
    state.thunderAt = Number.NaN;
    return true;
  }
  return false;
}
