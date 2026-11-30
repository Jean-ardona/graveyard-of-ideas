import * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { appStore } from '../../store/appStore';
import { SURFACE_FILES, SURFACE_FILE_SIZE } from './surfaceFiles';
import type { SurfaceFile } from './surfaceFiles';
import { gradePixels } from './surfaceGrade';
import type { SurfaceGrade } from './surfaceGrade';
import type { SurfaceKind } from './surfacePixels';
import { SURFACE_TILE, createSurfaceTexture } from './surfaceTextures';

/**
 * Puts a surface texture on materials (adapter: Three.js and the DOM, no React). The generated texture
 * goes on at once; the photo of the surface (if it has one) is loaded, scaled to `SURFACE_FILE_SIZE`,
 * graded and swapped in when it is ready. A photo that cannot be loaded, or a browser with no 2D canvas,
 * keeps the generated texture, with no message. The normal map is loaded at Medium and High only. Each
 * photo is loaded and graded once and shared by every material that uses it; each attachment owns and
 * disposes its own textures.
 */

export type ImageLoader = (url: string) => Promise<CanvasImageSource & { width: number; height: number }>;

export interface AttachOptions {
  /** The quality that decides whether the normal map loads. The saved quality by default. */
  quality?: QualityLevel;
  /** Loads an image. The browser's image element by default. */
  loadImage?: ImageLoader;
}

function browserImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = url;
  });
}

const canvases = new Map<string, Promise<HTMLCanvasElement | null>>();

/** The photo scaled to the file size and graded (colour maps) or left as it is (normal maps). `null` when it cannot be. */
function prepared(url: string, grade: SurfaceGrade | undefined, loadImage: ImageLoader): Promise<HTMLCanvasElement | null> {
  const key = `${url}|${grade === undefined ? 'plain' : 'graded'}`;
  const cached = canvases.get(key);
  if (cached !== undefined) return cached;
  const pending = loadImage(url)
    .then((image) => {
      const canvas = document.createElement('canvas');
      canvas.width = SURFACE_FILE_SIZE;
      canvas.height = SURFACE_FILE_SIZE;
      const context = canvas.getContext('2d', { willReadFrequently: grade !== undefined });
      if (context === null) return null;
      context.drawImage(image, 0, 0, SURFACE_FILE_SIZE, SURFACE_FILE_SIZE);
      if (grade !== undefined) {
        const data = context.getImageData(0, 0, SURFACE_FILE_SIZE, SURFACE_FILE_SIZE);
        gradePixels(data.data, grade);
        context.putImageData(data, 0, 0);
      }
      return canvas;
    })
    .catch(() => null);
  canvases.set(key, pending);
  return pending;
}

function repeatingTexture(canvas: HTMLCanvasElement, repeat: number, colorSpace: THREE.ColorSpace): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Gives `materials` the texture of `kind`. Returns the function that detaches it: it disposes every
 * texture this attachment made, and a photo that arrives later is ignored. Safe to call twice.
 */
export function attachSurface(kind: SurfaceKind, materials: readonly THREE.MeshStandardMaterial[], options: AttachOptions = {}): () => void {
  const owned: THREE.Texture[] = [];
  let detached = false;
  const generated = createSurfaceTexture(kind);
  owned.push(generated);
  for (const material of materials) {
    material.map = generated;
    material.needsUpdate = true;
  }
  const file: SurfaceFile | undefined = SURFACE_FILES[kind];
  if (file !== undefined) {
    const loadImage = options.loadImage ?? browserImage;
    const quality = options.quality ?? appStore.getState().data.prefs.quality;
    // The geometry already repeats the texture every `SURFACE_TILE[kind]` metres; the photo covers its own tile.
    const repeat = SURFACE_TILE[kind] / file.tile;
    const wantsNormal = file.normal !== undefined && quality !== 'low';
    const color = prepared(file.color, file.grade, loadImage);
    const normal = wantsNormal && file.normal !== undefined ? prepared(file.normal, undefined, loadImage) : Promise.resolve(null);
    void Promise.all([color, normal]).then(([colorCanvas, normalCanvas]) => {
      if (detached || colorCanvas === null) return;
      const map = repeatingTexture(colorCanvas, repeat, THREE.SRGBColorSpace);
      owned.push(map);
      const normalMap = normalCanvas === null ? null : repeatingTexture(normalCanvas, repeat, THREE.NoColorSpace);
      if (normalMap !== null) owned.push(normalMap);
      for (const material of materials) {
        material.map = map;
        if (normalMap !== null) {
          material.normalMap = normalMap;
          // A DirectX normal map has its green channel the other way up: a negative y scale turns it back.
          material.normalScale.set(file.normalScale, file.normalConvention === 'dx' ? -file.normalScale : file.normalScale);
        }
        material.needsUpdate = true;
      }
      // The generated texture is no longer shown: free it now.
      generated.dispose();
    });
  }
  return () => {
    if (detached) return;
    detached = true;
    owned.forEach((texture) => texture.dispose());
  };
}

/** Forgets every loaded photo. For tests. */
export function resetSurfaceFiles(): void {
  canvases.clear();
}
