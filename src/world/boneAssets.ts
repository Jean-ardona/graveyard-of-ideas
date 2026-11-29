import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BONE_KINDS, BONE_REST_PITCH } from './boneLayout';
import type { BoneKind, BonePlacement } from './boneLayout';

/**
 * The bones on the GPU (adapter: Three.js, no React). The reduced skeleton model has one top-level node per
 * kind (`skull`, `femur`, `ribcage`, `pelvis`, made by `scripts/reduce-skeleton.mjs`). Each kind becomes one
 * geometry, turned into its resting pose and moved so it is centred over the origin and sits on y = 0;
 * then one instanced mesh per kind places every bone of that kind, so all the bones are four draw calls.
 */

export type BoneGeometries = Readonly<Record<BoneKind, THREE.BufferGeometry>>;

/** URL of the reduced skeleton model. */
export const BONES_URL = '/models/bones.glb';

const UP = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);

/** One geometry for every mesh under `group`, in the group's space, with positions and normals only. */
function mergeGroup(group: THREE.Object3D): THREE.BufferGeometry | null {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const parts: THREE.BufferGeometry[] = [];
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.geometry;
    const part = new THREE.BufferGeometry();
    part.setAttribute('position', source.getAttribute('position').clone());
    const normal = source.getAttribute('normal');
    if (normal) part.setAttribute('normal', normal.clone());
    if (source.index) part.setIndex(source.index.clone());
    part.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
    parts.push(part);
  });
  if (parts.length === 0) return null;
  const hasNormals = parts.every((part) => part.getAttribute('normal') !== undefined);
  if (!hasNormals) parts.forEach((part) => part.deleteAttribute('normal'));
  const merged = parts.length === 1 ? parts[0] ?? null : mergeGeometries(parts);
  if (parts.length > 1) parts.forEach((part) => part.dispose());
  if (merged === null) return null;
  if (!hasNormals) merged.computeVertexNormals();
  return merged;
}

/**
 * The resting geometry of every kind from a loaded model scene, or `null` when a kind is missing. Each one
 * is turned by `BONE_REST_PITCH`, centred over the origin and lifted to sit on y = 0.
 */
export function extractBoneGeometries(scene: THREE.Object3D): BoneGeometries | null {
  const result: Partial<Record<BoneKind, THREE.BufferGeometry>> = {};
  for (const kind of BONE_KINDS) {
    const group = scene.getObjectByName(kind);
    const geometry = group === undefined ? null : mergeGroup(group);
    if (geometry === null) {
      Object.values(result).forEach((made) => made?.dispose());
      return null;
    }
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationAxis(AXIS_X, BONE_REST_PITCH[kind]));
    geometry.computeBoundingBox();
    const box = geometry.boundingBox as THREE.Box3;
    const centre = box.getCenter(new THREE.Vector3());
    geometry.translate(-centre.x, -box.min.y, -centre.z);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    result[kind] = geometry;
  }
  return result as BoneGeometries;
}

export interface BoneMeshes {
  readonly meshes: readonly THREE.InstancedMesh[];
  /** Frees the instanced meshes. The geometries and the material belong to the caller. */
  dispose(): void;
}

/**
 * One instanced mesh per kind, placing every bone of `placements`: on the ground given by `groundAt`,
 * sunk by its share of its height, turned by its yaw and lean, and scaled. A kind with no bone gets no
 * mesh.
 */
export function buildBoneMeshes(
  geometries: BoneGeometries,
  placements: readonly BonePlacement[],
  material: THREE.Material,
  groundAt: (x: number, z: number) => number,
): BoneMeshes {
  const meshes: THREE.InstancedMesh[] = [];
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  for (const kind of BONE_KINDS) {
    const ofKind = placements.filter((placement) => placement.kind === kind);
    if (ofKind.length === 0) continue;
    const geometry = geometries[kind];
    geometry.computeBoundingBox();
    const height = (geometry.boundingBox as THREE.Box3).max.y;
    const mesh = new THREE.InstancedMesh(geometry, material, ofKind.length);
    mesh.name = `bones-${kind}`;
    ofKind.forEach((placement, index) => {
      position.set(placement.x, groundAt(placement.x, placement.z) - placement.sink * height * placement.scale, placement.z);
      turn.setFromAxisAngle(UP, placement.yaw);
      lean.setFromAxisAngle(AXIS_X, placement.tilt);
      turn.multiply(lean);
      scale.setScalar(placement.scale);
      matrix.compose(position, turn, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    meshes.push(mesh);
  }
  return {
    meshes,
    dispose() {
      meshes.forEach((mesh) => {
        mesh.removeFromParent();
        mesh.dispose();
      });
    },
  };
}
