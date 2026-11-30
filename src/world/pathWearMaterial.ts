import * as THREE from 'three';
import { PATHS } from './config';
import { samplePath } from './layout';
import { RIBBON_SAMPLES, buildPathRibbon, pathWearChunks } from './pathWear';

/**
 * The worn paths on the GPU (adapter: Three.js, no React): the ragged ribbon of every path in one geometry,
 * with the attributes the wear needs, and the shader additions on the path material.
 */

/** The first path is the main road, from the gate to the hut: it is the only one with cart ruts. */
export const MAIN_ROAD_INDEX = 0;

/** One geometry for every path: positions, the wear attributes and normals. */
export function createWornPathsGeometry(groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const ribbon = { positions: [] as number[], edge: [] as number[], across: [] as number[], main: [] as number[], indices: [] as number[] };
  PATHS.forEach((path, index) => {
    buildPathRibbon(samplePath(path, RIBBON_SAMPLES), path.width, index, index === MAIN_ROAD_INDEX, groundAt, ribbon);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(ribbon.positions, 3));
  geometry.setAttribute('aPathEdge', new THREE.Float32BufferAttribute(ribbon.edge, 1));
  geometry.setAttribute('aPathAcross', new THREE.Float32BufferAttribute(ribbon.across, 1));
  geometry.setAttribute('aPathMain', new THREE.Float32BufferAttribute(ribbon.main, 1));
  geometry.setIndex(ribbon.indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Adds the wear to a path material when it compiles, with a program of its own. Safe to call twice. */
export function applyPathWear(material: THREE.MeshStandardMaterial): void {
  const chunks = pathWearChunks();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${chunks.vertexHeader}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${chunks.vertexBody}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${chunks.fragmentHeader}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${chunks.colourBody}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${chunks.roughnessBody}`);
  };
  material.customProgramCacheKey = () => 'worn-path';
  material.needsUpdate = true;
}
