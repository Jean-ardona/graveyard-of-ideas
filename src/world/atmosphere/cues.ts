/**
 * The sound cue queue. The world says that something happened (a thunder clap, a whisper) and never
 * imports the audio code: the audio engine listens here. Pure: no React, Three.js, DOM, store or timers.
 * A cue emitted while nobody listens (before the first click, or when sound is unavailable) is dropped,
 * so nothing piles up and nothing plays late.
 */

/**
 * Sounds the world asks for: a thunder clap, a whisper (it has no recording, so it is silent), the distant
 * ghosts, the specter forming at a resurrection, a book cover that has just closed, and one footstep on grass
 * or on a path. The background loop, page turns and the resurrection magic follow the game's state instead.
 */
export type CueName = 'thunder' | 'whisper' | 'ghosts' | 'ghostReleased' | 'bookClose' | 'footstepGrass' | 'footstepPath';

/** gain is a volume factor in (0, 1] that a cue may carry (thunder does); a cue without one plays at full volume. */
export type CueListener = (cue: CueName, gain?: number) => void;

const listeners = new Set<CueListener>();

/** Starts listening. Returns the function that stops. */
export function subscribeCues(listener: CueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Announces a cue to every listener. Does nothing when there is none. A cue without a gain reaches listeners with one argument. */
export function emitCue(cue: CueName, gain?: number): void {
  if (gain === undefined) listeners.forEach((listener) => listener(cue));
  else listeners.forEach((listener) => listener(cue, gain));
}

export type CancelListener = (cue: CueName) => void;
const cancelListeners = new Set<CancelListener>();

/** Starts listening to cancellations. Returns the function that stops. */
export function subscribeCueCancels(listener: CancelListener): () => void {
  cancelListeners.add(listener);
  return () => {
    cancelListeners.delete(listener);
  };
}

/** Asks for the sound of a cue to stop at once (a skipped cinematic). Does nothing when nobody listens. */
export function cancelCue(cue: CueName): void {
  cancelListeners.forEach((listener) => listener(cue));
}

/** How many listeners there are. For tests and diagnostics. */
export function cueListenerCount(): number {
  return listeners.size;
}

export type WindListener = (strength: number) => void;
const windListeners = new Set<WindListener>();
/** Steps of the published wind strength: a change smaller than one step is not announced. */
const WIND_STEPS = 50;
let publishedWind = -1;
/** Starts listening to the wind strength. The listener is called at once when a strength is known. Returns the function that stops. */
export function subscribeWind(listener: WindListener): () => void {
  windListeners.add(listener);
  if (publishedWind >= 0) listener(publishedWind);
  return () => {
    windListeners.delete(listener);
  };
}
/** Announces the wind strength (in [0, 1]) to the wind listeners, only when it moved by a whole step. Allocates nothing. */
export function publishWind(strength: number): void {
  const level = Number.isFinite(strength) ? Math.round(Math.max(0, Math.min(1, strength)) * WIND_STEPS) / WIND_STEPS : 0;
  if (level === publishedWind) return;
  publishedWind = level;
  windListeners.forEach((listener) => listener(level));
}
/** Forgets the published wind. For tests. */
export function resetWind(): void {
  publishedWind = -1;
}
