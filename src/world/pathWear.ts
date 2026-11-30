import { COLORS } from './config';
import type { PathPoint } from './config';
import { srgbToLinear } from './surface/surfaceGrade';

/**
 * How the paths are worn: a ribbon with ragged edges, and the masks that age its surface. Pure: no React,
 * Three.js, DOM, store or timers. The masks are computed per pixel in the path's shader (`pathWearChunks`);
 * `pathWearAt` is the same formula in TypeScript, for the tests.
 * - Ragged edges: each side of a path wobbles in and out along its length, and its last stones fade into
 *   soil, so the border no longer reads as a line drawn with a ruler.
 * - Grime: broad dark patches. Moss: dull green-teal, mostly in the gaps between stones.
 * - Missing stones: patches where soil shows through.
 * - Puddles: dark wet patches that catch the moonlight (low roughness), never at an edge or in a hole.
 * - Ruts: two worn tracks down the main road only, like old cart wheels.
 */

/** Points sampled along a path for its ribbon: dense, so the ragged edge stays smooth. */
export const RIBBON_SAMPLES = 160;
/** Where the vertices of a row sit across a path, as a share of the half-width of their side. */
export const ACROSS_SHARES: readonly number[] = [-1, -0.82, -0.6, -0.3, 0, 0.3, 0.6, 0.82, 1];
/** Metres the edge of a side moves in (negative) or out (positive) from half the path's width. */
export const EDGE_IN = 0.18;
export const EDGE_OUT = 0.1;
/** Metres over which the stones fade into soil at an edge. */
export const EDGE_FADE = 0.45;
/** Metres the ribbon floats above the terrain, as before. */
export const RIBBON_LIFT = 0.07;
/** Distance of each rut from the centre of the main road, and its half-width, in metres. */
export const RUT_OFFSET = 0.55;
export const RUT_WIDTH = 0.16;

function fract(value: number): number {
  return value - Math.floor(value);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash(x: number, z: number): number {
  return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
}

/** Smooth value noise in [0, 1], the same as `pathNoise` in the shader. */
export function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  return mix(mix(hash(ix, iz), hash(ix + 1, iz), ux), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), ux), uz);
}

/** Three octaves of value noise in [0, 1], the same as `pathFbm` in the shader. */
export function fbm(x: number, z: number): number {
  return 0.5 * valueNoise(x, z) + 0.3 * valueNoise(x * 2.03 + 17.1, z * 2.03 + 17.1) + 0.2 * valueNoise(x * 4.11 + 5.3, z * 4.11 + 5.3);
}

/**
 * How far one side of a path's edge moves at `distance` metres along it, in [-EDGE_IN, EDGE_OUT]. Each
 * path and side has its own wobble.
 */
export function edgeOffset(pathIndex: number, side: -1 | 1, distance: number): number {
  const d = Number.isFinite(distance) ? distance : 0;
  const seed = pathIndex * 2.7 + (side > 0 ? 1.3 : 0);
  const wave = 0.5 * Math.sin(d * 1.31 + seed) + 0.3 * Math.sin(d * 3.07 + seed * 1.9) + 0.2 * Math.sin(d * 7.3 + seed * 3.1);
  return mix(-EDGE_IN, EDGE_OUT, (wave + 1) / 2);
}

export interface WearMasks {
  /** Soil over the stones near an edge, in [0, 1]. */
  readonly dirt: number;
  /** Darkening of the broad grime patches, in [0, 1]. */
  readonly grime: number;
  /** Where moss grows (before the gaps between stones are taken into account), in [0, 1]. */
  readonly moss: number;
  /** A missing stone: soil shows through, in [0, 1]. */
  readonly hole: number;
  /** A puddle, in [0, 1]. */
  readonly puddle: number;
  /** A cart rut, in [0, 1]; 0 off the main road. */
  readonly rut: number;
}

/**
 * The wear at a point of a path: (x, z) its place, `edge` its distance in metres from the nearest edge of
 * the path, `across` its signed distance from the centre line, `main` 1 on the main road and 0 elsewhere.
 * Every mask is in [0, 1].
 */
export function pathWearAt(x: number, z: number, edge: number, across: number, main: number): WearMasks {
  const dirt = 1 - smoothstep(0, EDGE_FADE, edge + (fbm(x * 1.7, z * 1.7) - 0.5) * 0.3);
  const grime = smoothstep(0.35, 0.8, fbm(x * 0.35, z * 0.35));
  const moss = smoothstep(0.5, 0.75, fbm(x * 1.3 + 7, z * 1.3 + 7));
  const hole = smoothstep(0.71, 0.74, fbm(x * 0.9 + 41, z * 0.9 + 41)) * (1 - dirt);
  const puddle = smoothstep(0.69, 0.72, fbm(x * 0.55 + 93, z * 0.55 + 93)) * (1 - dirt) * (1 - hole);
  const rutShape = Math.exp(-(((Math.abs(across) - RUT_OFFSET) / RUT_WIDTH) ** 2));
  const rut = clamp01(main) * rutShape * (0.6 + 0.4 * valueNoise(x * 0.8, z * 0.8));
  return { dirt, grime, moss, hole, puddle, rut };
}

export interface PathRibbon {
  readonly positions: number[];
  /** Distance in metres from the nearest edge of the path, per vertex. */
  readonly edge: number[];
  /** Signed distance from the centre line, per vertex. */
  readonly across: number[];
  /** 1 on the main road, 0 elsewhere, per vertex. */
  readonly main: number[];
  readonly indices: number[];
}

/**
 * The ribbon of one path: rows of `ACROSS_SHARES.length` vertices across, one row per sample, each side
 * ragged by `edgeOffset`, draped `RIBBON_LIFT` over the ground. Appends to `into` when given.
 */
export function buildPathRibbon(
  samples: readonly PathPoint[],
  width: number,
  pathIndex: number,
  isMain: boolean,
  groundAt: (x: number, z: number) => number,
  into: PathRibbon = { positions: [], edge: [], across: [], main: [], indices: [] },
): PathRibbon {
  const start = into.positions.length / 3;
  const columns = ACROSS_SHARES.length;
  let travelled = 0;
  samples.forEach((point, index) => {
    const previous = samples[Math.max(index - 1, 0)] ?? point;
    const next = samples[Math.min(index + 1, samples.length - 1)] ?? point;
    if (index > 0) travelled += Math.hypot(point.x - previous.x, point.z - previous.z);
    const length = Math.hypot(next.x - previous.x, next.z - previous.z) || 1;
    const nx = -(next.z - previous.z) / length;
    const nz = (next.x - previous.x) / length;
    const halves: Record<-1 | 1, number> = {
      [-1]: width / 2 + edgeOffset(pathIndex, -1, travelled),
      [1]: width / 2 + edgeOffset(pathIndex, 1, travelled),
    };
    for (const share of ACROSS_SHARES) {
      const side: -1 | 1 = share < 0 ? -1 : 1;
      const half = halves[side];
      const offset = share * half;
      const x = point.x + nx * offset;
      const z = point.z + nz * offset;
      into.positions.push(x, groundAt(x, z) + RIBBON_LIFT, z);
      into.edge.push(half * (1 - Math.abs(share)));
      into.across.push(offset);
      into.main.push(isMain ? 1 : 0);
    }
    if (index > 0) {
      const row = start + (index - 1) * columns;
      const nextRow = row + columns;
      for (let column = 0; column + 1 < columns; column += 1) {
        into.indices.push(row + column, row + column + 1, nextRow + column, row + column + 1, nextRow + column + 1, nextRow + column);
      }
    }
  });
  return into;
}

function glslFloat(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(5);
}

function linearColor(hex: string, scale = 1): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): string => glslFloat(srgbToLinear((value >> shift) & 255) * scale);
  return `vec3( ${channel(16)}, ${channel(8)}, ${channel(0)} )`;
}

export interface PathWearChunks {
  /** Added after `#include <common>` in the vertex shader. */
  readonly vertexHeader: string;
  /** Added after `#include <begin_vertex>`. */
  readonly vertexBody: string;
  /** Added after `#include <common>` in the fragment shader. */
  readonly fragmentHeader: string;
  /** Added after `#include <map_fragment>`: ages the colour. */
  readonly colourBody: string;
  /** Added after `#include <roughnessmap_fragment>`: makes the puddles shine. */
  readonly roughnessBody: string;
}

/** The path's shader additions, with the same formulas as `pathWearAt`. */
export function pathWearChunks(): PathWearChunks {
  const f = glslFloat;
  // The soil the stones fade into is the ground's colour, as dark as the graded ground photo.
  const soil = linearColor(COLORS.ground, 0.45);
  const moss = linearColor(COLORS.moss);
  return {
    vertexHeader: `
attribute float aPathEdge;
attribute float aPathAcross;
attribute float aPathMain;
varying vec2 vPathXZ;
varying float vPathEdge;
varying float vPathAcross;
varying float vPathMain;
`,
    vertexBody: `
vPathXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;
vPathEdge = aPathEdge;
vPathAcross = aPathAcross;
vPathMain = aPathMain;
`,
    fragmentHeader: `
varying vec2 vPathXZ;
varying float vPathEdge;
varying float vPathAcross;
varying float vPathMain;
float pathHash( vec2 p ) { return fract( sin( p.x * 127.1 + p.y * 311.7 ) * 43758.5453 ); }
float pathNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( pathHash( i ), pathHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( pathHash( i + vec2( 0.0, 1.0 ) ), pathHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float pathFbm( vec2 p ) {
	return 0.5 * pathNoise( p ) + 0.3 * pathNoise( p * 2.03 + 17.1 ) + 0.2 * pathNoise( p * 4.11 + 5.3 );
}
`,
    colourBody: `
vec2 wearXZ = vPathXZ;
float wearDirt = 1.0 - smoothstep( 0.0, ${f(EDGE_FADE)}, vPathEdge + ( pathFbm( wearXZ * 1.7 ) - 0.5 ) * 0.3 );
float wearGrime = smoothstep( 0.35, 0.8, pathFbm( wearXZ * 0.35 ) );
float wearMoss = smoothstep( 0.5, 0.75, pathFbm( wearXZ * 1.3 + 7.0 ) );
float wearHole = smoothstep( 0.71, 0.74, pathFbm( wearXZ * 0.9 + 41.0 ) ) * ( 1.0 - wearDirt );
float wearPuddle = smoothstep( 0.69, 0.72, pathFbm( wearXZ * 0.55 + 93.0 ) ) * ( 1.0 - wearDirt ) * ( 1.0 - wearHole );
float wearRutX = ( abs( vPathAcross ) - ${f(RUT_OFFSET)} ) / ${f(RUT_WIDTH)};
float wearRut = clamp( vPathMain, 0.0, 1.0 ) * exp( - wearRutX * wearRutX ) * ( 0.6 + 0.4 * pathNoise( wearXZ * 0.8 ) );
// The gaps between stones are the dark parts of the photo: moss settles there.
float wearShade = 0.5;
#ifdef USE_MAP
	wearShade = dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
#endif
float wearCrack = 1.0 - smoothstep( 0.1, 0.35, wearShade );
diffuseColor.rgb *= 1.0 - 0.35 * wearGrime;
diffuseColor.rgb = mix( diffuseColor.rgb, ${moss}, wearMoss * wearCrack * 0.65 );
diffuseColor.rgb *= 1.0 - 0.4 * wearRut;
diffuseColor.rgb = mix( diffuseColor.rgb, ${soil}, max( wearDirt, wearHole ) );
diffuseColor.rgb *= 1.0 - 0.45 * wearPuddle;
`,
    roughnessBody: `
roughnessFactor = mix( roughnessFactor, 0.12, wearPuddle );
`,
  };
}
