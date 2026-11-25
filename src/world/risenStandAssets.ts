import * as THREE from 'three';
import { BOOK_SIZE } from '../book/bookAssets';
import type { BookAssets } from '../book/bookAssets';
import type { BookModel } from '../book/bookModel';
import { TOKENS } from '../ui/theme/tokens';
import { COLORS } from './config';
import { mergeParts, placed } from './geometryUtils';

/**
 * What the stand of the book of the risen adds to the world: one merged geometry and one material for
 * the stand, and two tinted copies of the shared book materials so the closed book carries a faint cool
 * glow. The glow is emissive only: no light, no amber. The textures stay with the shared book assets.
 */

/** Height of the top's center above the ground; the prompt aims here. */
export const RISEN_STAND_TOP_HEIGHT = 0.95;
/** Forward tilt of the top, in radians. */
export const RISEN_STAND_TOP_TILT = 0.3;
const TOP_THICKNESS = 0.05;
const TOP_WIDTH = 0.5;
const TOP_DEPTH = 0.42;

/** Size of the small book relative to the model. */
export const RISEN_BOOK_SCALE = 0.85;

/** Fixed emissive strength of the glow of the closed book, in the `revealGlow` color. */
export const RISEN_GLOW_INTENSITY = 0.22;
export const RISEN_GLOW_COLOR = TOKENS.color.revealGlow;

function box(w: number, h: number, d: number, x: number, y: number, z = 0, tilt = 0): THREE.BufferGeometry {
  return placed(new THREE.BoxGeometry(w, h, d), [x, y, z], [tilt, 0, 0]);
}

export interface RisenStandAssets {
  /** The base and the post, in the frame of the stand. */
  geometry: THREE.BufferGeometry;
  /** The tilted top, in the frame of the top group (origin at its center). */
  topGeometry: THREE.BufferGeometry;
  material: THREE.Material;
  dispose(): void;
}

export function createRisenStandAssets(): RisenStandAssets {
  const geometry = mergeParts([box(0.5, 0.1, 0.4, 0, 0.05), box(0.14, 0.78, 0.14, 0, 0.47)]);
  const topGeometry = box(TOP_WIDTH, TOP_THICKNESS, TOP_DEPTH, 0, 0);
  const material = new THREE.MeshStandardMaterial({ color: COLORS.wood, flatShading: true, roughness: 1 });
  return {
    geometry,
    topGeometry,
    material,
    dispose() {
      geometry.dispose();
      topGeometry.dispose();
      material.dispose();
    },
  };
}

/** Local transform of the book on the top: laid flat, cover up, head of the book toward -z, centered. */
export function placeRisenBook(root: THREE.Object3D): void {
  root.rotation.set(-Math.PI / 2, 0, 0);
  root.scale.setScalar(RISEN_BOOK_SCALE);
  root.position.set(
    0,
    TOP_THICKNESS / 2 + (BOOK_SIZE.depth * RISEN_BOOK_SCALE) / 2,
    (BOOK_SIZE.height * RISEN_BOOK_SCALE) / 2,
  );
}

export interface RisenBookLook {
  /** The cover (and the cover face of the page block) with the cool glow. */
  coverMaterial: THREE.MeshStandardMaterial;
  /** The page edge with the cool glow. */
  pageMaterial: THREE.MeshStandardMaterial;
  dispose(): void;
}

function glowing(source: THREE.Material): THREE.MeshStandardMaterial {
  if (!(source instanceof THREE.MeshStandardMaterial)) throw new Error('The book materials are standard materials');
  const copy = source.clone();
  copy.emissive.set(RISEN_GLOW_COLOR);
  copy.emissiveIntensity = RISEN_GLOW_INTENSITY;
  return copy;
}

/**
 * Swaps the cover and page block materials of a built book for glowing copies of the shared ones.
 * The copies share the shared textures, so disposing them frees only the two materials.
 */
export function tintRisenBook(model: BookModel, assets: BookAssets): RisenBookLook {
  const coverMaterial = glowing(assets.coverMaterial);
  const pageMaterial = glowing(assets.pageBlockMaterial);
  const swap = (material: THREE.Material): THREE.Material => {
    if (material === assets.coverMaterial) return coverMaterial;
    if (material === assets.pageBlockMaterial) return pageMaterial;
    return material;
  };
  model.root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.material = Array.isArray(object.material)
      ? (object.material as THREE.Material[]).map(swap)
      : swap(object.material as THREE.Material);
  });
  return {
    coverMaterial,
    pageMaterial,
    dispose() {
      coverMaterial.dispose();
      pageMaterial.dispose();
    },
  };
}
