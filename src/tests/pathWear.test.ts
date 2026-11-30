/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import { PATH_CLEARANCE } from '../world/boneLayout';
import { PATHS } from '../world/config';
import { samplePath } from '../world/layout';
import {
  ACROSS_SHARES,
  EDGE_FADE,
  EDGE_IN,
  EDGE_OUT,
  RIBBON_LIFT,
  RIBBON_SAMPLES,
  RUT_OFFSET,
  buildPathRibbon,
  edgeOffset,
  fbm,
  pathWearAt,
  pathWearChunks,
  valueNoise,
} from '../world/pathWear';
import { MAIN_ROAD_INDEX, applyPathWear, createWornPathsGeometry } from '../world/pathWearMaterial';
import { VINE_PATH_CLEARANCE } from '../world/vines';

const PATHS_SOURCE = import.meta.glob<string>(['../world/Paths.tsx'], { query: '?raw', import: 'default', eager: true });

const anyNumber = fc.oneof(fc.double({ min: -60, max: 60, noNaN: true }), fc.constantFrom(0, -0, 1e-9));
const ground = (x: number, z: number): number => 0.35 * Math.sin(x * 0.17 + 1) * Math.cos(z * 0.13);

describe('path wear masks', () => {
  it('Feature: world-paths, Property 1: noise and every mask stay in [0, 1]', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, fc.double({ min: 0, max: 2, noNaN: true }), fc.double({ min: -1.4, max: 1.4, noNaN: true }), fc.constantFrom(0, 1), (x, z, edge, across, main) => {
        expect(valueNoise(x, z)).toBeGreaterThanOrEqual(0);
        expect(valueNoise(x, z)).toBeLessThanOrEqual(1);
        expect(fbm(x, z)).toBeGreaterThanOrEqual(0);
        expect(fbm(x, z)).toBeLessThanOrEqual(1);
        for (const [name, value] of Object.entries(pathWearAt(x, z, edge, across, main))) {
          expect(Number.isFinite(value), name).toBe(true);
          expect(value, name).toBeGreaterThanOrEqual(0);
          expect(value, name).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: 400 },
    );
  });

  it('Feature: world-paths, Property 2: the stones fade into soil at the edge and are clean of it inside', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, fc.double({ min: -1.2, max: 1.2, noNaN: true }), (x, z, across) => {
        expect(pathWearAt(x, z, 0, across, 1).dirt).toBeGreaterThan(0.85);
        expect(pathWearAt(x, z, EDGE_FADE + 0.16, across, 1).dirt).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: world-paths, Property 3: puddles and holes never sit at an edge, and never on each other', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, fc.double({ min: 0, max: 1.3, noNaN: true }), (x, z, edge) => {
        const wear = pathWearAt(x, z, edge, 0, 1);
        if (wear.dirt > 0.99) {
          expect(wear.hole).toBeLessThan(0.01);
          expect(wear.puddle).toBeLessThan(0.01);
        }
        if (wear.hole > 0.99) expect(wear.puddle).toBeLessThan(0.01);
      }),
      { numRuns: 300 },
    );
  });

  it('cuts ruts only down the main road, deepest a little either side of its centre', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, fc.double({ min: -1.3, max: 1.3, noNaN: true }), (x, z, across) => {
        expect(pathWearAt(x, z, 0.8, across, 0).rut).toBe(0);
      }),
      { numRuns: 100 },
    );
    for (const [x, z] of [[0.3, 5], [-0.2, 12], [0.1, -4]] as const) {
      const inRut = pathWearAt(x, z, 0.6, RUT_OFFSET, 1).rut;
      expect(inRut).toBeGreaterThan(0.55);
      expect(pathWearAt(x, z, 0.6, -RUT_OFFSET, 1).rut).toBeGreaterThan(0.55);
      expect(pathWearAt(x, z, 1.2, 0, 1).rut).toBeLessThan(inRut / 3);
    }
  });

  it('covers the paths sparingly: a few missing stones, a few puddles, some grime and moss', () => {
    let samples = 0;
    let holes = 0;
    let puddles = 0;
    let grime = 0;
    let moss = 0;
    for (let x = -14; x <= 14; x += 0.1) {
      for (let z = -15; z <= 22; z += 0.1) {
        const wear = pathWearAt(x, z, 1, 0, 1);
        samples += 1;
        if (wear.hole > 0.5) holes += 1;
        if (wear.puddle > 0.5) puddles += 1;
        if (wear.grime > 0.5) grime += 1;
        if (wear.moss > 0.5) moss += 1;
      }
    }
    expect(holes / samples).toBeGreaterThan(0.01);
    expect(holes / samples).toBeLessThan(0.08);
    expect(puddles / samples).toBeGreaterThan(0.02);
    expect(puddles / samples).toBeLessThan(0.1);
    expect(grime / samples).toBeGreaterThan(0.1);
    expect(grime / samples).toBeLessThan(0.6);
    expect(moss / samples).toBeGreaterThan(0.05);
    expect(moss / samples).toBeLessThan(0.5);
  });
});

describe('ragged path edges', () => {
  it('Feature: world-paths, Property 4: each edge wobbles within its limits and moves smoothly', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), fc.constantFrom(-1 as const, 1 as const), fc.double({ min: 0, max: 200, noNaN: true }), (path, side, distance) => {
        const offset = edgeOffset(path, side, distance);
        expect(offset).toBeGreaterThanOrEqual(-EDGE_IN - 1e-12);
        expect(offset).toBeLessThanOrEqual(EDGE_OUT + 1e-12);
        expect(Math.abs(edgeOffset(path, side, distance + 0.05) - offset)).toBeLessThan(0.04);
      }),
      { numRuns: 300 },
    );
    expect(edgeOffset(0, -1, 3)).not.toBe(edgeOffset(0, 1, 3));
    expect(edgeOffset(0, 1, 3)).not.toBe(edgeOffset(1, 1, 3));
  });

  it('builds rows of vertices across each path, the outermost on the ragged edge, draped over the ground', () => {
    const path = PATHS[MAIN_ROAD_INDEX];
    if (!path) throw new Error('no main road');
    const samples = samplePath(path, RIBBON_SAMPLES);
    const ribbon = buildPathRibbon(samples, path.width, MAIN_ROAD_INDEX, true, ground);
    const columns = ACROSS_SHARES.length;
    expect(ribbon.positions.length / 3).toBe(samples.length * columns);
    expect(ribbon.edge).toHaveLength(samples.length * columns);
    expect(ribbon.indices).toHaveLength((samples.length - 1) * (columns - 1) * 6);
    for (let row = 0; row < samples.length; row += 1) {
      const first = row * columns;
      const last = first + columns - 1;
      expect(ribbon.edge[first]).toBeCloseTo(0, 9);
      expect(ribbon.edge[last]).toBeCloseTo(0, 9);
      expect(ribbon.across[first]).toBeLessThan(0);
      expect(ribbon.across[last]).toBeGreaterThan(0);
      expect(ribbon.across[first + (columns - 1) / 2]).toBeCloseTo(0, 9);
      for (const side of [first, last]) {
        const half = Math.abs(ribbon.across[side] as number);
        expect(half).toBeGreaterThanOrEqual(path.width / 2 - EDGE_IN - 1e-9);
        expect(half).toBeLessThanOrEqual(path.width / 2 + EDGE_OUT + 1e-9);
      }
    }
    for (let vertex = 0; vertex < ribbon.positions.length / 3; vertex += 1) {
      const x = ribbon.positions[vertex * 3] as number;
      const z = ribbon.positions[vertex * 3 + 2] as number;
      expect(ribbon.positions[vertex * 3 + 1]).toBeCloseTo(ground(x, z) + RIBBON_LIFT, 9);
      expect(ribbon.main[vertex]).toBe(1);
    }
    // The two edges of a row differ: the path is not symmetric.
    const asymmetric = samples.some((_, row) => Math.abs((ribbon.across[row * columns] as number) + (ribbon.across[row * columns + columns - 1] as number)) > 0.05);
    expect(asymmetric).toBe(true);
  });

  it('never grows wide enough to reach the bones or the vines', () => {
    for (const path of PATHS) {
      expect(path.width / 2 + EDGE_OUT).toBeLessThanOrEqual(VINE_PATH_CLEARANCE - 0.05 + 1e-9);
      expect(path.width / 2 + EDGE_OUT).toBeLessThan(PATH_CLEARANCE);
    }
  });

  it('puts every path in one geometry with the wear attributes, ruts on the main road only', () => {
    const geometry = createWornPathsGeometry(ground);
    const count = geometry.getAttribute('position').count;
    expect(count).toBe(PATHS.length * (RIBBON_SAMPLES + 1) * ACROSS_SHARES.length);
    for (const name of ['aPathEdge', 'aPathAcross', 'aPathMain', 'normal']) expect(geometry.getAttribute(name).count, name).toBe(count);
    const main = geometry.getAttribute('aPathMain');
    let onMain = 0;
    for (let index = 0; index < count; index += 1) onMain += main.getX(index);
    expect(onMain).toBe((RIBBON_SAMPLES + 1) * ACROSS_SHARES.length);
    geometry.dispose();
  });
});

describe('path wear shader', () => {
  const chunks = pathWearChunks();

  it('runs the same formulas as the masks', () => {
    for (const needle of [
      'smoothstep( 0.71, 0.74, pathFbm( wearXZ * 0.9 + 41.0 ) )',
      'smoothstep( 0.69, 0.72, pathFbm( wearXZ * 0.55 + 93.0 ) )',
      'smoothstep( 0.35, 0.8, pathFbm( wearXZ * 0.35 ) )',
      'smoothstep( 0.5, 0.75, pathFbm( wearXZ * 1.3 + 7.0 ) )',
      `smoothstep( 0.0, ${EDGE_FADE.toFixed(5)}, vPathEdge`,
      `abs( vPathAcross ) - ${RUT_OFFSET.toFixed(5)}`,
      'fract( sin( p.x * 127.1 + p.y * 311.7 ) * 43758.5453 )',
      '0.5 * pathNoise( p ) + 0.3 * pathNoise( p * 2.03 + 17.1 ) + 0.2 * pathNoise( p * 4.11 + 5.3 )',
    ]) {
      expect(chunks.fragmentHeader + chunks.colourBody, needle).toContain(needle);
    }
  });

  it('reads the photo only where it exists, and makes the puddles smooth', () => {
    expect(chunks.colourBody).toMatch(/#ifdef USE_MAP\s+wearShade = dot\( sampledDiffuseColor\.rgb/);
    expect(chunks.roughnessBody).toContain('roughnessFactor = mix( roughnessFactor, 0.12, wearPuddle );');
    for (const name of ['vPathXZ', 'vPathEdge', 'vPathAcross', 'vPathMain']) {
      expect(chunks.vertexHeader).toContain(`varying`);
      expect(chunks.vertexHeader).toContain(name);
      expect(chunks.fragmentHeader).toContain(name);
      expect(chunks.vertexBody).toContain(`${name} =`);
    }
  });

  it('adds the wear to the path material when it compiles, in the right places, with its own program', () => {
    const material = new THREE.MeshStandardMaterial();
    applyPathWear(material);
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
      fragmentShader: '#include <common>\nvoid main() {\n#include <map_fragment>\n#include <roughnessmap_fragment>\n}',
    };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
    expect(shader.vertexShader.indexOf('attribute float aPathEdge;')).toBeGreaterThan(shader.vertexShader.indexOf('#include <common>'));
    expect(shader.vertexShader.indexOf('vPathXZ = ')).toBeGreaterThan(shader.vertexShader.indexOf('#include <begin_vertex>'));
    expect(shader.fragmentShader.indexOf('wearDirt')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <map_fragment>'));
    expect(shader.fragmentShader.indexOf('wearDirt')).toBeLessThan(shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
    expect(shader.fragmentShader.indexOf('roughnessFactor = mix')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
    expect(material.customProgramCacheKey()).toBe('worn-path');
    material.dispose();
  });

  it('is what the paths use', () => {
    const source = Object.values(PATHS_SOURCE)[0] ?? '';
    expect(source).toContain('createWornPathsGeometry(terrainHeight)');
    expect(source).toContain('applyPathWear(material)');
  });
});
