import { COLORS } from '../config';
import { srgbToLinear } from '../surface/surfaceGrade';

/**
 * Ground mist: the scene fog made denser near the ground and with distance, so tomb bases, grass and
 * paths sink into a pale mist while the tops stand out. Pure: no React, Three.js, DOM, store or timers.
 * It is not a separate layer: the same formula runs inside the fog of every material (see
 * `groundFogChunks`), so it adds no draw call and no transparent overdraw. `groundMistAt` is the same
 * formula in TypeScript, for the tests.
 */

export interface GroundFogConfig {
  /** World height in metres where the mist is densest. */
  readonly base: number;
  /** Metres of height over which the mist thins by a factor of e. */
  readonly falloff: number;
  /** Distance from the camera where the mist begins, and where it reaches full strength. */
  readonly start: number;
  readonly end: number;
  /** Largest share of the mist colour mixed in, in [0, 1]. */
  readonly strength: number;
  /** How much the mist varies from patch to patch, in [0, 1], and the size of the patches. */
  readonly patchDepth: number;
  readonly patchScaleX: number;
  readonly patchScaleZ: number;
}

export const GROUND_FOG: GroundFogConfig = {
  base: 0,
  falloff: 0.9,
  start: 2,
  end: 22,
  strength: 0.62,
  patchDepth: 0.35,
  patchScaleX: 0.23,
  patchScaleZ: 0.19,
};

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * The share of mist colour at a point: `worldY` its height, `depth` its distance in front of the camera,
 * `x` and `z` its place (for the patches). In [0, strength]. Bad numbers give 0.
 */
export function groundMistAt(worldY: number, depth: number, x: number, z: number, config: GroundFogConfig = GROUND_FOG): number {
  if (![worldY, depth, x, z].every(Number.isFinite)) return 0;
  const rise = Math.max(worldY - config.base, 0);
  const patches = 1 - config.patchDepth + config.patchDepth * (0.5 + 0.5 * Math.sin(x * config.patchScaleX + 1.3) * Math.sin(z * config.patchScaleZ + 0.7));
  return config.strength * Math.exp(-rise / config.falloff) * smoothstep(config.start, config.end, depth) * patches;
}

/** A GLSL float literal: always with a decimal point, 0.0 for a bad number. */
export function glslFloat(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(5);
}

/** The mist colour in linear light, as the shader works in. */
export function groundMistColor(hex: string = COLORS.groundMist): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => srgbToLinear((value >> shift) & 255);
  return [channel(16), channel(8), channel(0)];
}

export interface FogChunks {
  readonly fog_pars_vertex: string;
  readonly fog_vertex: string;
  readonly fog_pars_fragment: string;
  readonly fog_fragment: string;
}

/**
 * The four fog shader chunks of Three.js with the ground mist added. The distance fog is unchanged (both
 * the linear and the exponential kind); the mist is mixed in before it. The world position comes from the
 * view position and the view matrix, so it works for plain, instanced and sprite materials alike.
 */
export function groundFogChunks(config: GroundFogConfig = GROUND_FOG, color: readonly [number, number, number] = groundMistColor()): FogChunks {
  const f = glslFloat;
  return {
    fog_pars_vertex: `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorld;
#endif
`,
    fog_vertex: `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorld = transpose( mat3( viewMatrix ) ) * ( mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif
`,
    fog_pars_fragment: `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorld;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif
`,
    fog_fragment: `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	float groundRise = max( vFogWorld.y - ${f(config.base)}, 0.0 );
	float groundPatches = ${f(1 - config.patchDepth)} + ${f(config.patchDepth)} * ( 0.5 + 0.5 * sin( vFogWorld.x * ${f(config.patchScaleX)} + 1.3 ) * sin( vFogWorld.z * ${f(config.patchScaleZ)} + 0.7 ) );
	float groundMist = ${f(config.strength)} * exp( - groundRise / ${f(config.falloff)} ) * smoothstep( ${f(config.start)}, ${f(config.end)}, vFogDepth ) * groundPatches;
	gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( ${f(color[0])}, ${f(color[1])}, ${f(color[2])} ), groundMist );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`,
  };
}
