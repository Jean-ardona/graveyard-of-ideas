/**
 * Pure state of the title screen. No timers, no DOM: the overlay starts the fade and calls `finishLeaving`.
 * - title: the screen is shown and waits for the visitor.
 * - leaving: the visitor entered; the screen fades out and no longer takes input.
 * - gone: the screen is removed.
 */
export type EntrancePhase = 'title' | 'leaving' | 'gone';

/** Milliseconds of the fade out. Reduced motion has none. */
export const ENTRANCE_FADE_MS = 900;

export function initialEntrance(): EntrancePhase {
  return 'title';
}

/** Entering from the title: a fade, or straight to `gone` when motion is reduced. Any other phase stays. */
export function enterGraveyard(phase: EntrancePhase, reducedMotion: boolean): EntrancePhase {
  if (phase !== 'title') return phase;
  return reducedMotion ? 'gone' : 'leaving';
}

/** The fade is over. Only `leaving` moves on. */
export function finishLeaving(phase: EntrancePhase): EntrancePhase {
  return phase === 'leaving' ? 'gone' : phase;
}

/** Fade length for the preference. */
export function fadeMs(reducedMotion: boolean): number {
  return reducedMotion ? 0 : ENTRANCE_FADE_MS;
}

/** The world takes no input until the visitor has entered. */
export function holdsWorld(phase: EntrancePhase): boolean {
  return phase === 'title';
}

/** Enter and Space take the visitor in. */
export function isEnterKey(key: string): boolean {
  return key === 'Enter' || key === ' ' || key === 'Spacebar';
}
