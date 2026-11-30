/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import { GRASS_SWAY, GRASS_SWAY_HEADER, grassSwayAt, grassSwayChunk } from '../world/atmosphere/grassSway';
import { boneCounts, clearingPileCount, inClearing, placeBones } from '../world/boneLayout';
import { CLEARING, GRAVE_SLOTS, HUT_POSITION, PATHS } from '../world/config';
import {
  VINE_ROOT_PATH_CLEARANCE,
  GRASS_FRONT_REACH,
  GRASS_PATH_CLEARANCE,
  vineCount,
  grassCount,
  isCoverSpotFree,
  placeVineRoots,
  placeGrass,
} from '../world/groundCover';
import {
  BLADE_SEGMENTS,
  TUFT_BLADES,
  createCoverMesh,
  createGrassMaterial,
  createTuftGeometry,
} from '../world/groundCoverAssets';
import { distanceToPaths, samplePath } from '../world/layout';
import { LECTERN_POSITION } from '../world/lecternLogic';
import { RISEN_STAND_POSITION } from '../world/risenStandLogic';
import { CLEARING_TREE_PLACEMENTS } from '../world/scenery';

const SOURCES = import.meta.glob<string>(['../world/NightScene.tsx', '../world/DeadTrees.tsx'], { query: '?raw', import: 'default', eager: true });

function source(name: string): string {
  return Object.entries(SOURCES).find(([file]) => file.endsWith(`/${name}`))?.[1] ?? '';
}

function readingSpot(x: number, z: number, reach: number): boolean {
  return GRAVE_SLOTS.some((slot) => {
    const dx = x - slot.x;
    const dz = z - slot.z;
    return Math.hypot(dx, dz) < reach && dx * Math.sin(slot.rotation) + dz * Math.cos(slot.rotation) > -0.4;
  });
}

describe('grass layout', () => {
  it.each(['low', 'medium', 'high'] as const)('places every tuft and vine root at %s quality', (quality) => {
    expect(placeGrass(grassCount(quality))).toHaveLength(grassCount(quality));
    expect(placeVineRoots(vineCount(quality))).toHaveLength(vineCount(quality));
  });

  it('grows more at higher quality', () => {
    expect(grassCount('low')).toBeLessThan(grassCount('medium'));
    expect(grassCount('medium')).toBeLessThan(grassCount('high'));
    expect(vineCount('low')).toBeLessThan(vineCount('high'));
  });

  it('Feature: world-ground, Property 1: nothing grows in a path, a reading spot, a desk spot, the hut or past the gate', () => {
    for (const quality of ['low', 'high'] as const) {
      for (const tuft of placeGrass(grassCount(quality))) {
        expect(distanceToPaths(tuft.x, tuft.z)).toBeGreaterThanOrEqual(GRASS_PATH_CLEARANCE);
        expect(readingSpot(tuft.x, tuft.z, GRASS_FRONT_REACH)).toBe(false);
        expect(tuft.z).toBeLessThanOrEqual(CLEARING.maxZ);
        for (const desk of [LECTERN_POSITION, RISEN_STAND_POSITION]) expect(Math.hypot(tuft.x - desk.x, tuft.z - desk.z)).toBeGreaterThanOrEqual(1.6);
        expect(Math.hypot(tuft.x - HUT_POSITION.x, tuft.z - HUT_POSITION.z)).toBeGreaterThanOrEqual(3.2);
      }
      for (const root of placeVineRoots(vineCount(quality))) {
        expect(distanceToPaths(root.x, root.z)).toBeGreaterThanOrEqual(VINE_ROOT_PATH_CLEARANCE);
        expect(readingSpot(root.x, root.z, 3)).toBe(false);
        expect(isCoverSpotFree(root.x, root.z, true)).toBe(true);
      }
    }
  });

  it('Feature: world-ground, Property 2: the middle of a path is never free for grass', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: PATHS.length - 1 }), fc.double({ min: 0, max: 1, noNaN: true }), (pathIndex, share) => {
        const samples = samplePath(PATHS[pathIndex] as (typeof PATHS)[number]);
        const point = samples[Math.floor(share * (samples.length - 1))] as { x: number; z: number };
        expect(isCoverSpotFree(point.x, point.z)).toBe(false);
        expect(isCoverSpotFree(point.x, point.z, true)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('lines the path edges: most stretches of every path have a tuft at their edge', () => {
    const tufts = placeGrass(grassCount('high'));
    for (const path of PATHS) {
      const samples = samplePath(path);
      let lined = 0;
      for (const point of samples) {
        const edge = tufts.some((tuft) => {
          const distance = Math.hypot(tuft.x - point.x, tuft.z - point.z);
          return distance >= path.width / 2 - 0.4 && distance <= path.width / 2 + 1;
        });
        if (edge) lined += 1;
      }
      expect(lined / samples.length).toBeGreaterThan(0.6);
    }
  });

  it('fills the clearing inside the gate, and keeps tufts spread out', () => {
    const tufts = placeGrass(grassCount('low'));
    expect(tufts.filter((tuft) => inClearing(tuft.x, tuft.z)).length).toBeGreaterThan(grassCount('low') * 0.08);
    for (let a = 0; a < tufts.length; a += 1) {
      for (let b = a + 1; b < tufts.length; b += 1) {
        expect(Math.hypot((tufts[a]?.x ?? 0) - (tufts[b]?.x ?? 0), (tufts[a]?.z ?? 0) - (tufts[b]?.z ?? 0))).toBeGreaterThanOrEqual(0.32 - 1e-9);
      }
    }
    expect(placeVineRoots(vineCount('low')).filter((root) => inClearing(root.x, root.z)).length).toBeGreaterThanOrEqual(2);
  });

  it('is the same ground every time', () => {
    expect(placeGrass(100)).toEqual(placeGrass(100));
    expect(placeVineRoots(10)).toEqual(placeVineRoots(10));
    expect(placeGrass(0)).toEqual([]);
  });
});

describe('the clearing', () => {
  it('has small dead trees inside it, clear of the road and the tombs, in the same draw call as the other trees', () => {
    expect(CLEARING_TREE_PLACEMENTS.length).toBeGreaterThanOrEqual(6);
    for (const tree of CLEARING_TREE_PLACEMENTS) {
      expect(inClearing(tree.x, tree.z)).toBe(true);
      expect(distanceToPaths(tree.x, tree.z)).toBeGreaterThanOrEqual(1.7);
      expect(tree.scale).toBeLessThanOrEqual(0.72);
      for (const slot of GRAVE_SLOTS) expect(Math.hypot(tree.x - slot.x, tree.z - slot.z)).toBeGreaterThanOrEqual(3);
    }
    expect(source('DeadTrees.tsx')).toMatch(/CLEARING_TREE_PLACEMENTS\.slice\(0, Math\.ceil\(count \/ 2\)\)/);
  });

  it('has a few bone piles of its own, reaching to the main road', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      const placements = placeBones(boneCounts(quality), undefined, clearingPileCount(quality));
      const skulls = placements.filter((placement) => placement.kind === 'skull' && inClearing(placement.x, placement.z));
      expect(skulls.length, quality).toBeGreaterThanOrEqual(clearingPileCount(quality));
      expect(placements.filter((placement) => placement.kind === 'skull')).toHaveLength(boneCounts(quality).skull);
    }
  });
});

describe('grass sway', () => {
  const anyNumber = fc.oneof(fc.double({ min: -1e4, max: 1e4, noNaN: true }), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, 0));

  it('Feature: world-ground, Property 3: a blade moves within its reach, the root never moves, and calm grass is still', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, anyNumber, anyNumber, anyNumber, (bend, time, x, z, strength) => {
        const [dx, dz] = grassSwayAt(bend, time, x, z, strength);
        expect(Number.isFinite(dx) && Number.isFinite(dz)).toBe(true);
        expect(Math.abs(dx)).toBeLessThanOrEqual(GRASS_SWAY.reachX + 1e-12);
        expect(Math.abs(dz)).toBeLessThanOrEqual(GRASS_SWAY.reachZ + 1e-12);
        expect(grassSwayAt(0, time, x, z, strength)).toEqual([0, 0]);
        expect(grassSwayAt(bend, time, x, z, 0)).toEqual([0, 0]);
      }),
      { numRuns: 300 },
    );
  });

  it('Feature: world-ground, Property 4: every tip leans the same way, more at the tip than halfway, and moves smoothly', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1000, noNaN: true }), fc.double({ min: -25, max: 25, noNaN: true }), fc.double({ min: -25, max: 25, noNaN: true }), (time, x, z) => {
        const [tipX, tipZ] = grassSwayAt(1, time, x, z, 1);
        const [midX] = grassSwayAt(0.5, time, x, z, 1);
        expect(tipX).toBeGreaterThanOrEqual(0);
        expect(tipZ).toBeGreaterThanOrEqual(0);
        expect(Math.abs(midX)).toBeLessThanOrEqual(Math.abs(tipX) / 4 + 1e-12);
        const [laterX] = grassSwayAt(1, time + 1 / 60, x, z, 1);
        expect(Math.abs(laterX - tipX)).toBeLessThan(0.01);
      }),
      { numRuns: 300 },
    );
  });

  it('runs the same formula in the shader, after the instance transform and before the view', () => {
    const chunk = grassSwayChunk();
    expect(GRASS_SWAY_HEADER).toContain('attribute float aBend;');
    expect(GRASS_SWAY_HEADER).toContain('uniform float uGrassTime;');
    expect(GRASS_SWAY_HEADER).toContain('uniform float uGrassSway;');
    const instance = chunk.indexOf('mvPosition = instanceMatrix * mvPosition;');
    const sway = chunk.indexOf('mvPosition.x += grassAmount');
    const view = chunk.indexOf('mvPosition = modelViewMatrix * mvPosition;');
    expect(instance).toBeGreaterThan(-1);
    expect(sway).toBeGreaterThan(instance);
    expect(view).toBeGreaterThan(sway);
    expect(chunk).toContain('gl_Position = projectionMatrix * mvPosition;');
    expect(chunk).toContain('aBend * aBend * uGrassSway');
    expect(chunk).toContain(GRASS_SWAY.reachX.toFixed(5));
  });

  it('puts the sway into the grass material when it compiles, with a cache key of its own', () => {
    const uniforms = { uGrassTime: { value: 3 }, uGrassSway: { value: 1 } };
    const material = createGrassMaterial(uniforms);
    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n#include <fog_vertex>\n}',
      fragmentShader: '',
    };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.uniforms.uGrassTime).toBe(uniforms.uGrassTime);
    expect(shader.uniforms.uGrassSway).toBe(uniforms.uGrassSway);
    expect(shader.vertexShader).toContain('attribute float aBend;');
    expect(shader.vertexShader).not.toContain('#include <project_vertex>');
    expect(shader.vertexShader).toContain('grassAmount');
    expect(material.customProgramCacheKey()).toBe('dead-grass-sway');
    expect(material.vertexColors).toBe(true);
    expect(material.side).toBe(THREE.DoubleSide);
    material.dispose();
  });
});

describe('ground cover shapes', () => {
  it('makes a tuft of thin blades, bending from the root to the tip, darker at the root', () => {
    const tuft = createTuftGeometry();
    const position = tuft.getAttribute('position');
    const bend = tuft.getAttribute('aBend');
    const color = tuft.getAttribute('color');
    expect(bend.count).toBe(position.count);
    expect(color.count).toBe(position.count);
    expect(tuft.getAttribute('normal').count).toBe(position.count);
    expect((tuft.index?.count ?? 0) / 3).toBe(TUFT_BLADES * BLADE_SEGMENTS * 2);
    for (let index = 0; index < position.count; index += 1) {
      const t = bend.getX(index);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
      if (t === 0) expect(position.getY(index)).toBeCloseTo(0, 9);
      expect(color.getX(index)).toBeCloseTo(0.45 + 0.55 * t, 6);
    }
    tuft.computeBoundingBox();
    const box = tuft.boundingBox as THREE.Box3;
    expect(box.max.y).toBeLessThan(0.65);
    expect(box.max.y).toBeGreaterThan(0.25);
    expect(Array.from(createTuftGeometry().getAttribute('position').array)).toEqual(Array.from(position.array));
    tuft.dispose();
  });

  it('stands every copy on the ground, turned and scaled', () => {
    const geometry = createTuftGeometry();
    const material = new THREE.MeshBasicMaterial();
    const placements = placeGrass(40);
    const ground = (x: number, z: number): number => 0.2 * Math.sin(x * 0.3) + 0.1 * z;
    const mesh = createCoverMesh(geometry, material, placements, ground);
    expect(mesh.count).toBe(placements.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    placements.forEach((placement, index) => {
      mesh.getMatrixAt(index, matrix);
      matrix.decompose(position, turn, scale);
      expect(position.x).toBeCloseTo(placement.x, 5);
      expect(position.y).toBeCloseTo(ground(placement.x, placement.z), 5);
      expect(position.z).toBeCloseTo(placement.z, 5);
      expect(scale.y).toBeCloseTo(placement.scale, 5);
    });
    mesh.dispose();
    geometry.dispose();
  });

  it('adds the ground cover to the scene for the current quality', () => {
    expect(source('NightScene.tsx')).toMatch(/<GroundCover quality=\{quality\} \/>/);
  });
});
