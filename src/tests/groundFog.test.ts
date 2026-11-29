/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import { GROUND_FOG, glslFloat, groundFogChunks, groundMistAt, groundMistColor } from '../world/atmosphere/groundFog';
import { COLORS } from '../world/config';
import { installGroundFog } from '../world/installGroundFog';
import { isAmberHue } from '../ui/theme/colorMath';

const MAIN = import.meta.glob<string>(['../main.tsx'], { query: '?raw', import: 'default', eager: true });

const anyNumber = fc.oneof(fc.double({ min: -100, max: 100, noNaN: true }), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, 0));

describe('ground mist formula', () => {
  it('Feature: world-mist, Property 1: the mist is a share in [0, strength] for any point', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, anyNumber, anyNumber, (y, depth, x, z) => {
        const mist = groundMistAt(y, depth, x, z);
        expect(Number.isFinite(mist)).toBe(true);
        expect(mist).toBeGreaterThanOrEqual(0);
        expect(mist).toBeLessThanOrEqual(GROUND_FOG.strength);
      }),
      { numRuns: 300 },
    );
  });

  it('Feature: world-mist, Property 2: the mist thins with height and thickens with distance', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 6, noNaN: true }),
        fc.double({ min: 0, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 40, noNaN: true }),
        fc.double({ min: 0, max: 20, noNaN: true }),
        fc.double({ min: -30, max: 30, noNaN: true }),
        fc.double({ min: -30, max: 30, noNaN: true }),
        (y, up, depth, farther, x, z) => {
          expect(groundMistAt(y + up, depth, x, z)).toBeLessThanOrEqual(groundMistAt(y, depth, x, z) + 1e-12);
          expect(groundMistAt(y, depth + farther, x, z)).toBeGreaterThanOrEqual(groundMistAt(y, depth, x, z) - 1e-12);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('leaves what is near the player clear, and sinks the distant ground into the mist', () => {
    for (const [x, z] of [[0, 0], [5, -3], [-12, 9]] as const) {
      expect(groundMistAt(0, GROUND_FOG.start, x, z)).toBe(0);
      expect(groundMistAt(0, 1, x, z)).toBe(0);
      expect(groundMistAt(0, GROUND_FOG.end, x, z)).toBeGreaterThan(0.35);
      // A tomb top 1.5 m up is much clearer than its foot.
      expect(groundMistAt(1.5, GROUND_FOG.end, x, z)).toBeLessThan(groundMistAt(0, GROUND_FOG.end, x, z) / 3);
    }
  });

  it('varies from patch to patch, but never disappears entirely at ground level', () => {
    const values: number[] = [];
    for (let x = -20; x <= 20; x += 1) values.push(groundMistAt(0, GROUND_FOG.end, x, x * 0.7));
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.08);
    expect(Math.min(...values)).toBeGreaterThan(GROUND_FOG.strength * (1 - GROUND_FOG.patchDepth) - 1e-9);
  });

  it('uses a pale teal mist colour from the palette, in linear light, and never amber', () => {
    expect(isAmberHue(COLORS.groundMist)).toBe(false);
    const [r, g, b] = groundMistColor();
    expect(r).toBeLessThan(g);
    expect(r).toBeLessThan(b);
    for (const channel of [r, g, b]) {
      expect(channel).toBeGreaterThan(0);
      expect(channel).toBeLessThan(0.5);
    }
    expect(groundMistColor('#ffffff')).toEqual([1, 1, 1]);
    expect(groundMistColor('#000000')).toEqual([0, 0, 0]);
  });
});

describe('ground mist shader chunks', () => {
  const chunks = groundFogChunks();

  it('writes every number as a GLSL float', () => {
    expect(glslFloat(1)).toBe('1.00000');
    expect(glslFloat(0.9)).toBe('0.90000');
    expect(glslFloat(Number.NaN)).toBe('0.00000');
    // No bare integer in an expression: every literal has a decimal point.
    const fragment = chunks.fog_fragment;
    expect(fragment).not.toMatch(/[^\w.][0-9]+(?![\w.])/);
  });

  it('keeps the distance fog of Three.js, both kinds, and adds the mist before it', () => {
    const fragment = chunks.fog_fragment;
    expect(fragment).toContain('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );');
    expect(fragment).toContain('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );');
    expect(fragment.indexOf('groundMist )')).toBeLessThan(fragment.indexOf('mix( gl_FragColor.rgb, fogColor, fogFactor )'));
    expect(fragment.trim().startsWith('#ifdef USE_FOG')).toBe(true);
    expect(fragment.trim().endsWith('#endif')).toBe(true);
  });

  it('passes the world position from the vertex shader to the fragment shader', () => {
    expect(chunks.fog_pars_vertex).toContain('varying vec3 vFogWorld;');
    expect(chunks.fog_pars_fragment).toContain('varying vec3 vFogWorld;');
    expect(chunks.fog_vertex).toContain('vFogDepth = - mvPosition.z;');
    expect(chunks.fog_vertex).toContain('vFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );');
  });

  it('turns a view position back into the world position, as the vertex chunk does', () => {
    fc.assert(
      fc.property(
        fc.tuple(fc.double({ min: -30, max: 30, noNaN: true }), fc.double({ min: 0, max: 5, noNaN: true }), fc.double({ min: -30, max: 30, noNaN: true })),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: -1.2, max: 1.2, noNaN: true }),
        fc.tuple(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: 0, max: 4, noNaN: true }), fc.double({ min: -20, max: 20, noNaN: true })),
        ([cx, cy, cz], yaw, pitch, [px, py, pz]) => {
          const camera = new THREE.PerspectiveCamera();
          camera.rotation.order = 'YXZ';
          camera.position.set(cx, cy, cz);
          camera.rotation.set(pitch, yaw, 0);
          camera.updateMatrixWorld(true);
          const view = camera.matrixWorldInverse;
          const point = new THREE.Vector3(px, py, pz);
          const viewPoint = point.clone().applyMatrix4(view);
          const rotation = new THREE.Matrix3().setFromMatrix4(view).transpose();
          const translation = new THREE.Vector3().setFromMatrixColumn(view, 3);
          const world = viewPoint.clone().sub(translation).applyMatrix3(rotation);
          expect(world.x).toBeCloseTo(px, 6);
          expect(world.y).toBeCloseTo(py, 6);
          expect(world.z).toBeCloseTo(pz, 6);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('installs the four chunks into Three.js, and installing twice changes nothing', () => {
    installGroundFog();
    const shaderChunk = THREE.ShaderChunk as unknown as Record<string, string>;
    const first = { ...shaderChunk };
    installGroundFog();
    for (const name of ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment'] as const) {
      expect(shaderChunk[name]).toBe(chunks[name]);
      expect(shaderChunk[name]).toBe(first[name]);
    }
  });

  it('is installed by the app before it renders', () => {
    const main = Object.values(MAIN)[0] ?? '';
    expect(main.indexOf('installGroundFog();')).toBeGreaterThan(-1);
    expect(main.indexOf('installGroundFog();')).toBeLessThan(main.indexOf('createRoot('));
  });
});
