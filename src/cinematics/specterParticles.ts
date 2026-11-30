import { finiteOr, smoothstep } from './cameraPose';
import {
  COLUMN_HEIGHT_RANGE,
  COLUMN_MIN_HEIGHT,
  COLUMN_RADIUS,
  CURL_RADIUS,
  CURL_SPEED,
  DEPART_CLIMB,
  DEPART_DISTANCE,
  EMIT_END,
  EMIT_START,
  FADE_IN_SECONDS,
  HOVER_END,
  HOVER_START,
  PUFF_ALPHA,
  PUFF_DRIFT,
  PUFF_GROWTH,
  PUFF_LIFE_MIN,
  PUFF_LIFE_RANGE,
  PUFF_RISE,
  PUFF_SIZE_MIN,
  PUFF_SIZE_RANGE,
  SWAY,
  WIND,
  WIND_DRIFT,
} from './specterLook';
import { SPECTER_MAX_PUFFS, SPECTER_PHASES, SPECTER_TOTAL } from './specterTimings';
/**
 * The specter's smoke as a pure function of time. Pure: no React, Three.js, DOM, store or timers, and
 * no random source. Nothing is stored between calls, so evaluating times in any order, twice, or
 * jumping straight to one (a skip) gives the same bytes.
 *
 * The smoke is a few hundred big soft puffs. Each puff is born at its own time around the specter's
 * center (a column over the tomb, then wherever the center is), and from then on it only drifts: it
 * rises, is pushed by the wind, widens in a slow curl, grows and thins out. Because a puff stays where
 * it was born, the specter leaves a trail of smoke along its path. Frame: offsets from the tomb origin
 * in world axes. `heading` is the way the tomb faces; the specter departs the opposite way.
 */
const TWO_PI = Math.PI * 2;
/**
 * Floats per puff in `SpecterSeeds.traits`, and the slot of each one: birth time, life, column angle,
 * column radius factor, column height, curl phase, curl direction (+1 or -1), size and turn.
 */
export const SPECTER_TRAITS = {
  stride: 9,
  birth: 0,
  life: 1,
  angle: 2,
  radius: 3,
  height: 4,
  curl: 5,
  direction: 6,
  size: 7,
  turn: 8,
} as const;
const STRIDE = SPECTER_TRAITS.stride;
export interface SpecterPoint {
  x: number;
  y: number;
  z: number;
}
/** Everything fixed per puff. Allocated once and never written again. */
export interface SpecterSeeds {
  readonly count: number;
  /** `SPECTER_TRAITS.stride` floats per puff, laid out as described there. */
  readonly traits: Float32Array;
}
/**
 * What the adapter reads: 3 floats of position and 3 of shape (diameter in meters, alpha, turn in
 * radians) per puff.
 */
export interface SpecterBuffers {
  readonly count: number;
  readonly positions: Float32Array;
  readonly shape: Float32Array;
}
/** `count` as a whole number of puffs in [0, `SPECTER_MAX_PUFFS`]; NaN and negative values give 0. */
export function puffCount(count: number): number {
  if (!(count > 0)) return 0;
  return Math.min(SPECTER_MAX_PUFFS, Math.floor(count));
}
/** Deterministic hash of an integer index and a salt to [0, 1). */
function hash(index: number, salt: number): number {
  let x = (Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}
/** Allocates the seeds once. Birth times are spread evenly (with a little jitter), so the smoke never clumps in time. */
export function createSpecterSeeds(count: number): SpecterSeeds {
  const n = puffCount(count);
  const traits = new Float32Array(n * STRIDE);
  for (let i = 0; i < n; i++) {
    const k = i * STRIDE;
    const birth = EMIT_START + (EMIT_END - EMIT_START) * Math.min(0.999, (i + hash(i, 1)) / n);
    traits[k + SPECTER_TRAITS.birth] = birth;
    traits[k + SPECTER_TRAITS.life] = Math.min(PUFF_LIFE_MIN + PUFF_LIFE_RANGE * hash(i, 2), SPECTER_TOTAL - birth);
    traits[k + SPECTER_TRAITS.angle] = TWO_PI * hash(i, 3);
    traits[k + SPECTER_TRAITS.radius] = Math.sqrt(hash(i, 4));
    traits[k + SPECTER_TRAITS.height] = hash(i, 5);
    traits[k + SPECTER_TRAITS.curl] = TWO_PI * hash(i, 6);
    traits[k + SPECTER_TRAITS.direction] = hash(i, 7) < 0.5 ? -1 : 1;
    traits[k + SPECTER_TRAITS.size] = PUFF_SIZE_MIN + PUFF_SIZE_RANGE * hash(i, 8);
    traits[k + SPECTER_TRAITS.turn] = TWO_PI * hash(i, 9);
  }
  return { count: n, traits };
}
/** Allocates the buffers once. `count` is held to [0, `SPECTER_MAX_PUFFS`]. */
export function createSpecterBuffers(count: number): SpecterBuffers {
  const n = puffCount(count);
  return { count: n, positions: new Float32Array(n * 3), shape: new Float32Array(n * 3) };
}
/**
 * Where the specter's center is at `t` seconds of specter time, relative to the tomb origin. It hovers
 * over the tomb while the smoke gathers and forms, then leaves along the tomb's heading turned around,
 * climbing, pushed by the wind and swaying. It takes no viewer position: it never chases.
 * NaN counts as 0 and `t` is clamped to [0, SPECTER_TOTAL]. Writes into `out` and returns it.
 */
export function specterCenter(t: number, heading: number, out: SpecterPoint): SpecterPoint {
  const time = t > 0 ? (t < SPECTER_TOTAL ? t : SPECTER_TOTAL) : 0;
  const facing = finiteOr(heading, 0);
  const departStart = SPECTER_PHASES.depart.start;
  if (time <= departStart) {
    out.x = 0;
    out.y = HOVER_START + (HOVER_END - HOVER_START) * smoothstep(time / departStart);
    out.z = 0;
    return out;
  }
  const p = (time - departStart) / (SPECTER_TOTAL - departStart);
  // Quick off the tomb and slowing down, so the smoke has travelled far before the last puff is released.
  const away = DEPART_DISTANCE * p * (1.6 - 0.6 * p);
  const drift = WIND_DRIFT * p * p;
  const sway = SWAY * p * Math.sin(TWO_PI * 1.3 * p);
  const sinH = Math.sin(facing);
  const cosH = Math.cos(facing);
  out.x = -sinH * away + WIND.x * drift + cosH * sway;
  out.y = HOVER_END + DEPART_CLIMB * p;
  out.z = -cosH * away + WIND.z * drift - sinH * sway;
  return out;
}
/** Scratch point: overwritten on every call, so no state survives between calls. */
const BIRTHPLACE: SpecterPoint = { x: 0, y: 0, z: 0 };
/** Parks puff `i`: position at the origin and an empty shape, so nothing of an earlier time is left behind. */
function hide(buffers: SpecterBuffers, i: number): void {
  const k = i * 3;
  buffers.positions[k] = 0;
  buffers.positions[k + 1] = 0;
  buffers.positions[k + 2] = 0;
  buffers.shape[k] = 0;
  buffers.shape[k + 1] = 0;
  buffers.shape[k + 2] = 0;
}
/** Parks puffs `from` to the end. */
function park(buffers: SpecterBuffers, from: number): void {
  for (let i = from; i < buffers.count; i++) hide(buffers, i);
}
/**
 * Writes every position and shape for `specterTime` (seconds) and returns the number of puffs with
 * alpha above 0. NaN counts as 0; `t <= 0` and `t >= SPECTER_TOTAL` park everything. A heading that is
 * not finite counts as 0.
 */
export function writeSpecter(seeds: SpecterSeeds, specterTime: number, heading: number, buffers: SpecterBuffers): number {
  if (!(specterTime > 0) || specterTime >= SPECTER_TOTAL) {
    park(buffers, 0);
    return 0;
  }
  const facing = finiteOr(heading, 0);
  const usable = Math.min(seeds.count, buffers.count);
  let active = 0;
  for (let i = 0; i < usable; i++) {
    const k = i * STRIDE;
    const birth = seeds.traits[k + SPECTER_TRAITS.birth]!;
    const life = seeds.traits[k + SPECTER_TRAITS.life]!;
    const age = specterTime - birth;
    const out = i * 3;
    if (!(age > 0) || age >= life) {
      hide(buffers, i);
      continue;
    }
    const grown = age / life;
    specterCenter(birth, facing, BIRTHPLACE);
    const angle = seeds.traits[k + SPECTER_TRAITS.angle]!;
    const radius = COLUMN_RADIUS * seeds.traits[k + SPECTER_TRAITS.radius]!;
    const height = COLUMN_MIN_HEIGHT + COLUMN_HEIGHT_RANGE * seeds.traits[k + SPECTER_TRAITS.height]!;
    const curl = seeds.traits[k + SPECTER_TRAITS.curl]! + seeds.traits[k + SPECTER_TRAITS.direction]! * CURL_SPEED * age;
    const curlRadius = CURL_RADIUS * grown;
    buffers.positions[out] = BIRTHPLACE.x + Math.cos(angle) * radius + WIND.x * PUFF_DRIFT * age + Math.cos(curl) * curlRadius;
    buffers.positions[out + 1] = BIRTHPLACE.y + height + PUFF_RISE * age + 0.5 * Math.sin(curl * 1.3) * curlRadius;
    buffers.positions[out + 2] = BIRTHPLACE.z + Math.sin(angle) * radius + WIND.z * PUFF_DRIFT * age + Math.sin(curl) * curlRadius;
    const fadeIn = smoothstep(age / FADE_IN_SECONDS);
    const fadeOut = 1 - smoothstep((grown - 0.35) / 0.65);
    const alpha = Math.fround(PUFF_ALPHA * fadeIn * fadeOut);
    buffers.shape[out] = seeds.traits[k + SPECTER_TRAITS.size]! * (1 + PUFF_GROWTH * smoothstep(grown));
    buffers.shape[out + 1] = alpha;
    buffers.shape[out + 2] = seeds.traits[k + SPECTER_TRAITS.turn]! + seeds.traits[k + SPECTER_TRAITS.direction]! * 0.3 * age;
    if (alpha > 0) active++;
  }
  park(buffers, usable);
  return active;
}
