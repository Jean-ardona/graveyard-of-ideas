import type { SurfaceGrade } from './surfaceGrade';
import type { SurfaceKind } from './surfacePixels';

/**
 * The photo textures that replace the generated ones, as data. Pure: no React, Three.js, DOM, store or
 * timers. All come from ambientCG (CC0) and are logged in `docs/ASSETS.md`. A surface with no entry, or
 * whose file cannot be loaded, keeps its generated texture.
 */

export interface SurfaceFile {
  /** The ambientCG asset id, for the assets log. */
  readonly asset: string;
  /** URL of the colour map under `/textures/`. */
  readonly color: string;
  /** URL of the normal map, used at Medium and High only. */
  readonly normal?: string;
  /** `dx` when the normal map is the DirectX kind (green channel flipped): it is turned back to OpenGL when used. */
  readonly normalConvention?: 'gl' | 'dx';
  /** How strongly the normal map bends the light. */
  readonly normalScale: number;
  /** Metres covered by one repeat of the photo. */
  readonly tile: number;
  readonly grade: SurfaceGrade;
}

function files(folder: string, asset: string, convention: 'gl' | 'dx' = 'gl'): { color: string; normal: string; normalConvention: 'gl' | 'dx' } {
  const base = `/textures/${folder}/${asset}_1K-JPG`;
  return { color: `${base}_Color.jpg`, normal: `${base}_Normal${convention === 'dx' ? 'DX' : 'GL'}.jpg`, normalConvention: convention };
}

export const SURFACE_FILES: Readonly<Partial<Record<SurfaceKind, SurfaceFile>>> = {
  // The grass loses all its green and goes dark: the ground reads as near-black earth with blades in it.
  soil: { asset: 'Grass001', ...files('ground', 'Grass001'), normalScale: 0.6, tile: 2.5, grade: { saturation: 0, target: 0.4, contrast: 1.2 } },
  // Only the DirectX normal map of this one is in the repository; the loader flips its green channel.
  path: { asset: 'PavingStones050', ...files('path', 'PavingStones050', 'dx'), normalScale: 1, tile: 2, grade: { saturation: 0.25, target: 0.85, contrast: 1.05 } },
  planks: { asset: 'Planks014', ...files('planks', 'Planks014'), normalScale: 0.8, tile: 2.4, grade: { saturation: 0.3, target: 0.85, contrast: 1 } },
  stone: { asset: 'Asphalt031', ...files('stone', 'Asphalt031'), normalScale: 0.7, tile: 1.6, grade: { saturation: 0.15, target: 0.85, contrast: 1.1 } },
};

/** Width and height in pixels the photos are scaled to when they load: light on a weak GPU. */
export const SURFACE_FILE_SIZE = 512;
