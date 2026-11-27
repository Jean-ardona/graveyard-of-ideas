import type { QualityLevel } from '../../domain/types';
import { hexToRgb } from '../../ui/theme/colorMath';
import { TOKENS } from '../../ui/theme/tokens';
import { mulberry32 } from '../../world/atmosphere/rng';
import type { Point3 } from '../lookAtSlot';

/**
 * The guardian: a tiny glowing orb of warm gold particles. The particles sit on a thin spherical shell
 * and glow most along the rim, where the shell is seen edge-on, so the sphere reads clearly. Pure
 * buffers: no React, Three.js, DOM, store or timers. Everything is preallocated in
 * `createGuardianBuffers`, and `writeGuardian` only fills those arrays, so a frame allocates nothing.
 *
 * Motion, all of it a function of the time alone:
 * - The orb breathes: its radius swells and shrinks a little.
 * - Every particle wanders to and fro over a short arc of the shell, around its own axis and at its own
 *   rate, so no two move the same way. A turn about an axis keeps the radius, so the shape never breaks.
 * - While the guardian travels, some particles trail behind it. A trailing particle is placed where the
 *   guardian was a short moment ago, so when the guardian stops they all fall back into their places
 *   exactly, with no state to settle.
 *
 * `speak` in [0, 1] is 0 between lines and 1 while a line is spoken: the breath deepens and the orb brightens.
 */

/** Where the center of the orb is at a time, written into `out`. Called with the present and with earlier times. */
export type AnchorSampler = (time: number, out: Point3) => Point3;

/** Particles per quality level. Low is the default and the lightest. */
export const GUARDIAN_COUNT: Readonly<Record<QualityLevel, number>> = { low: 1200, medium: 2400, high: 4000 };

/** Point size in meters per quality level; fewer, larger points at Low keep the orb filled. */
export const GUARDIAN_POINT_SIZE: Readonly<Record<QualityLevel, number>> = { low: 0.01, medium: 0.008, high: 0.0065 };

/** Radius of the orb in meters: tiny, about the size of a fist. */
export const ORB_RADIUS = 0.2;
/** Largest radial offset of a particle from the shell, as a share of the radius, fixed per particle. */
export const SHELL_JITTER = 0.06;
/** How far a particle shimmers in and out of its place, as a share of the radius. */
export const SHIMMER = 0.025;
/** Breath: the share by which the orb swells and shrinks between lines, and while a line is spoken. */
export const BREATH_IDLE = 0.03;
export const BREATH_SPEAKING = 0.07;
/** Radians per second of the breath (a breath every four seconds or so). */
export const BREATH_RATE = 1.6;
/** Radians of the arc a particle wanders over, and radians per second of its wandering. */
export const WANDER_AMP_MIN = 0.15;
export const WANDER_AMP_MAX = 0.4;
export const WANDER_RATE_MIN = 0.3;
export const WANDER_RATE_MAX = 1;
/** How far the whole orb bobs up and down, in meters. */
export const BOB = 0.02;
/** Brightness between lines, against 1 while a line is spoken. */
export const DIM_LEVEL = 0.55;
/** Weakest share of the brightness a particle keeps in the middle of the disk (rim 0), against 1 on the rim. */
export const CENTER_SHARE = 0.4;
/** Seconds a trailing particle lags behind, by group. Group 0 never lags. */
export const LAG_DELAYS: readonly number[] = [0, 0.06, 0.12, 0.18, 0.25];
/** Share of the particles that never lag. The others share the other groups equally. */
const LAGLESS_SHARE = 0.4;
/** A trailing particle is never farther than this from where it belongs, in meters. */
export const MAX_TRAIL = 1;
/** Seconds beyond which a time is clamped, so a huge value cannot overflow the angles. */
const TIME_LIMIT = 1e6;

/** No particle is ever farther than this from its own center when the guardian is still. */
export const GUARDIAN_REACH = ORB_RADIUS * (1 + BREATH_SPEAKING) * (1 + SHELL_JITTER + SHIMMER) + BOB;
/** No particle is ever nearer than this to the center: the orb is a shell, not a cloud. */
export const GUARDIAN_INNER = ORB_RADIUS * (1 - BREATH_SPEAKING) * (1 - SHELL_JITTER - SHIMMER) - BOB;

/**
 * Numbers stored per particle in `orbits`: direction x, y, z; wander axis x, y, z; radial jitter;
 * shimmer rate and phase; twinkle rate and phase; two wander rates and phases; wander amplitude.
 */
export const ORBIT_STRIDE = 16;
const SEED = 0x6a8d1e;

export interface GuardianBuffers {
  readonly count: number;
  /** x, y, z per particle, in meters. */
  readonly positions: Float32Array;
  /** r, g, b per particle in [0, 1], for additive blending. */
  readonly colors: Float32Array;
  /** The fixed place and rhythm of each particle (`ORBIT_STRIDE` numbers each). Never written after creation. */
  readonly orbits: Float32Array;
  /** The fixed color of each particle, before brightness. Never written after creation. */
  readonly base: Float32Array;
  /** The lag group of each particle, an index into `LAG_DELAYS`. Never written after creation. */
  readonly lag: Uint8Array;
  /** Scratch: the trail offset of each lag group for the current frame (x, y, z per group). */
  readonly trail: Float32Array;
}

const CENTER: Point3 = { x: 0, y: 0, z: 0 };
const EARLIER: Point3 = { x: 0, y: 0, z: 0 };

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function limitTime(time: number): number {
  return Math.max(-TIME_LIMIT, Math.min(TIME_LIMIT, finiteOr(time, 0)));
}

/** The shell of `count` particles, their rhythms and colors, from a fixed seed: the same count gives the same orb. */
export function createGuardianBuffers(count: number): GuardianBuffers {
  const size = Math.max(0, Math.floor(finiteOr(count, 0)));
  const random = mulberry32(SEED);
  const orbits = new Float32Array(size * ORBIT_STRIDE);
  const base = new Float32Array(size * 3);
  const lag = new Uint8Array(size);
  const [coreR, coreG, coreB] = hexToRgb(TOKENS.guardian.core);
  const [glowR, glowG, glowB] = hexToRgb(TOKENS.guardian.glow);
  const groups = LAG_DELAYS.length;
  /** A uniform point on the sphere, written at `at`. */
  const sphere = (at: number): void => {
    const height = random() * 2 - 1;
    const turn = random() * Math.PI * 2;
    const flat = Math.sqrt(1 - height * height);
    orbits[at] = flat * Math.cos(turn);
    orbits[at + 1] = height;
    orbits[at + 2] = flat * Math.sin(turn);
  };
  for (let index = 0; index < size; index += 1) {
    const at = index * ORBIT_STRIDE;
    sphere(at);
    sphere(at + 3);
    orbits[at + 6] = (random() * 2 - 1) * SHELL_JITTER;
    orbits[at + 7] = 0.4 + random() * 1.2;
    orbits[at + 8] = random() * Math.PI * 2;
    orbits[at + 9] = 1.5 + random() * 3;
    orbits[at + 10] = random() * Math.PI * 2;
    orbits[at + 11] = WANDER_RATE_MIN + random() * (WANDER_RATE_MAX - WANDER_RATE_MIN);
    orbits[at + 12] = random() * Math.PI * 2;
    orbits[at + 13] = WANDER_RATE_MIN + random() * (WANDER_RATE_MAX - WANDER_RATE_MIN);
    orbits[at + 14] = random() * Math.PI * 2;
    orbits[at + 15] = WANDER_AMP_MIN + random() * (WANDER_AMP_MAX - WANDER_AMP_MIN);
    const mix = random();
    base[index * 3] = (coreR * mix + glowR * (1 - mix)) / 255;
    base[index * 3 + 1] = (coreG * mix + glowG * (1 - mix)) / 255;
    base[index * 3 + 2] = (coreB * mix + glowB * (1 - mix)) / 255;
    const pick = random();
    lag[index] =
      pick < LAGLESS_SHARE ? 0 : Math.min(groups - 1, 1 + Math.floor(((pick - LAGLESS_SHARE) / (1 - LAGLESS_SHARE)) * (groups - 1)));
  }
  return {
    count: size,
    positions: new Float32Array(size * 3),
    colors: new Float32Array(size * 3),
    orbits,
    base,
    lag,
    trail: new Float32Array(groups * 3),
  };
}

/** Scale of the orb at `time`: 1 plus a slow breath, deeper while a line is spoken. */
export function orbBreath(time: number, speak: number): number {
  const level = clamp01(finiteOr(speak, 0));
  const amount = BREATH_IDLE + (BREATH_SPEAKING - BREATH_IDLE) * level;
  return 1 + amount * Math.sin(BREATH_RATE * limitTime(time));
}

/**
 * How strongly the halo, the core sparkle and the light on the ground shine, in [0, 1]: faint between
 * lines, full while a line is spoken, with the same breath. 0 when the guardian is absent.
 */
export function glowIntensity(time: number, speak: number, presence: number): number {
  const level = clamp01(finiteOr(speak, 0));
  const shine = DIM_LEVEL + (1 - DIM_LEVEL) * level;
  const pulse = 0.85 + 0.15 * Math.sin(BREATH_RATE * limitTime(time));
  return clamp01(finiteOr(presence, 0)) * shine * pulse;
}

/** Fills `trail` with how far behind its place each lag group is at `t`: where the center was, minus where it is. */
function writeTrail(buffers: GuardianBuffers, t: number, follow: AnchorSampler): void {
  const { trail } = buffers;
  trail[0] = 0;
  trail[1] = 0;
  trail[2] = 0;
  for (let group = 1; group < LAG_DELAYS.length; group += 1) {
    follow(t - (LAG_DELAYS[group] as number), EARLIER);
    let dx = finiteOr(EARLIER.x - CENTER.x, 0);
    let dy = finiteOr(EARLIER.y - CENTER.y, 0);
    let dz = finiteOr(EARLIER.z - CENTER.z, 0);
    const length = Math.hypot(dx, dy, dz);
    if (length > MAX_TRAIL) {
      const shrink = MAX_TRAIL / length;
      dx *= shrink;
      dy *= shrink;
      dz *= shrink;
    }
    trail[group * 3] = dx;
    trail[group * 3 + 1] = dy;
    trail[group * 3 + 2] = dz;
  }
}

/**
 * Fills the position and color buffers for time `time` (seconds) around the center `follow` gives, as
 * seen from the direction `view` (from the orb toward the camera; any length, a zero or bad one counts as
 * +z). `presence` in [0, 1] scales every color, so 0 draws nothing. Out-of-range and non-finite inputs are
 * clamped, so every output is finite. Allocates nothing.
 */
export function writeGuardian(
  buffers: GuardianBuffers,
  time: number,
  follow: AnchorSampler,
  speak: number,
  presence: number,
  view: Point3,
): void {
  const t = limitTime(time);
  const level = clamp01(finiteOr(speak, 0));
  const visible = clamp01(finiteOr(presence, 0));
  const shine = visible * (DIM_LEVEL + (1 - DIM_LEVEL) * level);
  const scale = ORB_RADIUS * orbBreath(t, level);
  follow(t, CENTER);
  const cx = finiteOr(CENTER.x, 0);
  const cy = finiteOr(CENTER.y, 0) + BOB * Math.sin(t * 0.9);
  const cz = finiteOr(CENTER.z, 0);
  writeTrail(buffers, t, follow);
  let vx = finiteOr(view.x, 0);
  let vy = finiteOr(view.y, 0);
  let vz = finiteOr(view.z, 0);
  const length = Math.hypot(vx, vy, vz);
  if (length > 1e-9) {
    vx /= length;
    vy /= length;
    vz /= length;
  } else {
    vx = 0;
    vy = 0;
    vz = 1;
  }
  const { orbits, base, positions, colors, lag, trail } = buffers;
  for (let index = 0; index < buffers.count; index += 1) {
    const at = index * ORBIT_STRIDE;
    const dx = orbits[at] as number;
    const dy = orbits[at + 1] as number;
    const dz = orbits[at + 2] as number;
    const ax = orbits[at + 3] as number;
    const ay = orbits[at + 4] as number;
    const az = orbits[at + 5] as number;
    // The particle wanders around its own axis by a small angle that never repeats. A turn keeps the radius.
    const angle =
      (orbits[at + 15] as number) *
      (Math.sin((orbits[at + 11] as number) * t + (orbits[at + 12] as number)) +
        0.5 * Math.sin((orbits[at + 13] as number) * t + (orbits[at + 14] as number)));
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const along = (ax * dx + ay * dy + az * dz) * (1 - cos);
    const nx = dx * cos + (ay * dz - az * dy) * sin + ax * along;
    const ny = dy * cos + (az * dx - ax * dz) * sin + ay * along;
    const nz = dz * cos + (ax * dy - ay * dx) * sin + az * along;
    const radius = scale * (1 + (orbits[at + 6] as number) + SHIMMER * Math.sin((orbits[at + 7] as number) * t + (orbits[at + 8] as number)));
    const group = (lag[index] as number) * 3;
    positions[index * 3] = cx + nx * radius + (trail[group] as number);
    positions[index * 3 + 1] = cy + ny * radius + (trail[group + 1] as number);
    positions[index * 3 + 2] = cz + nz * radius + (trail[group + 2] as number);
    // The rim is where the shell is seen edge-on: its normal is square to the view.
    const rim = 1 - Math.abs(nx * vx + ny * vy + nz * vz);
    const twinkle = 0.7 + 0.3 * Math.sin((orbits[at + 9] as number) * t + (orbits[at + 10] as number));
    const brightness = shine * (CENTER_SHARE + (1 - CENTER_SHARE) * rim) * twinkle;
    colors[index * 3] = (base[index * 3] as number) * brightness;
    colors[index * 3 + 1] = (base[index * 3 + 1] as number) * brightness;
    colors[index * 3 + 2] = (base[index * 3 + 2] as number) * brightness;
  }
}
