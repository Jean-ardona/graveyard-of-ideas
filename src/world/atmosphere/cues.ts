/**
 * The sound cue queue. The world says that something happened (a thunder clap, a whisper) and never
 * imports the audio code: the audio engine listens here. Pure: no React, Three.js, DOM, store or timers.
 * A cue emitted while nobody listens (before the first click, or when sound is unavailable) is dropped,
 * so nothing piles up and nothing plays late.
 */

/** Sounds the world asks for. Looped and state-driven sounds (wind, page turns, embers) are not cues. */
export type CueName = 'thunder' | 'whisper';

export type CueListener = (cue: CueName) => void;

const listeners = new Set<CueListener>();

/** Starts listening. Returns the function that stops. */
export function subscribeCues(listener: CueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Announces a cue to every listener. Does nothing when there is none. */
export function emitCue(cue: CueName): void {
  listeners.forEach((listener) => listener(cue));
}

/** How many listeners there are. For tests and diagnostics. */
export function cueListenerCount(): number {
  return listeners.size;
}
