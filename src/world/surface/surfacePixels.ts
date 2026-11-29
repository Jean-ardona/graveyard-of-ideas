import { mulberry32 } from '../atmosphere/rng';

/**
 * The surface textures of the world, generated as plain pixel arrays. Pure: no React, Three.js, DOM,
 * store or timers. Each texture is a grayscale shade that multiplies the colour already on the material,
 * so the palette stays in `config.ts` and only the detail comes from here. Every texture tiles: its
 * right edge joins its left edge and its bottom joins its top. The same kind and size always give the
 * same pixels (fixed seeds).
 */

export type SurfaceKind = 'stone' | 'soil' | 'path' | 'planks' | 'shingles';

export const SURFACE_KINDS: readonly SurfaceKind[] = ['stone', 'soil', 'path', 'planks', 'shingles'];

/** Width and height in pixels of every surface texture: small, and a power of two for mipmaps. */
export const SURFACE_SIZE = 256;

/** Planks across one tile of the wood texture, and rows and tiles per row of the shingles. */
export const PLANKS_PER_TILE = 6;
export const SHINGLE_ROWS = 8;
export const SHINGLES_PER_ROW = 6;

const SEEDS: Readonly<Record<SurfaceKind, number>> = {
  stone: 0x51a7e,
  soil: 0x5011,
  path: 0x9a7b,
  planks: 0x91a4c,
  shingles: 0x5b1e,
};

/** A grid of random values that wraps on both axes, for tileable noise. */
interface Lattice {
  readonly cellsX: number;
  readonly cellsY: number;
  readonly values: Float32Array;
}

function lattice(cellsX: number, cellsY: number, random: () => number): Lattice {
  const values = new Float32Array(cellsX * cellsY);
  for (let index = 0; index < values.length; index += 1) values[index] = random();
  return { cellsX, cellsY, values };
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Smooth value noise in [0, 1] at (u, v) in tile units; it wraps every whole tile. */
function sample(grid: Lattice, u: number, v: number): number {
  const x = (u - Math.floor(u)) * grid.cellsX;
  const y = (v - Math.floor(v)) * grid.cellsY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = ease(x - x0);
  const fy = ease(y - y0);
  const ax = x0 % grid.cellsX;
  const ay = y0 % grid.cellsY;
  const bx = (x0 + 1) % grid.cellsX;
  const by = (y0 + 1) % grid.cellsY;
  const { values, cellsX } = grid;
  const top = (values[ay * cellsX + ax] as number) * (1 - fx) + (values[ay * cellsX + bx] as number) * fx;
  const bottom = (values[by * cellsX + ax] as number) * (1 - fx) + (values[by * cellsX + bx] as number) * fx;
  return top * (1 - fy) + bottom * fy;
}

/** Several octaves of noise, each with twice the cells of the last and half its weight. */
export interface Fractal {
  readonly octaves: readonly Lattice[];
  readonly weights: readonly number[];
  readonly total: number;
}

/** Tileable fractal noise with octaves octaves, starting at cellsX by cellsY cells. */
export function fractal(cellsX: number, cellsY: number, octaves: number, random: () => number): Fractal {
  const grids: Lattice[] = [];
  const weights: number[] = [];
  let weight = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    grids.push(lattice(cellsX << octave, cellsY << octave, random));
    weights.push(weight);
    total += weight;
    weight /= 2;
  }
  return { octaves: grids, weights, total };
}

/** Fractal noise in [0, 1] at (u, v) in tile units. */
export function fbm(noise: Fractal, u: number, v: number): number {
  let sum = 0;
  for (let octave = 0; octave < noise.octaves.length; octave += 1) {
    sum += sample(noise.octaves[octave] as Lattice, u, v) * (noise.weights[octave] as number);
  }
  return sum / noise.total;
}

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function smooth(edge0: number, edge1: number, x: number): number {
  return ease(clamp01((x - edge0) / (edge1 - edge0)));
}

/** A shade in [0, 1] for each pixel, row by row. */
type Shader = (u: number, v: number, grain: number) => number;

function stoneShader(random: () => number): Shader {
  const mottle = fractal(4, 4, 5, random);
  const veins = fractal(3, 3, 4, random);
  const weather = fractal(2, 2, 3, random);
  return (u, v, grain) => {
    const crack = 1 - smooth(0, 0.018, Math.abs(fbm(veins, u, v) - 0.5));
    const stain = smooth(0.58, 0.85, fbm(weather, u, v));
    return 0.9 + 0.2 * (fbm(mottle, u, v) - 0.5) - 0.1 * stain + 0.07 * (grain - 0.5) - 0.28 * crack;
  };
}

function soilShader(random: () => number): Shader {
  const clumps = fractal(5, 5, 5, random);
  const damp = fractal(2, 2, 3, random);
  return (u, v, grain) => 0.86 + 0.32 * (fbm(clumps, u, v) - 0.5) - 0.08 * smooth(0.55, 0.8, fbm(damp, u, v)) + 0.1 * (grain - 0.5);
}

function pathShader(random: () => number): Shader {
  const packed = fractal(3, 3, 4, random);
  return (u, v, grain) => 0.91 + 0.14 * (fbm(packed, u, v) - 0.5) + 0.07 * (grain - 0.5);
}

function planksShader(random: () => number): Shader {
  const grainNoise = fractal(PLANKS_PER_TILE * 4, 2, 4, random);
  const shades = Array.from({ length: PLANKS_PER_TILE }, () => (random() - 0.5) * 0.12);
  return (u, v, grain) => {
    const across = u * PLANKS_PER_TILE;
    const plank = Math.floor(across) % PLANKS_PER_TILE;
    const local = across - Math.floor(across);
    const seam = 1 - smooth(0.02, 0.05, Math.min(local, 1 - local));
    const wood = 0.9 + (shades[plank] as number) + 0.16 * (fbm(grainNoise, u, v) - 0.5) + 0.04 * (grain - 0.5);
    return wood * (1 - 0.5 * seam);
  };
}

function shinglesShader(random: () => number): Shader {
  const grainNoise = fractal(12, 12, 4, random);
  const shades = Array.from({ length: SHINGLE_ROWS * SHINGLES_PER_ROW }, () => (random() - 0.5) * 0.14);
  return (u, v, grain) => {
    const down = v * SHINGLE_ROWS;
    const row = Math.floor(down) % SHINGLE_ROWS;
    const lv = down - Math.floor(down);
    const across = u * SHINGLES_PER_ROW + (row % 2) * 0.5;
    const tile = Math.floor(across) % SHINGLES_PER_ROW;
    const lu = across - Math.floor(across);
    const edge = 1 - smooth(0.015, 0.045, Math.min(lu, 1 - lu));
    // The row above overlaps the top of each row and shades it.
    const overlap = 0.68 + 0.32 * smooth(0, 0.3, lv);
    const slate = 0.9 + (shades[row * SHINGLES_PER_ROW + tile] as number) + 0.14 * (fbm(grainNoise, u, v) - 0.5) + 0.05 * (grain - 0.5);
    return slate * overlap * (1 - 0.45 * edge);
  };
}

const SHADERS: Readonly<Record<SurfaceKind, (random: () => number) => Shader>> = {
  stone: stoneShader,
  soil: soilShader,
  path: pathShader,
  planks: planksShader,
  shingles: shinglesShader,
};

/** Small round pebbles, slightly lighter than the ground, wrapped at the edges. Soil and paths only. */
function addPebbles(shades: Float32Array, size: number, count: number, random: () => number): void {
  for (let pebble = 0; pebble < count; pebble += 1) {
    const cx = random() * size;
    const cy = random() * size;
    const radius = (1.2 + random() * 2.4) * (size / SURFACE_SIZE);
    const lift = 0.08 + random() * 0.1;
    const reach = Math.ceil(radius + 1);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const x = Math.floor(cx) + dx;
        const y = Math.floor(cy) + dy;
        const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (distance > radius) continue;
        const at = (((y % size) + size) % size) * size + (((x % size) + size) % size);
        // Lit on top, shaded at the rim.
        const shape = distance < radius * 0.7 ? lift : -0.06;
        shades[at] = (shades[at] as number) + shape;
      }
    }
  }
}

/**
 * The pixels of one surface: `size * size` RGBA pixels, row by row, grey (red, green and blue equal) and
 * fully opaque. `size` is rounded down and held between 4 and 1024; a bad number gives `SURFACE_SIZE`.
 */
export function surfacePixels(kind: SurfaceKind, size: number = SURFACE_SIZE): Uint8Array {
  const side = Number.isFinite(size) ? Math.max(4, Math.min(1024, Math.floor(size))) : SURFACE_SIZE;
  const random = mulberry32(SEEDS[kind]);
  const shader = SHADERS[kind](random);
  const shades = new Float32Array(side * side);
  for (let y = 0; y < side; y += 1) {
    const v = (y + 0.5) / side;
    for (let x = 0; x < side; x += 1) shades[y * side + x] = shader((x + 0.5) / side, v, random());
  }
  if (kind === 'soil') addPebbles(shades, side, Math.round(90 * (side / SURFACE_SIZE) ** 2), random);
  if (kind === 'path') addPebbles(shades, side, Math.round(140 * (side / SURFACE_SIZE) ** 2), random);
  const pixels = new Uint8Array(side * side * 4);
  for (let index = 0; index < shades.length; index += 1) {
    const level = Math.round(clamp01(shades[index] as number) * 255);
    pixels[index * 4] = level;
    pixels[index * 4 + 1] = level;
    pixels[index * 4 + 2] = level;
    pixels[index * 4 + 3] = 255;
  }
  return pixels;
}
