import * as THREE from 'three';
import { GRASS_SWAY_HEADER, grassSwayChunk } from './atmosphere/grassSway';
import { COLORS } from './config';
import { createRandom } from './layout';
import type { CoverPlacement } from './groundCover';

/**
 * The shape and material of the dead grass (adapter: Three.js, no React). A grass tuft is a handful
 * of thin bent blades as real triangles (no transparent texture, so no overdraw), darker at the root and
 * paler at the tip. Generated from a fixed seed. One instanced mesh for every tuft, so the grass is one draw\n * call. The thorny vines are in ineAssets.ts.
 */

/** Blades per tuft, and segments per blade. */
export const TUFT_BLADES = 9;
export const BLADE_SEGMENTS = 3;

/** One tuft: `TUFT_BLADES` blades, each `BLADE_SEGMENTS` quads, with `aBend` from 0 at the root to 1 at the tip. */
export function createTuftGeometry(seed = 7): THREE.BufferGeometry {
  const random = createRandom(seed);
  const positions: number[] = [];
  const bends: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let blade = 0; blade < TUFT_BLADES; blade += 1) {
    const angle = (blade / TUFT_BLADES) * Math.PI * 2 + (random() - 0.5) * 0.6;
    const outX = Math.cos(angle);
    const outZ = Math.sin(angle);
    const sideX = -outZ;
    const sideZ = outX;
    const lean = 0.2 + random() * 0.5;
    const height = 0.3 + random() * 0.3;
    const width = 0.025 + random() * 0.015;
    const rootOffset = 0.02 + random() * 0.06;
    const start = positions.length / 3;
    for (let level = 0; level <= BLADE_SEGMENTS; level += 1) {
      const t = level / BLADE_SEGMENTS;
      // The blade curves outward more and more towards its tip.
      const out = rootOffset + Math.sin(lean) * height * t ** 1.6;
      const y = height * t * Math.cos(lean * t);
      const half = (width / 2) * (1 - t * 0.92);
      for (const side of [-1, 1]) {
        positions.push(outX * out + sideX * half * side, y, outZ * out + sideZ * half * side);
        bends.push(t);
        const shade = 0.45 + 0.55 * t;
        colors.push(shade, shade, shade);
      }
      if (level > 0) {
        const a = start + (level - 1) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aBend', new THREE.Float32BufferAttribute(bends, 1));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** The uniforms the grass shader reads; the caller sets the time every frame and the sway on comfort changes. */
export interface GrassUniforms {
  uGrassTime: { value: number };
  uGrassSway: { value: number };
}

/** The dead-grass material: vertex-shaded, both sides lit, with the wind sway in its vertex shader. */
export function createGrassMaterial(uniforms: GrassUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: COLORS.deadGrass, vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = uniforms.uGrassTime;
    shader.uniforms.uGrassSway = uniforms.uGrassSway;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${GRASS_SWAY_HEADER}`)
      .replace('#include <project_vertex>', grassSwayChunk());
  };
  material.customProgramCacheKey = () => 'dead-grass-sway';
  return material;
}

/** An instanced mesh with one copy of `geometry` per placement, standing on the ground given by `groundAt`. */
export function createCoverMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  placements: readonly CoverPlacement[],
  groundAt: (x: number, z: number) => number,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  placements.forEach((placement, index) => {
    position.set(placement.x, groundAt(placement.x, placement.z), placement.z);
    turn.setFromAxisAngle(up, placement.yaw);
    scale.setScalar(placement.scale);
    matrix.compose(position, turn, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
