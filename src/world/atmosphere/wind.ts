/**
 * The wind of the graveyard: one direction that turns slowly and one strength that rises and falls in
 * gusts. A pure function of time (summed sines), so the same time always gives the same wind and nothing
 * needs a reset. Pure: no React, Three.js, DOM, store or timers.
 */
export interface Wind {
  /** Unit direction on the ground (x and z). */
  dx: number;
  dz: number;
  /** In [0, 1]. */
  strength: number;
}
/** Largest change of the strength per second, and of the direction in radians per second. */
export const WIND_MAX_STRENGTH_RATE = 0.14;
export const WIND_MAX_TURN_RATE = 0.06;
const TIME_LIMIT = 1e6;
const BASE_HEADING = 0.6;
export function createWind(): Wind {
  return { dx: 1, dz: 0, strength: 0 };
}
/** Writes the wind at time `t` (seconds) into `out`. A bad time counts as 0. Allocates nothing. */
export function windAt(t: number, out: Wind): void {
  const time = Number.isFinite(t) ? Math.max(-TIME_LIMIT, Math.min(TIME_LIMIT, t)) : 0;
  const heading = BASE_HEADING + 0.9 * Math.sin(time * 0.031) + 0.4 * Math.sin(time * 0.077 + 1.3);
  out.dx = Math.cos(heading);
  out.dz = Math.sin(heading);
  const gust = 0.5 + 0.25 * Math.sin(time * 0.11) + 0.15 * Math.sin(time * 0.27 + 2) + 0.1 * Math.sin(time * 0.61 + 4);
  out.strength = gust > 0 ? (gust < 1 ? gust : 1) : 0;
}
