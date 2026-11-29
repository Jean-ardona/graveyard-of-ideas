import * as THREE from 'three';
import { SURFACE_SIZE, surfacePixels } from './surfacePixels';
import type { SurfaceKind } from './surfacePixels';
import { projectUvs } from './worldUv';
import type { UvMode } from './worldUv';

/**
 * The surface textures as GPU textures, and the texture coordinates they need (adapter: Three.js, no
 * React). The pixels of each kind are generated once and shared by every texture of that kind; each owner
 * disposes its own texture. Textures repeat, have mipmaps (no shimmer at a distance) and are read as
 * linear shades, so they only darken the colour of the material a little.
 */

/** Metres covered by one repeat of each texture. */
export const SURFACE_TILE: Readonly<Record<SurfaceKind, number>> = {
  stone: 1.6,
  soil: 5,
  path: 3,
  planks: 2.4,
  shingles: 2.4,
};

const pixelCache = new Map<SurfaceKind, Uint8Array>();

/** The shared pixels of a kind, generated on first use. */
export function sharedPixels(kind: SurfaceKind): Uint8Array {
  let pixels = pixelCache.get(kind);
  if (pixels === undefined) {
    pixels = surfacePixels(kind, SURFACE_SIZE);
    pixelCache.set(kind, pixels);
  }
  return pixels;
}

/** A repeating texture of a kind. The caller owns it and disposes it. */
export function createSurfaceTexture(kind: SurfaceKind): THREE.DataTexture {
  const texture = new THREE.DataTexture(sharedPixels(kind), SURFACE_SIZE, SURFACE_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Gives a geometry texture coordinates from its positions, one repeat every `tile` metres. An indexed
 * geometry is replaced by its non-indexed copy (each triangle needs its own coordinates) and the original
 * is disposed. Returns the geometry to use.
 */
export function withWorldUvs(geometry: THREE.BufferGeometry, tile: number, mode: UvMode = 'box'): THREE.BufferGeometry {
  const flat = geometry.index === null ? geometry : geometry.toNonIndexed();
  if (flat !== geometry) geometry.dispose();
  const position = flat.getAttribute('position');
  flat.setAttribute('uv', new THREE.BufferAttribute(projectUvs(position.array, tile, mode), 2));
  return flat;
}
