/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GRAVE_SLOTS } from '../world/config';
import { placeVineRoots, vineCount } from '../world/groundCover';
import { distanceToPaths } from '../world/layout';
import { tombShapeForSlot } from '../world/tombLogic';
import { TUBE_SIDES, createVineGeometry, taperedTube, thornsAlong, tombVine } from '../world/vineAssets';
import {
  GATE_PILLAR_HALF,
  GATE_VINES,
  HUT_VINE,
  MIN_VINE_POINTS,
  TOMB_VINE_PATH,
  crossbarHelix,
  squareSpiral,
  TOMB_VINE_SLOTS,
  VINE_PATH_CLEARANCE,
  VINE_STEP,
  creepingVine,
  creepingVines,
  inTombFootprint,
  isVineSpotFree,
  wrappedSlots,
} from '../world/vines';
import type { Vine, VineStrand } from '../world/vines';

const SOURCES = import.meta.glob<string>(['../world/NightScene.tsx', '../world/atmosphere/GroundCover.tsx'], { query: '?raw', import: 'default', eager: true });

function source(name: string): string {
  return Object.entries(SOURCES).find(([file]) => file.endsWith(`/${name}`))?.[1] ?? '';
}

const ground = (x: number, z: number): number => 0.3 * Math.sin(x * 0.17 + 1) * Math.cos(z * 0.13);
const flat = (): number => 0;

function length(strand: VineStrand): number {
  let total = 0;
  for (let index = 1; index < strand.points.length; index += 1) {
    const a = strand.points[index - 1];
    const b = strand.points[index];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

describe('creeping vines', () => {
  const vines: Vine[] = creepingVines(placeVineRoots(vineCount('high')), ground);

  it('grows most of the vines that have a root, each a long thin strand', () => {
    expect(vines.length).toBeGreaterThanOrEqual(Math.ceil(vineCount('high') * 0.6));
    for (const vine of vines) {
      const main = vine[0] as VineStrand;
      expect(main.points.length).toBeGreaterThanOrEqual(MIN_VINE_POINTS);
      expect(length(main)).toBeGreaterThan(MIN_VINE_POINTS * VINE_STEP * 0.8);
      expect(length(main)).toBeLessThan(8);
      // Long and slender: far longer than it is thick, and thinning to its tip.
      expect(main.radiusStart).toBeLessThan(0.06);
      expect(main.radiusEnd).toBeLessThan(main.radiusStart);
      expect(main.thorns).toBe(true);
    }
  });

  it('Feature: world-ground, Property 5: no vine crosses a path, a reading spot or a tomb', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      for (const vine of creepingVines(placeVineRoots(vineCount(quality)), ground)) {
        for (const strand of vine) {
          for (const point of strand.points) {
            expect(distanceToPaths(point.x, point.z)).toBeGreaterThanOrEqual(VINE_PATH_CLEARANCE);
            expect(inTombFootprint(point.x, point.z)).toBe(false);
            expect(isVineSpotFree(point.x, point.z)).toBe(true);
          }
        }
      }
    }
  });

  it('creeps low, like a snake: it hugs the ground, dips into it at both ends and winds from side to side', () => {
    for (const vine of vines) {
      const main = vine[0] as VineStrand;
      const first = main.points[0];
      const last = main.points[main.points.length - 1];
      if (!first || !last) throw new Error('empty vine');
      expect(first.y).toBeLessThan(ground(first.x, first.z));
      expect(last.y).toBeLessThan(ground(last.x, last.z));
      let turns = 0;
      let previous = 0;
      for (let index = 0; index < main.points.length; index += 1) {
        const point = main.points[index];
        if (!point) continue;
        const lift = point.y - ground(point.x, point.z);
        expect(lift).toBeLessThanOrEqual(0.33);
        expect(lift).toBeGreaterThanOrEqual(-0.04);
        if (index >= 2) {
          const a = main.points[index - 2];
          const b = main.points[index - 1];
          if (a && b) {
            const cross = (b.x - a.x) * (point.z - b.z) - (b.z - a.z) * (point.x - b.x);
            if (cross !== 0 && previous !== 0 && Math.sign(cross) !== Math.sign(previous)) turns += 1;
            if (cross !== 0) previous = cross;
          }
        }
      }
      if (main.points.length >= 12) expect(turns).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives some vines a curled tendril', () => {
    const curls = vines.flatMap((vine) => vine.slice(1));
    expect(curls.length).toBeGreaterThan(0);
    for (const curl of curls) {
      expect(curl.thorns).toBe(false);
      expect(curl.radiusStart).toBeLessThan((vines[0]?.[0] as VineStrand).radiusStart);
    }
  });

  it('is the same vine every time, and gives up when the root has no room', () => {
    const root = placeVineRoots(1)[0];
    if (!root) throw new Error('no root');
    expect(creepingVine(root, 5, flat)).toEqual(creepingVine(root, 5, flat));
    const slot = GRAVE_SLOTS[0];
    if (!slot) throw new Error('no slot');
    expect(creepingVine({ x: slot.x, z: slot.z, yaw: 0, scale: 1 }, 5, flat)).toBeNull();
  });
});

describe('grave vines', () => {
  it('wraps only tombs that stand, a few by quality, in a fixed order', () => {
    const all = GRAVE_SLOTS.map((_, slot) => slot);
    expect(wrappedSlots(all, 'low')).toEqual(TOMB_VINE_SLOTS.slice(0, 4));
    expect(wrappedSlots(all, 'high')).toHaveLength(8);
    expect(wrappedSlots([], 'high')).toEqual([]);
    expect(wrappedSlots([3, 6], 'low')).toEqual([3, 6]);
    expect(new Set(TOMB_VINE_SLOTS).size).toBe(GRAVE_SLOTS.length);
  });

  it('Feature: world-ground, Property 6: a grave vine never touches the front of its tomb and stays outside its stone', () => {
    // Tomb space: the body is at most 1.2 m wide and 0.5 m deep (front face at z = 0.25), the base 1.6 by 0.9.
    for (const point of TOMB_VINE_PATH) {
      expect(point.z).toBeLessThan(0.2);
      const insideBody = Math.abs(point.x) < 0.67 && Math.abs(point.z) < 0.32 && point.y > 0.1;
      const insideBase = Math.abs(point.x) < 0.87 && Math.abs(point.z) < 0.52 && point.y < 0.18 && !point.ground;
      expect(insideBody, JSON.stringify(point)).toBe(false);
      expect(insideBase, JSON.stringify(point)).toBe(false);
    }
  });

  it('comes out of the ground behind the tomb, climbs it, crosses the back and goes back down', () => {
    const first = TOMB_VINE_PATH[0];
    const last = TOMB_VINE_PATH[TOMB_VINE_PATH.length - 1];
    expect(first?.ground).toBe(true);
    expect(last?.ground).toBe(true);
    expect(first?.z).toBeLessThan(0);
    expect(Math.max(...TOMB_VINE_PATH.map((point) => point.y))).toBeGreaterThan(0.9);
    const high = TOMB_VINE_PATH.filter((point) => point.y > 0.8);
    expect(Math.min(...high.map((point) => point.x))).toBeLessThan(-0.4);
    expect(Math.max(...high.map((point) => point.x))).toBeGreaterThan(0.2);
  });

  it('turns with its tomb and follows the terrain where it touches the ground', () => {
    for (const [slot, place] of GRAVE_SLOTS.entries()) {
      const descriptor = { slot, x: place.x, z: place.z, rotation: place.rotation, lean: 0.03, shape: tombShapeForSlot(slot) };
      const [main] = tombVine(descriptor, ground);
      if (!main) throw new Error('no strand');
      expect(main.points).toHaveLength(TOMB_VINE_PATH.length);
      const first = main.points[0];
      const top = main.points.reduce((best, point) => (point.y > best.y ? point : best), main.points[0] as (typeof main.points)[number]);
      if (!first) throw new Error('no point');
      expect(first.y).toBeCloseTo(ground(first.x, first.z) - 0.02, 9);
      expect(top.y - ground(place.x, place.z)).toBeGreaterThan(0.9);
      // Every point stays near its tomb.
      for (const point of main.points) expect(Math.hypot(point.x - place.x, point.z - place.z)).toBeLessThan(2.6);
      // The climbing part is behind the front face of the tomb, whatever its turn.
      for (const point of main.points.filter((candidate) => candidate.y - ground(place.x, place.z) > 0.3)) {
        const along = (point.x - place.x) * Math.sin(place.rotation) + (point.z - place.z) * Math.cos(place.rotation);
        expect(along).toBeLessThan(0.25);
      }
    }
  });

  it('climbs the other side on every other slot, so neighbouring tombs do not look alike', () => {
    const place = GRAVE_SLOTS[0];
    if (!place) throw new Error('no slot');
    const base = { x: 0, z: 0, rotation: 0, lean: 0, shape: 'rounded' as const };
    const even = tombVine({ ...base, slot: 0 }, flat)[0]?.points[0];
    const odd = tombVine({ ...base, slot: 1 }, flat)[0]?.points[0];
    expect(even?.x).toBeCloseTo(-(odd?.x ?? 0), 9);
  });
});

describe('vine geometry', () => {
  const strand: VineStrand = {
    points: [
      { x: 0, y: 0, z: 0 },
      { x: 0.5, y: 0.1, z: 0.2 },
      { x: 1, y: 0.05, z: 0.6 },
      { x: 1.6, y: 0, z: 0.7 },
    ],
    radiusStart: 0.04,
    radiusEnd: 0.008,
    thorns: true,
  };

  it('makes a tube that thins from root to tip', () => {
    const tube = taperedTube(strand);
    const position = tube.getAttribute('position');
    const rings = position.count / TUBE_SIDES;
    expect(Number.isInteger(rings)).toBe(true);
    const ringRadius = (ring: number): number => {
      const centre = new THREE.Vector3();
      for (let side = 0; side < TUBE_SIDES; side += 1) centre.add(new THREE.Vector3().fromBufferAttribute(position, ring * TUBE_SIDES + side));
      centre.divideScalar(TUBE_SIDES);
      return new THREE.Vector3().fromBufferAttribute(position, ring * TUBE_SIDES).distanceTo(centre);
    };
    expect(ringRadius(0)).toBeCloseTo(0.04, 2);
    expect(ringRadius(rings - 1)).toBeCloseTo(0.008, 2);
    expect(tube.getAttribute('normal').count).toBe(position.count);
    tube.dispose();
  });

  it('grows thorns along a thorny strand, none along a plain one', () => {
    const thorns = thornsAlong(strand, 3);
    expect(thorns.length).toBeGreaterThanOrEqual(3);
    for (const thorn of thorns) {
      thorn.computeBoundingSphere();
      expect((thorn.boundingSphere as THREE.Sphere).radius).toBeLessThan(0.08);
      thorn.dispose();
    }
    const plain = createVineGeometry([[{ ...strand, thorns: false }]]);
    const thorny = createVineGeometry([[strand]]);
    expect((thorny?.getAttribute('position').count ?? 0)).toBeGreaterThan(plain?.getAttribute('position').count ?? 0);
    plain?.dispose();
    thorny?.dispose();
  });

  it('merges every vine into one geometry, light on triangles, and gives nothing for no vine', () => {
    expect(createVineGeometry([])).toBeNull();
    const geometry = createVineGeometry(creepingVines(placeVineRoots(vineCount('low')), ground));
    if (geometry === null) throw new Error('no vines');
    expect((geometry.index?.count ?? 0) / 3).toBeLessThan(25000);
    expect(geometry.getAttribute('uv')).toBeUndefined();
    geometry.dispose();
  });

  it('replaces the round brambles with creeping vines, and wraps the tombs', () => {
    expect(source('GroundCover.tsx')).toMatch(/creepingVines\(placeVineRoots\(vineCount\(quality\)\), terrainHeight\)/);
    expect(source('GroundCover.tsx')).not.toMatch(/ramble/);
    expect(source('NightScene.tsx')).toMatch(/<TombVines quality=\{quality\} \/>/);
  });
});

describe('gate vines', () => {
  const strands = GATE_VINES.flat();

  it('are finite, taper from root to tip, and make one merged geometry', () => {
    expect(GATE_VINES).toHaveLength(3);
    for (const strand of strands) {
      expect(strand.points.length).toBeGreaterThanOrEqual(3);
      expect(strand.radiusStart).toBeGreaterThan(strand.radiusEnd);
      for (const point of strand.points) expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
    }
    const geometry = createVineGeometry(GATE_VINES);
    expect(geometry).not.toBeNull();
    geometry?.dispose();
  });

  it('never pass through a pillar shaft, and stay out of the passage above head height', () => {
    for (const strand of strands) {
      for (const point of strand.points) {
        for (const pillar of [-4.5, 4.5]) {
          const inside = Math.abs(point.x - pillar) < GATE_PILLAR_HALF && Math.abs(point.z) < GATE_PILLAR_HALF && point.y > 0.6 && point.y < 4.4;
          expect(inside, `${point.x}, ${point.y}, ${point.z}`).toBe(false);
        }
        // In the passage (between the pillars) a vine is either on the ground or up on the crossbar.
        if (Math.abs(point.x) < 3.55) expect(point.y < 0.1 || point.y > 3.0, `${point.x}, ${point.y}`).toBe(true);
      }
    }
  });

  it('wind around the pillar and the crossbar at their own distance', () => {
    for (const point of squareSpiral(0, 0, 0.7, 1, 2, 2, 0)) {
      expect(Math.max(Math.abs(point.x), Math.abs(point.z))).toBeGreaterThanOrEqual(GATE_PILLAR_HALF);
    }
    for (const point of crossbarHelix(-3, -2, 3)) expect(Math.hypot(point.y - 3.9, point.z)).toBeCloseTo(0.12, 9);
  });
});

describe('hut vine', () => {
  it('stays outside the walls and under the roof edge, and makes a geometry', () => {
    const pitch = Math.atan2(4.1 - 2.6, 2.5);
    for (const strand of HUT_VINE) {
      for (const point of strand.points) {
        expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
        const insideWalls = Math.abs(point.x) < 2.56 && Math.abs(point.z) < 2.06 && point.y < 2.6;
        expect(insideWalls, `${point.x}, ${point.y}, ${point.z}`).toBe(false);
        // Under the roof slope wherever it runs on the front gable.
        if (Math.abs(point.x) < 2.5) expect(point.y).toBeLessThan(4.1 - Math.abs(point.x) * Math.tan(pitch));
      }
    }
    const geometry = createVineGeometry([HUT_VINE]);
    expect(geometry).not.toBeNull();
    geometry?.dispose();
  });
});
