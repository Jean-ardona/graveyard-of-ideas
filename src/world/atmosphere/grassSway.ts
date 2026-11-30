/**
 * How the dead grass moves in the wind. Pure: no React, Three.js, DOM, store or timers. The tip of a blade
 * moves, its root does not (the displacement grows with the square of the height along the blade). All
 * the grass leans the same way, in a slow wave that travels across the graveyard, with a quicker flutter
 * on top. It runs in the vertex shader (`grassSwayChunk`), so it costs no CPU per frame; `grassSwayAt` is
 * the same formula in TypeScript, for the tests.
 */

export interface GrassSwayConfig {
  /** Metres a blade tip moves at most, along x and z (the wind blows mostly along +x). */
  readonly reachX: number;
  readonly reachZ: number;
  /** Radians per second of the slow wave and of the flutter. */
  readonly waveSpeed: number;
  readonly flutterSpeed: number;
  /** How fast the wave changes across the ground, per metre. */
  readonly waveScale: number;
}

export const GRASS_SWAY: GrassSwayConfig = {
  reachX: 0.12,
  reachZ: 0.05,
  waveSpeed: 0.9,
  flutterSpeed: 2.3,
  waveScale: 0.18,
};

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Wind on a blade in [-1, 1]: the travelling wave plus the flutter, both bounded. */
function wind(time: number, rootX: number, rootZ: number, config: GrassSwayConfig): number {
  const wave = Math.sin(time * config.waveSpeed - rootX * config.waveScale - rootZ * config.waveScale * 0.6);
  const flutter = Math.sin(time * config.flutterSpeed + rootX * 1.7 + rootZ * 1.3);
  return 0.5 + 0.35 * wave + 0.15 * flutter;
}

/**
 * The displacement `[dx, dz]` in metres of a point at `bend` (0 at the root, 1 at the tip) of a blade
 * rooted at (rootX, rootZ), at `time` seconds, with `strength` in [0, 1] (0 in calm mode). Finite for any
 * input; never more than the reach.
 */
export function grassSwayAt(bend: number, time: number, rootX: number, rootZ: number, strength: number, config: GrassSwayConfig = GRASS_SWAY): [number, number] {
  const b = Math.min(1, Math.max(0, finiteOr(bend, 0)));
  const s = Math.min(1, Math.max(0, finiteOr(strength, 0)));
  const t = Math.max(-1e6, Math.min(1e6, finiteOr(time, 0)));
  const amount = b * b * s * wind(t, finiteOr(rootX, 0), finiteOr(rootZ, 0), config);
  return [amount * config.reachX, amount * config.reachZ];
}

function glslFloat(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(5);
}

/** Declarations added to the vertex shader: the bend attribute and the two uniforms. */
export const GRASS_SWAY_HEADER = `
attribute float aBend;
uniform float uGrassTime;
uniform float uGrassSway;
`;

/**
 * Three.js's `project_vertex` chunk with the sway added after the instance transform, so every tuft leans
 * the same way in world space whatever its own turn.
 */
export function grassSwayChunk(config: GrassSwayConfig = GRASS_SWAY): string {
  const f = glslFloat;
  return `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
	vec2 grassRoot = instanceMatrix[ 3 ].xz;
#else
	vec2 grassRoot = vec2( 0.0 );
#endif
float grassWave = sin( uGrassTime * ${f(config.waveSpeed)} - grassRoot.x * ${f(config.waveScale)} - grassRoot.y * ${f(config.waveScale * 0.6)} );
float grassFlutter = sin( uGrassTime * ${f(config.flutterSpeed)} + grassRoot.x * 1.70000 + grassRoot.y * 1.30000 );
float grassAmount = aBend * aBend * uGrassSway * ( 0.50000 + 0.35000 * grassWave + 0.15000 * grassFlutter );
mvPosition.x += grassAmount * ${f(config.reachX)};
mvPosition.z += grassAmount * ${f(config.reachZ)};
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;
}
