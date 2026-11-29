import * as THREE from 'three';
import { groundFogChunks } from './atmosphere/groundFog';

/**
 * Puts the ground mist into the fog of every material (adapter: Three.js). Must run once before the first
 * material is compiled, so `main.tsx` calls it before the app renders. Safe to call twice.
 */
export function installGroundFog(): void {
  const chunks = groundFogChunks();
  const target = THREE.ShaderChunk as unknown as Record<string, string>;
  target.fog_pars_vertex = chunks.fog_pars_vertex;
  target.fog_vertex = chunks.fog_vertex;
  target.fog_pars_fragment = chunks.fog_pars_fragment;
  target.fog_fragment = chunks.fog_fragment;
}
