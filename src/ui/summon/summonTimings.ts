/**
 * Data for the page summon animation. Pure: no React, Three.js, DOM, store or timers.
 * Colors are not stored here: the streams use the tokens listed in `magicColors.ts`.
 */

export type SummonKind = 'full' | 'short';
export type SummonDirection = 'summon' | 'dismiss';

export interface SummonDurations {
  /** Seconds the summon (rise) takes. */
  readonly inSeconds: number;
  /** Seconds the dismissal (dissolve) takes. */
  readonly outSeconds: number;
}

export const SUMMON_TIMINGS: Readonly<Record<SummonKind, SummonDurations>> = Object.freeze({
  full: Object.freeze({ inSeconds: 2.2, outSeconds: 0.9 }),
  short: Object.freeze({ inSeconds: 0.5, outSeconds: 0.3 }),
});

export const SUMMON_LOOK = Object.freeze({
  /** Pixels the page starts below its place. */
  riseY: 16,
  /** Degrees the page starts tilted about its bottom edge. */
  tiltDegrees: 4,
  startScale: 0.98,
  /** Pixels the dissolving page lifts. */
  outLift: 16,
  outGrow: 0.02,
});

/** Window of a summon over which the page fades in, as fractions `u` of the animation (plain opacity). */
export interface RevealWindow {
  readonly start: number;
  readonly end: number;
}

/**
 * The page reveal of a summon, per kind. The full summon reveals late (the streams build first); the short
 * summon of a page turn keeps the earlier window and draws no particle. Start values, checked by look.
 */
export const MAGIC_LOOK = Object.freeze({
  reveal: Object.freeze<Record<SummonKind, RevealWindow>>({
    full: Object.freeze({ start: 0.45, end: 0.8 }),
    short: Object.freeze({ start: 0.3, end: 0.7 }),
  }),
});

/**
 * Look of the rising streams (see `pageMagic.ts`). Start values, tuned by look on the target machine.
 * Fractions of the intro or outro are `u`; lengths are fractions of the page width or height unless noted.
 */
export const STREAM_LOOK = Object.freeze({
  /** Intro: the level reaches 1 at `levelFull`, holds to `levelHold`, then settles to the reading level at 1. */
  levelFull: 0.45,
  levelHold: 0.7,
  /** Intro aura: starts at `auraStart`, peaks (1) at `auraPeak`, settles to `auraReading` at 1 (0: gone once landed). */
  auraStart: 0.2,
  auraPeak: 0.62,
  auraReading: 0,
  /** Outro aura pulse: peak value and the `u` of the peak. It ends at exactly 0. */
  outroAuraPeak: 0.9,
  outroAuraPeakAt: 0.25,
  /** Reading: share of the pool that flows, and the time scale of the streams (the intro runs at 1). */
  readingLevel: 0.5,
  readingSpeed: 0.6,
  /** Seeded lifetime of a particle, in seconds, and the alpha envelope (fractions of a life). */
  lifeMin: 3,
  lifeMax: 6,
  headEnd: 0.1,
  tailStart: 0.6,
  tailEnd: 0.97,
  /** Weight ramp: a particle of rank `r` fades in over this much level above `r`. */
  weightRamp: 0.08,
  /** Peak opacity of a particle before the size class factor. */
  alpha: 0.9,
  /** Lanes: offset just outside the paper and a little inside, the heights a stream spawns in. */
  edgeOut: 0.07,
  edgeIn: 0.02,
  spawnTop: 0.33,
  /** Rise: the path ends this far above the top edge (a base and a seeded extra), in page heights. */
  riseOverBase: 0.15,
  riseOverExtra: 0.25,
  /** Plume: how far the path fans outward above the top edge, at the full gain, in page widths. */
  fanOut: 0.06,
  fanGain: 0.4,
  /** One particle in `looseEvery` falls below a lower corner instead of rising. */
  looseEvery: 12,
  looseOffset: 0.05,
  looseFall: 0.2,
  looseDrift: 0.08,
  /** Interior particles: every `interiorEvery`-th starts inside the page, at this share of alpha, and rises slowly. */
  interiorEvery: 25,
  interiorShare: 0.04,
  interiorAlpha: 0.15,
  interiorRise: 0.35,
  /** The text-safe inset of the page, per side. */
  textInset: 0.1,
  /** Turbulence: amplitudes (page widths and heights), spatial frequencies (rad per page) and rates (rad/s). */
  turbX1: 0.014,
  turbX2: 0.008,
  turbY: 0.015,
  turbK1: 5,
  turbK2: 11,
  turbK3: 7,
  turbW1: 1.7,
  turbW2: 2.9,
  turbW3: 2.3,
  /** Wind of the outro: drift to the right and a sway, in page widths. */
  windDistance: 0.08,
  windSway: 0.02,
  windLift: 0.1,
  /** Largest speed a particle may have, in larger page sides per second (Property 116). */
  maxSpeed: 1.5,
  /** Margins of the canvas around the page, in page widths and heights. */
  marginSide: 0.18,
  marginTop: 0.45,
  marginBottom: 0.25,
  /** The aura sprite is stretched over the page rectangle times this scale. */
  auraScale: 1.3,
  auraAlpha: 0.5,
  /** Pixel sizes per class at the reference page width (dust, medium dots, soft points). */
  sizeDust: Object.freeze({ min: 1, max: 2.5, alpha: 0.7 }),
  sizeMedium: Object.freeze({ min: 3, max: 5, alpha: 0.85 }),
  sizeSoft: Object.freeze({ min: 8, max: 14, alpha: 0.45 }),
  /** Shares of the three size classes by hash: dust below `dustShare`, medium below `mediumShare`. */
  dustShare: 0.6,
  mediumShare: 0.9,
  referenceWidth: 560,
  scaleMin: 0.5,
  scaleMax: 1.5,
});
