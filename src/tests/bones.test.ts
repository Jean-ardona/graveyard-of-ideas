/// <reference types="vite/client" />
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import { atmosphereBudget } from '../world/atmosphere/budget';
import { BONES_URL, buildBoneMeshes, extractBoneGeometries } from '../world/boneAssets';
import {
  BONE_KINDS,
  GATE_LINE_Z,
  HUT_CLEARANCE,
  PATH_CLEARANCE,
  PATH_EDGE_REACH,
  PILE_SPACING,
  TOMB_FRONT_REACH,
  boneCounts,
  isBoneSpotFree,
  placeBones,
} from '../world/boneLayout';
import type { BoneKind, BonePlacement } from '../world/boneLayout';
import { GRAVE_SLOTS, HUT_POSITION, PATHS } from '../world/config';
import { distanceToPaths, samplePath } from '../world/layout';

const ROOT = join(__dirname, '..', '..');
const ASSETS = readFileSync(join(ROOT, 'docs', 'ASSETS.md'), 'utf8');
const NIGHT = import.meta.glob<string>(['../world/NightScene.tsx'], { query: '?raw', import: 'default', eager: true });

function countOf(placements: readonly BonePlacement[], kind: BoneKind): number {
  return placements.filter((placement) => placement.kind === kind).length;
}

function inFront(x: number, z: number): boolean {
  return GRAVE_SLOTS.some((slot) => {
    const dx = x - slot.x;
    const dz = z - slot.z;
    return Math.hypot(dx, dz) < TOMB_FRONT_REACH && dx * Math.sin(slot.rotation) + dz * Math.cos(slot.rotation) > -0.4;
  });
}

describe('bone layout', () => {
  it('takes the number of skulls from the atmosphere budget, with more femurs and a few rib cages and pelvises', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      const counts = boneCounts(quality);
      expect(counts.skull).toBe(atmosphereBudget(quality).skulls);
      expect(counts.femur).toBeGreaterThan(counts.skull);
      expect(counts.ribcage).toBeGreaterThanOrEqual(1);
      expect(counts.pelvis).toBeGreaterThanOrEqual(1);
    }
    expect(boneCounts('low').skull).toBeLessThan(boneCounts('high').skull);
  });

  it.each(['low', 'medium', 'high'] as const)('places every bone at %s quality', (quality) => {
    const counts = boneCounts(quality);
    const placements = placeBones(counts);
    for (const kind of BONE_KINDS) expect(countOf(placements, kind), kind).toBe(counts[kind]);
  });

  it('Feature: world-bones, Property 1: no bone lies on a path, in front of a tomb, by the hut or past the gate', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      for (const placement of placeBones(boneCounts(quality))) {
        expect(distanceToPaths(placement.x, placement.z)).toBeGreaterThanOrEqual(PATH_CLEARANCE);
        expect(inFront(placement.x, placement.z)).toBe(false);
        expect(Math.hypot(placement.x - HUT_POSITION.x, placement.z - HUT_POSITION.z)).toBeGreaterThanOrEqual(HUT_CLEARANCE);
        expect(placement.z).toBeLessThan(GATE_LINE_Z);
        expect(isBoneSpotFree(placement.x, placement.z)).toBe(true);
      }
    }
  });

  it('Feature: world-bones, Property 2: a spot on a path or in a reading spot is never free', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: PATHS.length - 1 }), fc.double({ min: 0, max: 1, noNaN: true }), (pathIndex, share) => {
        const samples = samplePath(PATHS[pathIndex] as (typeof PATHS)[number]);
        const point = samples[Math.floor(share * (samples.length - 1))] as { x: number; z: number };
        expect(isBoneSpotFree(point.x, point.z)).toBe(false);
      }),
      { numRuns: 100 },
    );
    for (const slot of GRAVE_SLOTS) {
      const x = slot.x + Math.sin(slot.rotation) * 1.5;
      const z = slot.z + Math.cos(slot.rotation) * 1.5;
      expect(isBoneSpotFree(x, z)).toBe(false);
    }
  });

  it('groups the bones in piles around a skull, near a path edge or a tomb, with the piles spread apart', () => {
    const placements = placeBones(boneCounts('high'));
    const skulls = placements.filter((placement) => placement.kind === 'skull');
    for (let a = 0; a < skulls.length; a += 1) {
      const skull = skulls[a] as BonePlacement;
      const nearPath = distanceToPaths(skull.x, skull.z) <= PATH_EDGE_REACH;
      const nearTomb = GRAVE_SLOTS.some((slot) => Math.hypot(skull.x - slot.x, skull.z - slot.z) <= 2.6);
      expect(nearPath || nearTomb).toBe(true);
      for (let b = a + 1; b < skulls.length; b += 1) {
        const other = skulls[b] as BonePlacement;
        expect(Math.hypot(skull.x - other.x, skull.z - other.z)).toBeGreaterThanOrEqual(PILE_SPACING - 1e-9);
      }
    }
    // Every other bone lies close to some skull.
    for (const bone of placements.filter((placement) => placement.kind !== 'skull')) {
      const nearest = Math.min(...skulls.map((skull) => Math.hypot(bone.x - skull.x, bone.z - skull.z)));
      expect(nearest).toBeLessThanOrEqual(1);
    }
  });

  it('is the same layout every time, with every value in range', () => {
    const counts = boneCounts('medium');
    expect(placeBones(counts)).toEqual(placeBones(counts));
    expect(placeBones(counts, 1)).not.toEqual(placeBones(counts, 2));
    for (const placement of placeBones(counts)) {
      expect(placement.sink).toBeGreaterThan(0);
      expect(placement.sink).toBeLessThan(0.6);
      expect(placement.scale).toBeGreaterThanOrEqual(0.9);
      expect(placement.scale).toBeLessThanOrEqual(1.1);
      expect(Math.abs(placement.tilt)).toBeLessThanOrEqual(0.25);
    }
    expect(placeBones({ skull: 0, femur: 5, ribcage: 1, pelvis: 1 })).toEqual([]);
  });
});

/** A stand-in for the loaded model: one group per kind, each with box meshes posed somewhere in space. */
function fakeModel(missing?: BoneKind): THREE.Group {
  const scene = new THREE.Group();
  const shapes: Record<BoneKind, [number, number, number]> = {
    skull: [0.18, 0.3, 0.24],
    femur: [0.06, 0.5, 0.06],
    ribcage: [0.3, 0.4, 0.25],
    pelvis: [0.36, 0.28, 0.2],
  };
  BONE_KINDS.forEach((kind, index) => {
    if (kind === missing) return;
    const group = new THREE.Group();
    group.name = kind;
    group.position.set(index * 2, 1.5, -index);
    const [w, h, d] = shapes[kind];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    mesh.position.set(0.3, 0.2, 0.1);
    group.add(mesh);
    if (kind === 'skull') {
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.1));
      jaw.position.set(0.3, 0.02, 0.15);
      group.add(jaw);
    }
    scene.add(group);
  });
  return scene;
}

describe('bone assets', () => {
  it('turns each kind into one resting geometry, centred over the origin and sitting on the ground', () => {
    const geometries = extractBoneGeometries(fakeModel());
    expect(geometries).not.toBeNull();
    for (const kind of BONE_KINDS) {
      const geometry = (geometries as NonNullable<typeof geometries>)[kind];
      geometry.computeBoundingBox();
      const box = geometry.boundingBox as THREE.Box3;
      expect(box.min.y, kind).toBeCloseTo(0, 6);
      expect((box.min.x + box.max.x) / 2, kind).toBeCloseTo(0, 6);
      expect((box.min.z + box.max.z) / 2, kind).toBeCloseTo(0, 6);
      expect(geometry.getAttribute('normal'), kind).toBeDefined();
      expect(geometry.getAttribute('uv'), kind).toBeUndefined();
    }
    // The skull keeps its jaw: two boxes merged into one geometry.
    const skull = (geometries as NonNullable<typeof geometries>).skull;
    expect(skull.getAttribute('position').count).toBe(48);
    // The femur stood up in the model and now lies down.
    const femur = (geometries as NonNullable<typeof geometries>).femur;
    femur.computeBoundingBox();
    const size = (femur.boundingBox as THREE.Box3).getSize(new THREE.Vector3());
    expect(size.y).toBeLessThan(0.1);
    expect(size.z).toBeGreaterThan(0.45);
  });

  it('gives nothing, and frees what it made, when a kind is missing from the model', () => {
    const dispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    expect(extractBoneGeometries(fakeModel('ribcage'))).toBeNull();
    expect(dispose).toHaveBeenCalled();
    dispose.mockRestore();
  });

  it('places every bone with one instanced mesh per kind, on the ground and sunk by its share', () => {
    const geometries = extractBoneGeometries(fakeModel());
    if (geometries === null) throw new Error('no geometries');
    const placements = placeBones(boneCounts('low'));
    const ground = (x: number, z: number): number => 0.1 * Math.sin(x) + 0.05 * z;
    const material = new THREE.MeshStandardMaterial();
    const built = buildBoneMeshes(geometries, placements, material, ground);
    expect(built.meshes).toHaveLength(BONE_KINDS.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (const mesh of built.meshes) {
      const kind = mesh.name.replace('bones-', '') as BoneKind;
      const ofKind = placements.filter((placement) => placement.kind === kind);
      expect(mesh.count, kind).toBe(ofKind.length);
      expect(mesh.material).toBe(material);
      geometries[kind].computeBoundingBox();
      const height = (geometries[kind].boundingBox as THREE.Box3).max.y;
      ofKind.forEach((placement, index) => {
        mesh.getMatrixAt(index, matrix);
        matrix.decompose(position, turn, scale);
        expect(position.x).toBeCloseTo(placement.x, 5);
        expect(position.z).toBeCloseTo(placement.z, 5);
        expect(position.y).toBeCloseTo(ground(placement.x, placement.z) - placement.sink * height * placement.scale, 5);
        expect(scale.x).toBeCloseTo(placement.scale, 5);
      });
    }
    const disposed = built.meshes.map((mesh) => vi.spyOn(mesh, 'dispose'));
    built.dispose();
    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('adds the bones to the scene for the current quality', () => {
    const source = Object.values(NIGHT)[0] ?? '';
    expect(source).toMatch(/<BoneField quality=\{quality\} \/>/);
  });
});

/** The JSON chunk of a binary glTF file. */
function glbJson(bytes: Uint8Array): { nodes?: Array<{ name?: string }>; meshes?: Array<{ primitives: Array<{ indices?: number }> }>; accessors?: Array<{ count: number }>; images?: unknown[]; textures?: unknown[] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(0, true)).toBe(0x46546c67);
  const length = view.getUint32(12, true);
  expect(view.getUint32(16, true)).toBe(0x4e4f534a);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
}

describe('the bones model file', () => {
  const path = join(ROOT, 'public', ...BONES_URL.split('/').filter(Boolean));

  it('is the reduced model: the four kinds, no texture, and light enough for a weak GPU', () => {
    expect(existsSync(path)).toBe(true);
    const bytes = readFileSync(path);
    expect(bytes.byteLength).toBeLessThan(400 * 1024);
    const json = glbJson(bytes);
    const names = new Set((json.nodes ?? []).map((node) => node.name));
    for (const kind of BONE_KINDS) expect(names.has(kind), kind).toBe(true);
    expect(json.images ?? []).toHaveLength(0);
    expect(json.textures ?? []).toHaveLength(0);
    let triangles = 0;
    for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives) triangles += (json.accessors?.[primitive.indices ?? -1]?.count ?? 0) / 3;
    expect(triangles).toBeGreaterThan(2000);
    expect(triangles).toBeLessThan(12000);
  });

  it('is credited in the assets log under its CC BY license', () => {
    expect(ASSETS).toContain('models/bones.glb');
    expect(ASSETS).toMatch(/CC BY 4\.0/);
  });

  it('ships no unreduced model: nothing else in public is a 3D model', () => {
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(gltf|glb|bin|fbx|obj)$/i.test(entry.name)) found.push(full.replace(/\\/g, '/'));
      }
    };
    walk(join(ROOT, 'public'));
    expect(found.map((file) => file.split('/public/')[1])).toEqual(['models/bones.glb']);
  });
});
