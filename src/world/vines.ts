import type { QualityLevel } from '../domain/types';
import { GRAVE_SLOTS } from './config';
import type { CoverPlacement } from './groundCover';
import { isCoverSpotFree } from './groundCover';
import { createRandom, distanceToPaths } from './layout';
import type { TombShape } from './tombLogic';

/**
 * The thorny vines, as centre lines. No React or DOM, no Three.js. A vine is a few strands; each strand
 * is a list of points and a radius that tapers from its root to its tip. The adapter turns them into tubes.
 * - A creeping vine snakes low over the ground from a root, three to five and a half metres long, lifting
 *   into a low arch here and there and dipping back into the soil, with a curled tendril or two. It never
 *   crosses a path, the reading spot of a tomb or a tomb itself, and turns aside when its way is blocked.
 * - A grave vine comes out of the ground behind a tomb, climbs one side, crosses the back, comes down the
 *   other side and trails away. It never touches the front face (the name, the slab and the book).
 */

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface VineStrand {
  readonly points: readonly Point3[];
  /** Radius in metres at the first point and at the last. */
  readonly radiusStart: number;
  readonly radiusEnd: number;
  /** Thorns grow along this strand. */
  readonly thorns: boolean;
}

export type Vine = readonly VineStrand[];

/** Metres between two points of a creeping vine. */
export const VINE_STEP = 0.3;
/** A creeping vine is at least this many points long, or it is dropped. */
export const MIN_VINE_POINTS = 6;
/** No point of a creeping vine is closer than this to a path's centre line: it stays off the widest path. */
export const VINE_PATH_CLEARANCE = 1.35;
/** Around every slot, the footprint of a tomb with its plinth, in the slot's own frame, plus a margin. */
export const TOMB_FOOTPRINT = { halfWidth: 0.95, back: -0.65, front: 1.15 } as const;
/** How deep a creeping vine dips into the ground at its ends and between arches. */
export const VINE_SINK = 0.015;

/** True when (x, z) is inside the footprint of the tomb of some slot (whether or not a tomb stands there). */
export function inTombFootprint(x: number, z: number): boolean {
  return GRAVE_SLOTS.some((slot) => {
    const dx = x - slot.x;
    const dz = z - slot.z;
    const cos = Math.cos(slot.rotation);
    const sin = Math.sin(slot.rotation);
    // Tomb space: +z faces out of the tomb (sin r, cos r), +x is to its right.
    const along = dx * sin + dz * cos;
    const across = dx * cos - dz * sin;
    return Math.abs(across) <= TOMB_FOOTPRINT.halfWidth && along >= TOMB_FOOTPRINT.back && along <= TOMB_FOOTPRINT.front;
  });
}

/** True when a creeping vine may pass over (x, z). */
export function isVineSpotFree(x: number, z: number): boolean {
  return isCoverSpotFree(x, z) && distanceToPaths(x, z) >= VINE_PATH_CLEARANCE && !inTombFootprint(x, z);
}

/** How high above the ground a creeping vine is at step `index`: a sunk base with a few low arches. */
function liftAt(index: number, arches: ReadonlyArray<{ centre: number; half: number; height: number }>): number {
  let lift = -VINE_SINK;
  for (const arch of arches) {
    const x = (index - arch.centre) / arch.half;
    if (x > -1 && x < 1) lift = Math.max(lift, arch.height * 0.5 * (1 + Math.cos(Math.PI * x)));
  }
  return lift;
}

/** A curled tendril leaving the vine at `from`, spiralling in, a little above the ground. `null` if it would cross a blocked spot. */
function tendril(from: { x: number; z: number }, heading: number, random: () => number, groundAt: (x: number, z: number) => number): VineStrand | null {
  const turn = random() < 0.5 ? -1 : 1;
  const points: Point3[] = [];
  let angle = heading + turn * (1 + random() * 0.6);
  let x = from.x;
  let z = from.z;
  const steps = 7;
  for (let index = 0; index < steps; index += 1) {
    if (!isVineSpotFree(x, z)) return null;
    const lift = 0.02 + 0.1 * Math.sin((Math.PI * index) / (steps - 1));
    points.push({ x, y: groundAt(x, z) + lift, z });
    const radius = 0.22 * (1 - index / steps) + 0.04;
    angle += turn * 0.9;
    x += Math.cos(angle) * radius;
    z += Math.sin(angle) * radius;
  }
  return { points, radiusStart: 0.014, radiusEnd: 0.004, thorns: false };
}

/**
 * A creeping vine from `root` (its yaw is the first heading, its scale the length and thickness), or
 * `null` when there is no room for one. Deterministic for a seed.
 */
export function creepingVine(root: CoverPlacement, seed: number, groundAt: (x: number, z: number) => number): Vine | null {
  const random = createRandom(seed);
  const length = (3 + random() * 2.5) * root.scale;
  const steps = Math.max(MIN_VINE_POINTS, Math.round(length / VINE_STEP));
  const phase = random() * Math.PI * 2;
  const sway = 0.45 + random() * 0.35;
  const archCount = 1 + Math.floor(random() * 2);
  const arches = Array.from({ length: archCount }, () => ({
    centre: steps * (0.2 + random() * 0.6),
    half: 2.5 + random() * 2.5,
    height: 0.12 + random() * 0.2,
  }));
  const plan: Array<{ x: number; z: number; heading: number }> = [];
  let x = root.x;
  let z = root.z;
  let drift = 0;
  for (let index = 0; index < steps; index += 1) {
    if (!isVineSpotFree(x, z)) break;
    // A snake's path: a steady S-curve around a slowly drifting heading.
    drift += (random() - 0.5) * 0.12;
    let heading = root.yaw + drift + sway * Math.sin(phase + index * 0.55);
    plan.push({ x, z, heading });
    let moved = false;
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
      const nx = x + Math.cos(heading + turn) * VINE_STEP;
      const nz = z + Math.sin(heading + turn) * VINE_STEP;
      if (isVineSpotFree(nx, nz)) {
        drift += turn * 0.8;
        heading += turn;
        x = nx;
        z = nz;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  if (plan.length < MIN_VINE_POINTS) return null;
  const last = plan.length - 1;
  const points = plan.map((point, index) => ({
    x: point.x,
    y: groundAt(point.x, point.z) + (index === 0 || index === last ? -VINE_SINK * 2 : liftAt(index, arches)),
    z: point.z,
  }));
  const thickness = (0.032 + random() * 0.012) * root.scale;
  const strands: VineStrand[] = [{ points, radiusStart: thickness, radiusEnd: 0.006, thorns: true }];
  const shoots = 1 + Math.floor(random() * 2);
  for (let shoot = 0; shoot < shoots; shoot += 1) {
    const at = plan[Math.floor(plan.length * (0.3 + random() * 0.5))];
    if (at === undefined) continue;
    const curl = tendril(at, at.heading, random, groundAt);
    if (curl !== null) strands.push(curl);
  }
  return strands;
}

/** Creeping vines from every root that has room for one. */
export function creepingVines(roots: readonly CoverPlacement[], groundAt: (x: number, z: number) => number, seed = 211): Vine[] {
  const vines: Vine[] = [];
  roots.forEach((root, index) => {
    const vine = creepingVine(root, seed + index * 7919, groundAt);
    if (vine !== null) vines.push(vine);
  });
  return vines;
}

/** A point of a grave vine in tomb space; `ground` points follow the terrain instead of their `y`. */
export interface TombVinePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ground: boolean;
}

function g(x: number, z: number): TombVinePoint {
  return { x, y: 0, z, ground: true };
}

function p(x: number, y: number, z: number): TombVinePoint {
  return { x, y, z, ground: false };
}

/**
 * The path of a grave vine in tomb space (+z is the front, +x the right), climbing the left side first.
 * The body of every tomb shape is at most 1.2 m wide and 0.5 m deep, its base 1.6 by 0.9 and 0.15 m high;
 * the vine stays at least 0.07 m outside them, and behind the front face.
 */
export const TOMB_VINE_PATH: readonly TombVinePoint[] = [
  g(-1.9, -1.4),
  g(-1.4, -0.85),
  p(-0.94, 0.2, -0.42),
  p(-0.71, 0.42, -0.12),
  p(-0.71, 0.72, -0.06),
  p(-0.72, 0.92, -0.33),
  p(-0.45, 1.04, -0.35),
  p(-0.1, 0.97, -0.35),
  p(0.25, 0.88, -0.35),
  p(0.64, 0.7, -0.36),
  p(0.73, 0.5, -0.15),
  p(0.95, 0.2, -0.06),
  g(1.35, -0.4),
  g(1.95, -1.05),
];

/** A short tendril hanging down the back of the tomb, from the middle of the crossing. */
export const TOMB_VINE_HANGER: readonly TombVinePoint[] = [p(-0.1, 0.97, -0.35), p(-0.04, 0.76, -0.33), p(0.06, 0.6, -0.32), p(0.02, 0.5, -0.31)];

/** Slots whose tomb gets a vine, in order of preference; the quality takes the first few that have a tomb. */
export const TOMB_VINE_SLOTS: readonly number[] = [2, 7, 4, 9, 0, 11, 5, 8, 1, 10, 3, 6];

const TOMB_VINES: Readonly<Record<QualityLevel, number>> = { low: 4, medium: 6, high: 8 };

/** The slots whose tomb is wrapped, from the slots that have a tomb now. */
export function wrappedSlots(occupied: readonly number[], quality: QualityLevel): number[] {
  const present = new Set(occupied);
  return TOMB_VINE_SLOTS.filter((slot) => present.has(slot)).slice(0, TOMB_VINES[quality]);
}

/** Every tomb shape is wrapped the same way; the table keeps the door open for shapes that need their own path. */
export function tombVinePath(_shape: TombShape, mirrored: boolean): TombVinePoint[] {
  return TOMB_VINE_PATH.map((point) => ({ ...point, x: mirrored ? -point.x : point.x }));
}

/**
 * The gate vines, in the frame of the gate (origin on the ground between the pillars, +z toward the player at
 * the start, pillars at x = ±4.5, shafts 1.2 m wide from 0.6 m up, the iron crossbar along x at 3.9 m).
 * - The left pillar: a thick vine rises from the ground by the passage, steps over the plinth, winds up the
 *   shaft twice and runs along the crossbar wrapped around it, with two tendrils hanging from the bar.
 * - The broken right pillar: a thinner vine winds once up its lower half.
 * - A creeper crosses the ground over the fallen cap stone in front of the right pillar.
 */
export const GATE_PILLAR_HALF = 0.6;
/** Distance of a vine from the pillar axis, on each face: the shaft half width plus room for the tube. */
const GATE_WRAP = 0.7;
const CROSSBAR = { y: 3.9, radius: 0.12 } as const;

/**
 * Points winding around a square pillar at `cx`, `cz`: a rounded square (a superellipse) at `half` from
 * the axis, rising from `y0` to `y1` over `turns`, from angle `start` (0 is +x, π/2 is +z).
 */
export function squareSpiral(cx: number, cz: number, half: number, y0: number, y1: number, turns: number, start: number): Point3[] {
  const count = Math.max(2, Math.round(turns * 16));
  const points: Point3[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const angle = start + t * turns * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    points.push({
      x: cx + half * Math.sign(c) * Math.abs(c) ** 0.25,
      y: y0 + (y1 - y0) * t,
      z: cz + half * Math.sign(s) * Math.abs(s) ** 0.25,
    });
  }
  return points;
}

/** Points winding around the crossbar from `x0` to `x1`, `turns` times, starting below the bar. */
export function crossbarHelix(x0: number, x1: number, turns: number): Point3[] {
  const count = Math.max(2, Math.round(turns * 8));
  const points: Point3[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const angle = -Math.PI / 2 + t * turns * Math.PI * 2;
    points.push({ x: x0 + (x1 - x0) * t, y: CROSSBAR.y + CROSSBAR.radius * Math.sin(angle), z: CROSSBAR.radius * Math.cos(angle) });
  }
  return points;
}

function gateVines(): Vine[] {
  const left = -4.5;
  const right = 4.5;
  // Root by the passage, over the plinth steps (1.9 m wide to 0.3 m, 1.6 m wide to 0.6 m), then around the shaft.
  const leftClimb: Point3[] = [
    { x: -3.25, y: -0.02, z: 1.25 },
    { x: -3.6, y: 0.33, z: 1.0 },
    { x: -3.66, y: 0.64, z: 0.84 },
    ...squareSpiral(left, 0, GATE_WRAP, 0.78, 3.72, 1.875, Math.PI / 4),
    ...crossbarHelix(left + GATE_WRAP + 0.04, -1.9, 5),
  ];
  const hangers: VineStrand[] = [
    {
      points: [
        { x: -2.45, y: 3.8, z: 0.11 },
        { x: -2.4, y: 3.55, z: 0.14 },
        { x: -2.47, y: 3.28, z: 0.12 },
        { x: -2.42, y: 3.08, z: 0.13 },
      ],
      radiusStart: 0.012,
      radiusEnd: 0.004,
      thorns: false,
    },
    {
      points: [
        { x: -3.35, y: 3.8, z: -0.1 },
        { x: -3.3, y: 3.6, z: -0.13 },
        { x: -3.36, y: 3.42, z: -0.12 },
      ],
      radiusStart: 0.01,
      radiusEnd: 0.004,
      thorns: false,
    },
  ];
  const rightClimb: Point3[] = [
    { x: 3.25, y: -0.02, z: 1.2 },
    { x: 3.6, y: 0.33, z: 0.98 },
    { x: 3.66, y: 0.64, z: 0.84 },
    ...squareSpiral(right, 0, GATE_WRAP, 0.78, 2.5, 1.1, (3 * Math.PI) / 4),
  ];
  // Over the fallen cap stone (its top is at most 0.34 m up, around x 5.9, z 1.6).
  const creeper: Point3[] = [
    { x: 4.95, y: -0.02, z: 1.12 },
    { x: 5.3, y: 0.06, z: 1.32 },
    { x: 5.6, y: 0.38, z: 1.48 },
    { x: 5.95, y: 0.42, z: 1.62 },
    { x: 6.3, y: 0.3, z: 1.78 },
    { x: 6.62, y: 0.04, z: 1.95 },
    { x: 6.95, y: -0.02, z: 2.15 },
  ];
  return [
    [{ points: leftClimb, radiusStart: 0.04, radiusEnd: 0.009, thorns: true }, ...hangers],
    [{ points: rightClimb, radiusStart: 0.03, radiusEnd: 0.007, thorns: true }],
    [{ points: creeper, radiusStart: 0.026, radiusEnd: 0.006, thorns: true }],
  ];
}

/** The gate vines, in gate space. Fixed: the gate never changes. */
export const GATE_VINES: readonly Vine[] = gateVines();

/**
 * The hut vine, in the frame of the hut (origin on the ground at its centre, front wall at z = 2, side walls
 * at x = ±2.5, eaves at 2.6 m, the front gable rising to the ridge at 4.1 m). It roots by the front right
 * corner, climbs beside the corner post, crosses onto the front wall above the window and follows the
 * gable edge toward the ridge, with one tendril hanging from it.
 */
export const HUT_VINE: Vine = [
  {
    points: [
      { x: 3.0, y: -0.02, z: 2.55 },
      { x: 2.72, y: 0.12, z: 2.22 },
      { x: 2.68, y: 0.55, z: 2.18 },
      { x: 2.7, y: 1.0, z: 1.75 },
      { x: 2.66, y: 1.45, z: 2.2 },
      { x: 2.6, y: 1.95, z: 2.16 },
      { x: 2.36, y: 2.42, z: 2.12 },
      { x: 2.05, y: 2.74, z: 2.12 },
      { x: 1.7, y: 2.97, z: 2.12 },
      { x: 1.35, y: 3.15, z: 2.11 },
    ],
    radiusStart: 0.035,
    radiusEnd: 0.008,
    thorns: true,
  },
  {
    points: [
      { x: 2.05, y: 2.73, z: 2.13 },
      { x: 2.0, y: 2.5, z: 2.15 },
      { x: 2.06, y: 2.32, z: 2.14 },
      { x: 2.02, y: 2.16, z: 2.15 },
    ],
    radiusStart: 0.012,
    radiusEnd: 0.004,
    thorns: false,
  },
];
