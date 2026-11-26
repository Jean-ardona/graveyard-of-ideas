/**
 * Irregular paper edges. Pure: no React, DOM or timers, no `Math.random`.
 * The outline lives in the unit square, so one outline fits a page of any size. Every point is the border
 * point moved inward by a seeded amount, so the clip never leaves the box and the layout is unchanged.
 */
import { mulberry32 } from '../../world/atmosphere/rng';
export const TORN_EDGE_POINTS = 96;
/** Largest inward move of a point, as a fraction of the page. */
export const TORN_AMPLITUDE = 0.03;
/** Largest distance between two neighbouring points, the last and the first included. */
export const TORN_MAX_STEP = 0.08;
/** Pages use this many seeds, so at most this many clip strings exist. */
export const TORN_VARIANTS = 4;
/** Largest resting rotation of a page, in degrees. */
export const TORN_MAX_TILT = 0.6;
const SIDE_POINTS = TORN_EDGE_POINTS / 4;
const TILT_STREAM = 0x9e3779b9;
const clipPaths = new Map<number, string>();
const scratch = new Float64Array(TORN_EDGE_POINTS * 2);
/** Any number is a valid seed: NaN and infinities count as 0, the rest folds to 32 bits and is mixed. */
function hashSeed(seed: number): number {
  const base = Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0;
  let h = Math.imul(base ^ 0x85ebca6b, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2f);
  return (h ^ (h >>> 13)) >>> 0;
}
/**
 * Writes `TORN_EDGE_POINTS` points as x, y pairs (192 numbers) walking top, right, bottom and left.
 * `out` must hold at least 192 numbers; a shorter array is left untouched.
 */
export function writeTornEdge(seed: number, out: { length: number; [index: number]: number }): void {
  if (out.length < TORN_EDGE_POINTS * 2) return;
  const next = mulberry32(hashSeed(seed));
  for (let i = 0; i < TORN_EDGE_POINTS; i += 1) {
    const side = Math.floor(i / SIDE_POINTS);
    const along = (i % SIDE_POINTS) / SIDE_POINTS;
    const inward = next() * TORN_AMPLITUDE;
    let x: number;
    let y: number;
    if (side === 0) {
      x = along;
      y = inward;
    } else if (side === 1) {
      x = 1 - inward;
      y = along;
    } else if (side === 2) {
      x = 1 - along;
      y = 1 - inward;
    } else {
      x = inward;
      y = 1 - along;
    }
    out[i * 2] = x;
    out[i * 2 + 1] = y;
  }
}
function percent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}
/** The CSS `polygon(...)` string of the outline. Built once per seed; the same instance comes back afterwards. */
export function tornClipPath(seed: number): string {
  const key = hashSeed(seed);
  const known = clipPaths.get(key);
  if (known !== undefined) return known;
  writeTornEdge(seed, scratch);
  const pairs: string[] = [];
  for (let i = 0; i < TORN_EDGE_POINTS; i += 1) pairs.push(`${percent(scratch[i * 2] as number)} ${percent(scratch[i * 2 + 1] as number)}`);
  const path = `polygon(${pairs.join(', ')})`;
  clipPaths.set(key, path);
  return path;
}
/** A static rotation in degrees, within plus or minus `TORN_MAX_TILT`. */
export function restingTilt(seed: number): number {
  const next = mulberry32(hashSeed(seed) ^ TILT_STREAM);
  return (next() * 2 - 1) * TORN_MAX_TILT;
}
