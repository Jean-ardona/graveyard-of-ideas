import type { QualityLevel } from '../domain/types';
import { atmosphereBudget } from './atmosphere/budget';
import { CLEARING, GRAVE_SLOTS, HUT_POSITION, TERRAIN_SIZE } from './config';
import { createRandom, distanceToPaths } from './layout';

/**
 * Where the bones lie: small piles of a skull and a few bones along the path edges and beside and behind
 * the tombs, never on a path, never in front of a tomb (where its book is read), never near the hut or the
 * gate. The same quality always gives the same layout (fixed seed). No React or DOM.
 */

export type BoneKind = 'skull' | 'femur' | 'ribcage' | 'pelvis';

export const BONE_KINDS: readonly BoneKind[] = ['skull', 'femur', 'ribcage', 'pelvis'];

export interface BonePlacement {
  readonly kind: BoneKind;
  readonly x: number;
  readonly z: number;
  /** Turn around the vertical axis. */
  readonly yaw: number;
  /** A small lean away from the resting pose, in radians. */
  readonly tilt: number;
  /** Share of the bone's height pushed below the ground, so it looks half buried. */
  readonly sink: number;
  readonly scale: number;
}

/** How each kind rests on the ground: a turn about the x axis from the standing pose of the model. */
export const BONE_REST_PITCH: Readonly<Record<BoneKind, number>> = {
  skull: 0,
  femur: Math.PI / 2,
  ribcage: -Math.PI / 2,
  pelvis: -0.35,
};

/** Share of the height buried, as [smallest, largest], by kind. */
const SINK: Readonly<Record<BoneKind, readonly [number, number]>> = {
  skull: [0.15, 0.35],
  femur: [0.25, 0.5],
  ribcage: [0.3, 0.5],
  pelvis: [0.25, 0.45],
};

/** A point closer than this to a path's centre line is on the path or at its edge. */
export const PATH_CLEARANCE = 1.9;
/** Piles sit at most this far from a path's centre line when they are placed along a path. */
export const PATH_EDGE_REACH = 3.6;
/** Nothing within this distance of the hut, nor beyond this line towards the gate. */
export const HUT_CLEARANCE = 4.8;
export const GATE_LINE_Z = CLEARING.maxZ;
/** Within this distance of a slot, the half facing out from the tomb is kept free for reading. */
export const TOMB_FRONT_REACH = 3;
/** Centres of two piles are at least this far apart; bones of one pile spread this far from its centre. */
export const PILE_SPACING = 3;
export const PILE_RADIUS = 0.9;
/** Two bones of a pile are at least this far apart. */
export const BONE_SPACING = 0.35;

const EDGE_MARGIN = 3;

/** How many bones of each kind: the skulls come from the atmosphere budget. */
export function boneCounts(quality: QualityLevel): Record<BoneKind, number> {
  const skulls = atmosphereBudget(quality).skulls;
  return {
    skull: skulls,
    femur: Math.round(skulls * 1.25),
    ribcage: Math.max(1, Math.round(skulls / 4)),
    pelvis: Math.max(1, Math.round(skulls / 4)),
  };
}

/** How many of the piles lie in the clearing inside the gate: a few, so the way in is not empty. */
export function clearingPileCount(quality: QualityLevel): number {
  return Math.max(2, Math.round(atmosphereBudget(quality).skulls / 4));
}

/** True when (x, z) is inside the clearing. */
export function inClearing(x: number, z: number): boolean {
  return x >= CLEARING.minX && x <= CLEARING.maxX && z >= CLEARING.minZ && z <= CLEARING.maxZ;
}

/** True when (x, z) is in front of a tomb slot, close enough to be in the reading spot. */
function inFrontOfTomb(x: number, z: number): boolean {
  return GRAVE_SLOTS.some((slot) => {
    const dx = x - slot.x;
    const dz = z - slot.z;
    if (Math.hypot(dx, dz) >= TOMB_FRONT_REACH) return false;
    return dx * Math.sin(slot.rotation) + dz * Math.cos(slot.rotation) > -0.4;
  });
}

/** True when a bone may lie at (x, z). */
export function isBoneSpotFree(x: number, z: number): boolean {
  const half = TERRAIN_SIZE / 2 - EDGE_MARGIN;
  return (
    Math.abs(x) <= half &&
    Math.abs(z) <= half &&
    z < GATE_LINE_Z &&
    distanceToPaths(x, z) >= PATH_CLEARANCE &&
    Math.hypot(x - HUT_POSITION.x, z - HUT_POSITION.z) >= HUT_CLEARANCE &&
    !inFrontOfTomb(x, z)
  );
}

/** True when a pile may be centred at (x, z): a free spot near a path edge or close to a tomb. */
function isPileSpot(x: number, z: number): boolean {
  if (!isBoneSpotFree(x, z)) return false;
  const nearPath = distanceToPaths(x, z) <= PATH_EDGE_REACH;
  const nearTomb = GRAVE_SLOTS.some((slot) => Math.hypot(x - slot.x, z - slot.z) <= 2.6);
  return nearPath || nearTomb;
}

/** The kinds of every bone, pile by pile: each pile has one skull, and the other bones are dealt out in turn. */
function dealPiles(counts: Readonly<Record<BoneKind, number>>, random: () => number): BoneKind[][] {
  const piles: BoneKind[][] = Array.from({ length: Math.max(0, counts.skull) }, () => ['skull']);
  if (piles.length === 0) return [];
  const rest: BoneKind[] = [];
  for (const kind of ['femur', 'ribcage', 'pelvis'] as const) for (let index = 0; index < Math.max(0, counts[kind]); index += 1) rest.push(kind);
  let start = Math.floor(random() * piles.length);
  for (const kind of rest) {
    (piles[start % piles.length] as BoneKind[]).push(kind);
    start += 1;
  }
  return piles;
}

/**
 * Lays out the bones for the given counts. The first `clearingPiles` piles lie in the clearing inside the
 * gate (anywhere free there), the others along the paths and among the tombs. Every bone that fits is
 * placed; with the real graveyard every one fits. Deterministic for a seed.
 */
export function placeBones(counts: Readonly<Record<BoneKind, number>>, seed = 71, clearingPiles = 0): BonePlacement[] {
  const random = createRandom(seed);
  const half = TERRAIN_SIZE / 2 - EDGE_MARGIN;
  const centres: Array<{ x: number; z: number }> = [];
  const placements: BonePlacement[] = [];
  dealPiles(counts, random).forEach((pile, pileIndex) => {
    const inTheClearing = pileIndex < clearingPiles;
    let centre: { x: number; z: number } | null = null;
    for (let attempt = 0; attempt < 600 && centre === null; attempt += 1) {
      const x = inTheClearing ? CLEARING.minX + random() * (CLEARING.maxX - CLEARING.minX) : (random() * 2 - 1) * half;
      const z = inTheClearing ? CLEARING.minZ + random() * (CLEARING.maxZ - CLEARING.minZ) : (random() * 2 - 1) * half;
      const fits = inTheClearing ? isBoneSpotFree(x, z) : isPileSpot(x, z);
      if (fits && centres.every((other) => Math.hypot(x - other.x, z - other.z) >= PILE_SPACING)) centre = { x, z };
    }
    if (centre === null) return;
    const pileCentre = centre;
    centres.push(pileCentre);
    const inPile: Array<{ x: number; z: number }> = [];
    for (const kind of pile) {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        // The skull lies at the centre of its pile; the other bones are scattered around it.
        const radius = kind === 'skull' && inPile.length === 0 ? 0 : 0.3 + random() * (PILE_RADIUS - 0.3);
        const angle = random() * Math.PI * 2;
        const x = pileCentre.x + Math.cos(angle) * radius;
        const z = pileCentre.z + Math.sin(angle) * radius;
        if (!isBoneSpotFree(x, z) || inPile.some((other) => Math.hypot(x - other.x, z - other.z) < BONE_SPACING)) continue;
        inPile.push({ x, z });
        const [low, high] = SINK[kind];
        placements.push({
          kind,
          x,
          z,
          yaw: random() * Math.PI * 2,
          tilt: (random() - 0.5) * 0.5,
          sink: low + random() * (high - low),
          scale: 0.9 + random() * 0.2,
        });
        break;
      }
    }
  });
  return placements;
}
