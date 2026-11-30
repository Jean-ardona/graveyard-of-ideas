/**
 * The mix rules of the sound: what is silent, what is quieter, and by how much. Pure: no React, Three.js,
 * DOM, store or timers. The engine reads these numbers and sets them on its gain nodes.
 * - Nothing plays until the sound is unlocked (the first click, at the title screen).
 * - Mute silences the master gain; it never changes what is scheduled.
 * - Calm mode and reduced animations make the sudden sounds (thunder, whispers) quieter.
 */

/** Loudness of the wind loop at full strength, against 1 for the voice. */
export const WIND_BASE_GAIN = 0.3;

/** Wind strength until the atmosphere driver publishes one. */
export const DEFAULT_WIND_STRENGTH = 0.6;

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

/** The master gain: 0 while muted, 1 otherwise. */
export function masterLevel(muted: boolean): number {
  return muted ? 0 : 1;
}

export interface WindInput {
  /** The first click has happened. */
  unlocked: boolean;
  /** Wind strength in [0, 1]. A bad number counts as 0. */
  strength: number;
}

/** Gain of the wind loop: 0 until unlocked, then in proportion to the strength, never above `WIND_BASE_GAIN`. */
export function windGain(input: WindInput): number {
  return input.unlocked ? WIND_BASE_GAIN * clamp01(input.strength) : 0;
}

export interface CueInput {
  /** Loudness of the sound at rest, in [0, 1]. */
  base: number;
  /** Share of the loudness kept in calm mode, in [0, 1]. */
  gentleScale: number;
  /** Calm mode or reduced animations is on. */
  gentle: boolean;
  unlocked: boolean;
}

/** Gain of a one-shot sound: 0 until unlocked, then `base`, scaled down in calm mode. Never above `base`. */
export function cueGain(input: CueInput): number {
  if (!input.unlocked) return 0;
  const scale = input.gentle ? clamp01(input.gentleScale) : 1;
  return clamp01(input.base) * scale;
}
