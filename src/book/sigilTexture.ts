import * as THREE from 'three';
import { TOKENS } from '../ui/theme/tokens';
import { COLORS } from '../world/config';
import { BOOK_SIZE } from './bookAssets';
import { BOOK_LOOK } from './bookLook';
import { sigilFor } from './sigil';
import type { SigilSpec, SigilStroke } from './sigil';

/**
 * Canvas adapter for the sigils on the covers. All resting projects are painted once into one shared atlas;
 * each book gets its own cover material whose `map` is a clone of the atlas texture showing its tile.
 * A clone shares the uploaded image, so there is one GPU upload. Nothing is drawn per frame.
 */
export const SIGIL_ATLAS = { tiles: 4, tileSize: 128 } as const;
export const SIGIL_CAPACITY = SIGIL_ATLAS.tiles ** 2;
const ATLAS_SIZE = SIGIL_ATLAS.tiles * SIGIL_ATLAS.tileSize;
/** Half width of the sigil in texels; the height follows the cover proportions so the ring stays round. */
const RADIUS_X = 42;
const RADIUS_Y = RADIUS_X * (BOOK_SIZE.width / BOOK_SIZE.height);
const STROKE_WIDTH = 1.8;
const STROKE_ALPHA = 0.9;

/** The drawing calls the adapter uses; a 2D canvas context provides them. */
export interface SigilDrawing {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  stroke(): void;
}

/** A canvas with its drawing context. `release` gives the pixels back. */
export interface SigilSurface {
  readonly canvas: HTMLCanvasElement;
  readonly context: SigilDrawing;
  release(): void;
}

/** Makes the atlas surface, or null when no 2D canvas can be had. Replaced in tests. */
export type SigilSurfaceFactory = (size: number) => SigilSurface | null;

/** The cover material of one book. Disposing it frees the material and its texture clone only. */
export interface SigilCover {
  readonly material: THREE.MeshStandardMaterial;
  readonly texture: THREE.Texture;
  dispose(): void;
}

export interface SigilAtlas {
  /** The shared atlas texture; null when no 2D canvas exists. */
  readonly texture: THREE.CanvasTexture | null;
  /** Gives the first `SIGIL_CAPACITY` project ids a tile each and paints the tiles that changed. Safe to repeat. */
  sync(ids: readonly string[]): void;
  /** The tile index of a project, or undefined when it has none. */
  slotOf(id: string): number | undefined;
  /** A cover material for the project, or null when it has no tile or there is no canvas. */
  coverFor(id: string, shared: THREE.MeshStandardMaterial): SigilCover | null;
  dispose(): void;
}

function createDomSurface(size: number): SigilSurface | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) return null;
  return {
    canvas,
    context,
    release() {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

/** Top left corner of a tile in texels, and its UV window (the canvas is drawn upright, `CanvasTexture` flips it once). */
export function tileRect(index: number): { col: number; row: number; offset: [number, number]; repeat: number } {
  const { tiles } = SIGIL_ATLAS;
  const col = index % tiles;
  const row = Math.floor(index / tiles);
  return { col, row, offset: [col / tiles, 1 - (row + 1) / tiles], repeat: 1 / tiles };
}

function traceStroke(ctx: SigilDrawing, stroke: SigilStroke, cx: number, cy: number): void {
  const at = (point: readonly [number, number]): [number, number] => [cx + point[0] * RADIUS_X, cy - point[1] * RADIUS_Y];
  const [first, ...rest] = stroke.points.map(at);
  if (first === undefined) return;
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  if (stroke.kind === 'line') {
    rest.forEach(([x, y]) => ctx.lineTo(x, y));
  } else {
    // An arc is a sampled curve: a quadratic through the midpoints keeps it smooth.
    for (let i = 0; i < rest.length - 1; i += 1) {
      const [x, y] = rest[i] as [number, number];
      const [nx, ny] = rest[i + 1] as [number, number];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    const last = rest[rest.length - 1];
    if (last !== undefined) ctx.lineTo(last[0], last[1]);
  }
  ctx.stroke();
}

/** Paints one tile: the cover color, the cover border and, when given, the sigil. */
export function drawSigilTile(ctx: SigilDrawing, index: number, spec: SigilSpec | null): void {
  const { tileSize } = SIGIL_ATLAS;
  const { col, row } = tileRect(index);
  const x0 = col * tileSize;
  const y0 = row * tileSize;
  const { borderInset, borderThickness } = BOOK_LOOK;
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORS.bookCover;
  ctx.fillRect(x0, y0, tileSize, tileSize);
  ctx.strokeStyle = BOOK_LOOK.coverBorder;
  ctx.lineWidth = borderThickness;
  const edge = borderInset + borderThickness / 2;
  ctx.strokeRect(x0 + edge, y0 + edge, tileSize - 2 * edge, tileSize - 2 * edge);
  if (spec === null) return;
  ctx.strokeStyle = TOKENS.color.focus;
  ctx.lineWidth = STROKE_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = STROKE_ALPHA;
  spec.strokes.forEach((stroke) => traceStroke(ctx, stroke, x0 + tileSize / 2, y0 + tileSize / 2));
  ctx.globalAlpha = 1;
}

/**
 * Creates the shared atlas. Without a 2D canvas the atlas is inert: no tile, no cover, no message,
 * so the books keep the shared cover material. Call `dispose` to give everything back.
 */
export function createSigilAtlas(createSurface: SigilSurfaceFactory = createDomSurface): SigilAtlas {
  const surface = createSurface(ATLAS_SIZE);
  const texture = surface === null ? null : new THREE.CanvasTexture(surface.canvas);
  if (texture !== null) {
    texture.colorSpace = THREE.SRGBColorSpace;
    // Tiles touch each other: no mipmaps and no filtering across tile borders at a distance.
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
  }
  const slots = new Map<string, number>();
  const clones = new Set<THREE.Texture>();
  let disposed = false;

  function sync(ids: readonly string[]): void {
    if (surface === null || texture === null || disposed) return;
    const wanted = new Set(ids.slice(0, SIGIL_CAPACITY));
    let changed = false;
    for (const [id, index] of slots) {
      if (wanted.has(id)) continue;
      slots.delete(id);
      drawSigilTile(surface.context, index, null);
      changed = true;
    }
    const used = new Set(slots.values());
    let next = 0;
    for (const id of wanted) {
      if (slots.has(id)) continue;
      while (used.has(next)) next += 1;
      used.add(next);
      slots.set(id, next);
      drawSigilTile(surface.context, next, sigilFor(id));
      changed = true;
    }
    if (changed) texture.needsUpdate = true;
  }

  function coverFor(id: string, shared: THREE.MeshStandardMaterial): SigilCover | null {
    const index = slots.get(id);
    if (texture === null || index === undefined || disposed) return null;
    const { offset, repeat } = tileRect(index);
    const clone = texture.clone();
    clone.offset.set(offset[0], offset[1]);
    clone.repeat.set(repeat, repeat);
    // The clone shares the atlas image: this marks it ready without a second upload.
    clone.needsUpdate = true;
    const material = shared.clone();
    material.map = clone;
    clones.add(clone);
    return {
      material,
      texture: clone,
      dispose() {
        if (!clones.delete(clone)) return;
        material.dispose();
        clone.dispose();
      },
    };
  }

  return {
    texture,
    sync,
    slotOf: (id) => slots.get(id),
    coverFor,
    dispose() {
      if (disposed) return;
      disposed = true;
      texture?.dispose();
      surface?.release();
      slots.clear();
    },
  };
}
