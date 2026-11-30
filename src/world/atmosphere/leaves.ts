import { mulberry32 } from './rng';
import type { Wind } from './wind';
/**
 * The dead leaves that drift over the graveyard on the wind. Pure: no React, Three.js, DOM, store or
 * timers. The arrays are allocated once by `createLeafState`; `stepLeaves` only changes numbers, so a
 * frame allocates nothing. `y` is the height above the ground at the leaf's place, not a world height.
 */
export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
/** The ground the leaves drift over, in world metres (the same area as the mist). */
export const LEAF_BOUNDS: Bounds = { minX: -24, maxX: 24, minZ: -22, maxZ: 28 };
/** Lowest and highest height of a leaf above the ground. A leaf on the ground skims along it. */
export const GROUND_Y = 0.03125;
export const MAX_Y = 3.25;
/** Most leaves a state holds, and the longest step in seconds `stepLeaves` accepts. */
export const MAX_LEAVES = 60;
export const MAX_LEAF_STEP = 0.1;
/** Metres per second of a leaf carried by a full wind, and the share of it kept while skimming the ground. */
const WIND_SPEED = 2.4;
const GROUND_DRAG = 0.35;
const TAU = Math.PI * 2;
export interface LeafState {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** Drives the flutter, the tumble and the lift of the leaf. */
  readonly phase: Float32Array;
  /** Turn around the vertical axis, in [0, 2 pi). */
  readonly spin: Float32Array;
  readonly spinRate: Float32Array;
  /** Metres per second the leaf sinks in still air. */
  readonly fall: Float32Array;
  /** Metres per second a gust can lift it. */
  readonly lift: Float32Array;
  /** Share of the wind speed the leaf takes, in [0.5, 1]. */
  readonly sail: Float32Array;
  /** Length of the leaf in metres. */
  readonly size: Float32Array;
}
function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}
function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}
/** `value` wrapped into [min, max]. */
function wrap(value: number, min: number, max: number): number {
  const span = max - min;
  return min + (((value - min) % span) + span) % span;
}
/** `count` leaves (held to [0, `MAX_LEAVES`]) scattered inside `bounds`, from `seed`: the same arguments give the same leaves. */
export function createLeafState(count: number, bounds: Bounds, seed: number): LeafState {
  const size = Number.isFinite(count) ? Math.max(0, Math.min(MAX_LEAVES, Math.floor(count))) : 0;
  const random = mulberry32(finiteOr(seed, 0));
  const arrays = (): Float32Array => new Float32Array(size);
  const state: LeafState = {
    count: size,
    x: arrays(),
    y: arrays(),
    z: arrays(),
    phase: arrays(),
    spin: arrays(),
    spinRate: arrays(),
    fall: arrays(),
    lift: arrays(),
    sail: arrays(),
    size: arrays(),
  };
  for (let index = 0; index < size; index += 1) {
    state.x[index] = bounds.minX + random() * (bounds.maxX - bounds.minX);
    state.z[index] = bounds.minZ + random() * (bounds.maxZ - bounds.minZ);
    state.y[index] = GROUND_Y + random() * 2.2;
    state.phase[index] = random() * TAU;
    state.spin[index] = random() * TAU;
    state.spinRate[index] = (random() - 0.5) * 3;
    state.fall[index] = 0.18 + random() * 0.3;
    state.lift[index] = 0.5 + random() * 0.9;
    state.sail[index] = 0.5 + random() * 0.5;
    state.size[index] = 0.1 + random() * 0.07;
  }
  return state;
}
/**
 * Moves every leaf by `dt` seconds in `wind`, in place. `dt` is held to [0, `MAX_LEAF_STEP`] (a bad value
 * counts as 0, and 0 changes nothing). `motionScale` in [0, 1] slows everything (calm mode and reduced
 * animations). Leaves wrap from one side of `bounds` to the other and stay between `GROUND_Y` and `MAX_Y`.
 */
export function stepLeaves(state: LeafState, dt: number, wind: Wind, motionScale: number, bounds: Bounds): void {
  const step = Math.min(Math.max(finiteOr(dt, 0), 0), MAX_LEAF_STEP) * clamp01(finiteOr(motionScale, 1));
  if (step === 0) return;
  const strength = clamp01(finiteOr(wind.strength, 0));
  const dx = finiteOr(wind.dx, 0);
  const dz = finiteOr(wind.dz, 0);
  const speed = WIND_SPEED * (0.25 + 0.75 * strength);
  const lifting = strength * strength;
  for (let index = 0; index < state.count; index += 1) {
    const phase = ((state.phase[index] as number) + step * 1.6) % TAU;
    state.phase[index] = phase;
    const height = state.y[index] as number;
    const grip = height <= GROUND_Y ? GROUND_DRAG : 1;
    const carry = speed * (state.sail[index] as number) * grip;
    const flutterX = 0.3 * Math.cos(phase * 1.3);
    const flutterZ = 0.3 * Math.sin(phase * 1.1);
    state.x[index] = wrap((state.x[index] as number) + (dx * carry + flutterX) * step, bounds.minX, bounds.maxX);
    state.z[index] = wrap((state.z[index] as number) + (dz * carry + flutterZ) * step, bounds.minZ, bounds.maxZ);
    const rise = (state.lift[index] as number) * lifting * (0.5 + 0.5 * Math.sin(phase));
    const next = height + (rise - (state.fall[index] as number)) * step;
    state.y[index] = next < GROUND_Y ? GROUND_Y : next > MAX_Y ? MAX_Y : next;
    state.spin[index] = ((state.spin[index] as number) + (state.spinRate[index] as number) * (0.4 + strength) * step + TAU) % TAU;
  }
}
