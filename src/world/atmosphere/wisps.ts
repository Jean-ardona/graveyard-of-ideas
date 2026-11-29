import { MAX_MIST_PUFFS } from './budget';
import { mulberry32 } from './rng';
import { fbm, fractal } from '../surface/surfacePixels';

/**
 * The drifting wisps of mist: soft patches of smoke that stand at knee height, drift slowly over the
 * graveyard and always turn to face the camera. Pure: no React, Three.js, DOM, store or timers. Every
 * array is allocated once; `writeWisps` only fills numbers, so a frame allocates nothing. A wisp fades out
 * close to the camera (so the player never walks into a flat card), far away, and near the edge of the
 * area (so its wrap from one side to the other is never seen).
 */

/** The ground the wisps drift over, in world metres. */
export const WISP_AREA = { minX: -24, maxX: 24, minZ: -22, maxZ: 28 } as const;

/** Metres from an edge of the area over which a wisp fades out. */
export const EDGE_FADE = 4;
/** A wisp is invisible closer than `NEAR_HIDE`, full from `NEAR_SHOW`, and gone again from `FAR_SHOW` to `FAR_HIDE`. */
export const NEAR_HIDE = 2.5;
export const NEAR_SHOW = 7;
export const FAR_SHOW = 24;
export const FAR_HIDE = 38;
/** Brightest a wisp gets (it is added on top of the scene). */
export const WISP_INTENSITY = 0.2;

/** Width and height of the wisp texture, in pixels. */
export const WISP_TEXTURE_WIDTH = 128;
export const WISP_TEXTURE_HEIGHT = 64;

export interface WispState {
  readonly count: number;
  readonly homeX: Float32Array;
  readonly homeZ: Float32Array;
  /** Metres per second of drift. */
  readonly speedX: Float32Array;
  readonly speedZ: Float32Array;
  readonly width: Float32Array;
  readonly height: Float32Array;
  /** Metres the bottom of the wisp sits above the ground. */
  readonly lift: Float32Array;
  readonly phase: Float32Array;
  /** Brightness of each wisp at rest, in (0, 1]. */
  readonly strength: Float32Array;
}

/** Where each wisp is in one frame, and how bright. */
export interface WispFrame {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly width: Float32Array;
  readonly height: Float32Array;
  /** Turn around the vertical axis so the wisp faces the camera. */
  readonly yaw: Float32Array;
  /** Brightness in [0, `WISP_INTENSITY`]. */
  readonly glow: Float32Array;
}

export interface Point3Like {
  x: number;
  y: number;
  z: number;
}

function clampCount(count: number): number {
  return Number.isFinite(count) ? Math.max(0, Math.min(MAX_MIST_PUFFS, Math.floor(count))) : 0;
}

/** `count` wisps (held to [0, `MAX_MIST_PUFFS`]), from a fixed seed: the same count gives the same mist. */
export function createWispState(count: number): WispState {
  const size = clampCount(count);
  const random = mulberry32(0x3157);
  const arrays = (): Float32Array => new Float32Array(size);
  const state: WispState = {
    count: size,
    homeX: arrays(),
    homeZ: arrays(),
    speedX: arrays(),
    speedZ: arrays(),
    width: arrays(),
    height: arrays(),
    lift: arrays(),
    phase: arrays(),
    strength: arrays(),
  };
  // The mist drifts mostly one way, with each wisp a little off.
  const heading = 0.6;
  for (let index = 0; index < size; index += 1) {
    state.homeX[index] = WISP_AREA.minX + random() * (WISP_AREA.maxX - WISP_AREA.minX);
    state.homeZ[index] = WISP_AREA.minZ + random() * (WISP_AREA.maxZ - WISP_AREA.minZ);
    const speed = 0.12 + random() * 0.22;
    const angle = heading + (random() - 0.5) * 0.8;
    state.speedX[index] = Math.cos(angle) * speed;
    state.speedZ[index] = Math.sin(angle) * speed;
    state.width[index] = 3.5 + random() * 4;
    state.height[index] = 1 + random() * 0.9;
    state.lift[index] = -0.15 + random() * 0.35;
    state.phase[index] = random() * Math.PI * 2;
    state.strength[index] = 0.55 + random() * 0.45;
  }
  return state;
}

export function createWispFrame(count: number): WispFrame {
  const size = clampCount(count);
  const arrays = (): Float32Array => new Float32Array(size);
  return { x: arrays(), y: arrays(), z: arrays(), width: arrays(), height: arrays(), yaw: arrays(), glow: arrays() };
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** `value` wrapped into [min, max). */
function wrap(value: number, min: number, max: number): number {
  const span = max - min;
  return min + (((value - min) % span) + span) % span;
}

/**
 * Fills `frame` for time `time` (seconds), seen from `camera`. `motionScale` in [0, 1] slows the drift
 * (calm mode and reduced animations); `groundAt` gives the ground height at a place. Every output is
 * finite for any input. Allocates nothing.
 */
export function writeWisps(
  state: WispState,
  time: number,
  camera: Point3Like,
  motionScale: number,
  groundAt: (x: number, z: number) => number,
  frame: WispFrame,
): void {
  const t = Math.max(-1e6, Math.min(1e6, finiteOr(time, 0)));
  const drift = t * clamp01(finiteOr(motionScale, 1));
  const cx = finiteOr(camera.x, 0);
  const cy = finiteOr(camera.y, 0);
  const cz = finiteOr(camera.z, 0);
  const count = Math.min(state.count, frame.x.length);
  for (let index = 0; index < count; index += 1) {
    const phase = state.phase[index] as number;
    const x = wrap((state.homeX[index] as number) + (state.speedX[index] as number) * drift + 0.6 * Math.sin(drift * 0.13 + phase), WISP_AREA.minX, WISP_AREA.maxX);
    const z = wrap((state.homeZ[index] as number) + (state.speedZ[index] as number) * drift + 0.6 * Math.cos(drift * 0.11 + phase), WISP_AREA.minZ, WISP_AREA.maxZ);
    const breath = 1 + 0.08 * Math.sin(drift * 0.3 + phase);
    const width = (state.width[index] as number) * breath;
    const height = (state.height[index] as number) * (2 - breath);
    const ground = finiteOr(groundAt(x, z), 0);
    // The centre sits so that the soft bottom of the texture dips just below the ground.
    const y = ground + (state.lift[index] as number) + height * 0.4;
    const dx = cx - x;
    const dz = cz - z;
    const distance = Math.hypot(dx, y - cy, dz);
    const edge = Math.min(x - WISP_AREA.minX, WISP_AREA.maxX - x, z - WISP_AREA.minZ, WISP_AREA.maxZ - z);
    const fade = smoothstep(NEAR_HIDE, NEAR_SHOW, distance) * (1 - smoothstep(FAR_SHOW, FAR_HIDE, distance)) * smoothstep(0, EDGE_FADE, edge);
    const shimmer = 0.75 + 0.25 * Math.sin(t * 0.21 + phase * 1.7);
    frame.x[index] = x;
    frame.y[index] = y;
    frame.z[index] = z;
    frame.width[index] = width;
    frame.height[index] = height;
    frame.yaw[index] = Math.atan2(dx, dz);
    frame.glow[index] = WISP_INTENSITY * (state.strength[index] as number) * shimmer * fade;
  }
}

/**
 * The wisp texture: a soft, wide, ragged patch of smoke, brightest in its middle and fading to nothing at
 * every edge, softest at the bottom where it meets the ground. Grey RGBA pixels, row 0 at the bottom.
 */
export function wispPixels(width: number = WISP_TEXTURE_WIDTH, height: number = WISP_TEXTURE_HEIGHT): Uint8Array {
  const w = Math.max(4, Math.min(512, Math.floor(finiteOr(width, WISP_TEXTURE_WIDTH))));
  const h = Math.max(4, Math.min(512, Math.floor(finiteOr(height, WISP_TEXTURE_HEIGHT))));
  const random = mulberry32(0x5a0e);
  const noise = fractal(4, 2, 4, random);
  const values = new Float32Array(w * h);
  let peak = 0;
  for (let y = 0; y < h; y += 1) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x += 1) {
      const u = (x + 0.5) / w;
      const dx = (u - 0.5) / 0.5;
      const dy = (v - 0.45) / 0.5;
      const body = 1 - smoothstep(0.15, 1, Math.hypot(dx, dy));
      const value = body ** 1.4 * (0.3 + 0.7 * fbm(noise, u, v)) * smoothstep(0, 0.35, v);
      values[y * w + x] = value;
      peak = Math.max(peak, value);
    }
  }
  const pixels = new Uint8Array(w * h * 4);
  for (let index = 0; index < values.length; index += 1) {
    const level = peak > 0 ? Math.round(((values[index] as number) / peak) * 255) : 0;
    pixels[index * 4] = level;
    pixels[index * 4 + 1] = level;
    pixels[index * 4 + 2] = level;
    pixels[index * 4 + 3] = 255;
  }
  return pixels;
}
