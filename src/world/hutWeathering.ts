/**
 * How the keeper's hut has aged, as numbers. Pure: no React, Three.js or DOM, and no random source; the
 * noise is a fixed hash, so the hut looks the same on every visit. Positions are in the frame of the hut
 * (origin on the ground at its centre, front wall at z = 2, side walls at x = ±2.5, eaves at 2.6 m,
 * ridge at 4.1 m). Every tint is a colour multiplier in [0, 1] per channel.
 */

export const HUT_FRAME = { halfWidth: 2.5, halfDepth: 2, eave: 2.6, ridge: 4.1 } as const;
const SLOPE = (HUT_FRAME.ridge - HUT_FRAME.eave) / HUT_FRAME.halfWidth;

/** How far the middle of the ridge has sunk, in metres. */
export const RIDGE_SAG = 0.09;
/** Half the length over which the roof sags, a little more than the roof itself. */
const SAG_HALF_LENGTH = 2.45;

export type Tint = [r: number, g: number, b: number];

function fract(value: number): number {
  return value - Math.floor(value);
}

function hash(i: number, j: number): number {
  return fract(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** 0 at `from`, 1 at `to`, smooth in between; `from` may be above `to` for a falling edge. */
export function smoothBetween(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** Smooth value noise in [0, 1]. */
export function valueNoise(x: number, y: number): number {
  const fx = Number.isFinite(x) ? x : 0;
  const fy = Number.isFinite(y) ? y : 0;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const u = fx - i;
  const v = fy - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * su;
  const bottom = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * su;
  return top + (bottom - top) * sv;
}

function layered(x: number, y: number): number {
  return 0.65 * valueNoise(x, y) + 0.35 * valueNoise(x * 2.1 + 5.2, y * 2.1 + 1.3);
}

/**
 * How far a point has sunk with the ridge: nothing below the eaves, most at the middle of the ridge, nothing
 * at the two gable ends. Returns a downward offset (zero or negative) in metres.
 */
export function ridgeSag(y: number, z: number): number {
  if (!(y > HUT_FRAME.eave)) return 0;
  const height = clamp01((y - HUT_FRAME.eave) / (HUT_FRAME.ridge - HUT_FRAME.eave + 0.3));
  const along = clamp01(1 - (z / SAG_HALF_LENGTH) ** 2);
  const sag = RIDGE_SAG * along * height;
  return sag > 0 ? -sag : 0;
}

/** The coordinate across a wall face, with an offset per face so no two faces share a pattern. */
function faceCoordinate(x: number, z: number): number {
  if (x > HUT_FRAME.halfWidth - 0.05) return z + 31;
  if (x < -HUT_FRAME.halfWidth + 0.05) return z + 47;
  return z > 0 ? x : x + 17;
}

/**
 * The planks of the walls and gables: rising damp at the foot with a little green in it, streaks where rain
 * ran down, a few grimy blotches, soot under the eaves and under the roof edge, and the stain below the sill.
 */
export function wallTint(x: number, y: number, z: number): Tint {
  const u = faceCoordinate(x, z);
  let k = 1;
  const damp = smoothBetween(1.15, 0.3, y);
  k *= 1 - 0.42 * damp * (0.7 + 0.3 * valueNoise(u * 2.1, 3.3));
  const streak = smoothBetween(0.56, 0.8, valueNoise(u * 2.6, 0.7)) * (0.45 + 0.55 * smoothBetween(0.6, 2.6, y));
  k *= 1 - 0.34 * streak;
  k *= 1 - 0.22 * smoothBetween(0.55, 0.78, layered(u * 1.1, y * 1.4));
  if (y > HUT_FRAME.eave) {
    // Under the overhang: darker toward the roof edge.
    const below = HUT_FRAME.ridge - Math.abs(x) * SLOPE - y;
    k *= 1 - 0.32 * smoothBetween(0.5, 0, below);
  } else {
    k *= 1 - 0.26 * smoothBetween(2.1, 2.6, y);
  }
  if (z > HUT_FRAME.halfDepth - 0.05 && Math.abs(x - 1.35) < 0.5 && y < 1.15) {
    k *= 1 - 0.28 * (1 - Math.abs(x - 1.35) / 0.5) * smoothBetween(0.3, 1.1, y);
  }
  return [clamp01(k * (1 - 0.12 * damp)), clamp01(k), clamp01(k * (1 - 0.06 * damp))];
}

/** The slate roof: patches of moss, a few newer shingles, grime toward the eaves. `side` is -1 left, 1 right. */
export function roofTint(x: number, z: number, side: number): Tint {
  const run = Math.abs(x);
  let k = 0.86 + 0.14 * smoothBetween(0.68, 0.86, valueNoise(run * 2.2 + 3, z * 2.2 + side * 5));
  k *= 1 - 0.3 * smoothBetween(HUT_FRAME.halfWidth - 0.7, HUT_FRAME.halfWidth + 0.3, run);
  const moss = 0.75 * smoothBetween(0.5, 0.72, layered(run * 1.6 + side * 9, z * 1.3));
  return [clamp01(k * (1 - 0.24 * moss)), clamp01(k * (1 - 0.02 * moss)), clamp01(k * (1 - 0.2 * moss))];
}

/** The stone: uneven shades, damp near the ground, a little moss on top. */
export function stoneTint(x: number, y: number, z: number): Tint {
  let k = 0.82 + 0.18 * valueNoise(x * 1.9 + z * 0.7, y * 2.3 + z * 1.1);
  k *= 1 - 0.25 * smoothBetween(0.25, -0.05, y);
  const moss = smoothBetween(0.55, 0.75, layered(x * 1.4 + 11, z * 1.4)) * smoothBetween(0.05, 0.25, y);
  return [clamp01(k * (1 - 0.18 * moss)), clamp01(k), clamp01(k * (1 - 0.15 * moss))];
}

/** The dark wood: each board a little different, darker at the foot. */
export function trimTint(x: number, y: number, z: number): Tint {
  let k = 0.74 + 0.26 * valueNoise(x * 1.7 + z * 1.3, y * 1.9);
  k *= 1 - 0.3 * smoothBetween(0.9, 0.2, y);
  return [clamp01(k), clamp01(k), clamp01(k)];
}
