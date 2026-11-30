import type { QualityLevel } from '../domain/types';
import { CLEARING, COLLIDERS, GRAVE_SLOTS, HUT_POSITION, PATHS, TERRAIN_SIZE } from './config';
import { createRandom, distanceToPaths, samplePath } from './layout';
import { LECTERN_POSITION } from './lecternLogic';
import { RISEN_STAND_POSITION } from './risenStandLogic';

/**
 * Where the dead grass and the thorny vines grow. No React or DOM. The grass is thickest along the path edges
 * (some tufts lean over the edge), rings the tombs, fills the clearing inside the gate and is sprinkled
 * over the open ground. The thorny vines start beside and behind tombs, near the paths and in the clearing.
 * Nothing grows in the middle of a path, in the reading spot in front of a tomb, in front of the lectern or
 * the stand of the book of the risen, against the hut or in the gate. Fixed seeds: the same quality always
 * gives the same ground.
 */

export interface CoverPlacement {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

const TUFTS: Readonly<Record<QualityLevel, number>> = { low: 220, medium: 380, high: 560 };
const VINES: Readonly<Record<QualityLevel, number>> = { low: 10, medium: 16, high: 22 };

export function grassCount(quality: QualityLevel): number {
  return TUFTS[quality];
}

/** How many creeping vines grow, at most. */
export function vineCount(quality: QualityLevel): number {
  return VINES[quality];
}

/** A tuft centre may sit this close to a path's centre line, so tufts lean over the edges but never fill the path. */
export const GRASS_PATH_CLEARANCE = 0.85;
/** A vine starts at least this far from a path's centre line. */
export const VINE_ROOT_PATH_CLEARANCE = 2.2;
/** In front of a tomb, the grass leaves this much room so the book on the plinth stays in view. */
export const GRASS_FRONT_REACH = 1.8;
/** Room kept free in front of the lectern and the stand of the book of the risen. */
export const DESK_CLEARANCE = 1.6;
const EDGE_MARGIN = 2;

function inFrontOfTomb(x: number, z: number, reach: number): boolean {
  return GRAVE_SLOTS.some((slot) => {
    const dx = x - slot.x;
    const dz = z - slot.z;
    if (Math.hypot(dx, dz) >= reach) return false;
    return dx * Math.sin(slot.rotation) + dz * Math.cos(slot.rotation) > -0.4;
  });
}

function inCollider(x: number, z: number, margin: number): boolean {
  return COLLIDERS.some((box) => {
    const dx = x - box.x;
    const dz = z - box.z;
    const cos = Math.cos(box.rotation);
    const sin = Math.sin(box.rotation);
    const along = dx * cos - dz * sin;
    const across = dx * sin + dz * cos;
    return Math.abs(along) <= box.halfWidth + margin && Math.abs(across) <= box.halfDepth + margin;
  });
}

/** True when grass, or the root of a vine when `root` is set, may grow at (x, z). */
export function isCoverSpotFree(x: number, z: number, root = false): boolean {
  const half = TERRAIN_SIZE / 2 - EDGE_MARGIN;
  if (Math.abs(x) > half || Math.abs(z) > half || z > CLEARING.maxZ) return false;
  if (distanceToPaths(x, z) < (root ? VINE_ROOT_PATH_CLEARANCE : GRASS_PATH_CLEARANCE)) return false;
  if (inFrontOfTomb(x, z, root ? 3 : GRASS_FRONT_REACH)) return false;
  if (inCollider(x, z, root ? 1 : 0.2)) return false;
  if (Math.hypot(x - HUT_POSITION.x, z - HUT_POSITION.z) < 3.2) return false;
  for (const desk of [LECTERN_POSITION, RISEN_STAND_POSITION]) {
    if (Math.hypot(x - desk.x, z - desk.z) < (root ? 3 : DESK_CLEARANCE)) return false;
  }
  return true;
}

/** A deterministic shuffle, so a smaller quality takes an even share of every kind of spot. */
function shuffle<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const kept = items[index] as T;
    items[index] = items[other] as T;
    items[other] = kept;
  }
  return items;
}

function spaced(list: readonly CoverPlacement[], x: number, z: number, spacing: number): boolean {
  return list.every((other) => Math.hypot(x - other.x, z - other.z) >= spacing);
}

/** Candidate tufts along both edges of every path, skipping some stretches so the edges look patchy. */
function pathEdgeTufts(random: () => number): Array<{ x: number; z: number }> {
  const spots: Array<{ x: number; z: number }> = [];
  for (const path of PATHS) {
    const samples = samplePath(path);
    samples.forEach((point, index) => {
      const previous = samples[Math.max(index - 1, 0)] ?? point;
      const next = samples[Math.min(index + 1, samples.length - 1)] ?? point;
      const length = Math.hypot(next.x - previous.x, next.z - previous.z) || 1;
      const nx = -(next.z - previous.z) / length;
      const nz = (next.x - previous.x) / length;
      for (const side of [-1, 1]) {
        for (let copy = 0; copy < 3; copy += 1) {
          if (random() < 0.3) continue;
          const offset = path.width / 2 - 0.1 + random() * 0.9;
          const along = (random() - 0.5) * 0.6;
          spots.push({ x: point.x + nx * side * offset + (nz * along), z: point.z + nz * side * offset - (nx * along) });
        }
      }
    });
  }
  return spots;
}

/** Candidate tufts in a ring around every grave slot, at its sides and back. */
function tombTufts(random: () => number): Array<{ x: number; z: number }> {
  const spots: Array<{ x: number; z: number }> = [];
  for (const slot of GRAVE_SLOTS) {
    for (let copy = 0; copy < 10; copy += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 0.9 + random() * 1.1;
      spots.push({ x: slot.x + Math.cos(angle) * radius, z: slot.z + Math.sin(angle) * radius });
    }
  }
  return spots;
}

function areaTufts(random: () => number, count: number, zone: { minX: number; maxX: number; minZ: number; maxZ: number }): Array<{ x: number; z: number }> {
  return Array.from({ length: count }, () => ({
    x: zone.minX + random() * (zone.maxX - zone.minX),
    z: zone.minZ + random() * (zone.maxZ - zone.minZ),
  }));
}

/** The grass tufts for a count: an even share of path edges, tombs, the clearing and the open ground. */
export function placeGrass(count: number, seed = 97): CoverPlacement[] {
  const random = createRandom(seed);
  const half = TERRAIN_SIZE / 2 - EDGE_MARGIN;
  const candidates = shuffle(
    [
      ...pathEdgeTufts(random),
      ...tombTufts(random),
      ...areaTufts(random, 220, CLEARING),
      ...areaTufts(random, 500, { minX: -half, maxX: half, minZ: -half, maxZ: half }),
    ],
    random,
  );
  const tufts: CoverPlacement[] = [];
  for (const spot of candidates) {
    if (tufts.length >= Math.max(0, Math.floor(count))) break;
    if (!isCoverSpotFree(spot.x, spot.z) || !spaced(tufts, spot.x, spot.z, 0.32)) continue;
    tufts.push({ x: spot.x, z: spot.z, yaw: random() * Math.PI * 2, scale: 0.7 + random() * 0.6 });
  }
  return tufts;
}

/** Where the creeping vines start, for a count: beside and behind tombs, near the paths, and a few in the clearing. */
export function placeVineRoots(count: number, seed = 131): CoverPlacement[] {
  const random = createRandom(seed);
  const half = TERRAIN_SIZE / 2 - EDGE_MARGIN;
  const target = Math.max(0, Math.floor(count));
  const roots: CoverPlacement[] = [];
  const inClearing = Math.min(target, Math.max(2, Math.round(target / 5)));
  for (let attempt = 0; attempt < 4000 && roots.length < target; attempt += 1) {
    const wantClearing = roots.length < inClearing;
    const x = wantClearing ? CLEARING.minX + random() * (CLEARING.maxX - CLEARING.minX) : (random() * 2 - 1) * half;
    const z = wantClearing ? CLEARING.minZ + random() * (CLEARING.maxZ - CLEARING.minZ) : (random() * 2 - 1) * half;
    if (!isCoverSpotFree(x, z, true) || !spaced(roots, x, z, 3)) continue;
    const nearTomb = GRAVE_SLOTS.some((slot) => Math.hypot(x - slot.x, z - slot.z) < 3.2);
    const nearPath = distanceToPaths(x, z) < 4;
    if (!wantClearing && !nearTomb && !nearPath) continue;
    roots.push({ x, z, yaw: random() * Math.PI * 2, scale: 0.75 + random() * 0.5 });
  }
  return roots;
}
