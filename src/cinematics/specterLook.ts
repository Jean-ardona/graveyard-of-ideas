import type { QualityLevel } from '../domain/types';
import { TOKENS } from '../ui/theme/tokens';
import { SPECTER_TOTAL } from './specterTimings';
/**
 * What the specter smoke looks like, as numbers. Data only: no React, Three.js, DOM, store or timers.
 * Colors come from the tokens; no amber (amber is reserved for the embers).
 */
/** Full black body of every puff. */
export const SPECTER_BODY_COLOR: string = TOKENS.color.specterBody;
/** A puff fades out as it nears the camera: gone at the first distance, full from the second (meters), so smoke never fills the view. */
export const NEAR_FADE = { start: 1.2, end: 4 } as const;
/** Width and height in pixels of the generated cloud texture, per quality. */
export const SMOKE_TEXTURE_SIZE: Readonly<Record<QualityLevel, number>> = { low: 96, medium: 128, high: 192 };
/** Highest alpha of a puff. Low on purpose: puffs overlap and build up into a dark mass. */
export const PUFF_ALPHA = 0.7;
/** Diameter in meters of a puff when it is born (a range), and the share it grows by as it ages. */
export const PUFF_SIZE_MIN = 0.7;
export const PUFF_SIZE_RANGE = 0.6;
export const PUFF_GROWTH = 0.9;
/** Seconds a puff takes to fade in. */
export const FADE_IN_SECONDS = 0.5;
/** Seconds a puff lives (a range), before it is cut short so that it is gone by `SPECTER_TOTAL`. */
export const PUFF_LIFE_MIN = 2.4;
export const PUFF_LIFE_RANGE = 1.2;
/** Puffs are born between these times. The last ones are cut to the time that is left. */
export const EMIT_START = 0;
export const EMIT_END = SPECTER_TOTAL - 2.4;
/** Where a puff is born around the specter's center: a column of this radius and height range. */
export const COLUMN_RADIUS = 0.55;
export const COLUMN_MIN_HEIGHT = -0.2;
export const COLUMN_HEIGHT_RANGE = 1.7;
/** How a puff moves once born: it rises, is pushed by the wind, and curls in a loop that widens with age. */
export const PUFF_RISE = 0.35;
export const PUFF_DRIFT = 1.1;
export const CURL_RADIUS = 0.8;
export const CURL_SPEED = 1.1;
/** Fixed wind: a unit vector on the ground plane (x, z). */
export const WIND = { x: 0.6, z: 0.8 } as const;
/** Meters the center travels away from the tomb, climbs, drifts with the wind, and sways sideways. */
export const DEPART_DISTANCE = 45;
export const DEPART_CLIMB = 7;
export const WIND_DRIFT = 6;
export const SWAY = 0.8;
/** Height in meters of the center over the tomb when the specter starts and when it is formed. */
export const HOVER_START = 0.3;
export const HOVER_END = 1.2;
