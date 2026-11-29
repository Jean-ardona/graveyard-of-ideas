/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import {
  PLANKS_PER_TILE,
  SHINGLE_ROWS,
  SURFACE_KINDS,
  SURFACE_SIZE,
  surfacePixels,
} from '../world/surface/surfacePixels';
import type { SurfaceKind } from '../world/surface/surfacePixels';
import { SURFACE_TILE, createSurfaceTexture, sharedPixels, withWorldUvs } from '../world/surface/surfaceTextures';
import { projectUvs } from '../world/surface/worldUv';
import { createTombAssets } from '../world/tombAssets';

const WORLD = import.meta.glob<string>(['../world/GroundMesh.tsx', '../world/Paths.tsx', '../world/Gate.tsx', '../world/Hut.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The shade of each pixel in [0, 1], row by row. */
function shades(pixels: Uint8Array): Float32Array {
  const out = new Float32Array(pixels.length / 4);
  for (let index = 0; index < out.length; index += 1) out[index] = (pixels[index * 4] as number) / 255;
  return out;
}

function mean(values: ArrayLike<number>): number {
  let sum = 0;
  for (let index = 0; index < values.length; index += 1) sum += values[index] as number;
  return sum / values.length;
}

/** Mean absolute difference between column `a` and column `b`. */
function columnStep(values: Float32Array, size: number, a: number, b: number): number {
  let sum = 0;
  for (let y = 0; y < size; y += 1) sum += Math.abs((values[y * size + a] as number) - (values[y * size + b] as number));
  return sum / size;
}

/** Mean absolute difference between row `a` and row `b`. */
function rowStep(values: Float32Array, size: number, a: number, b: number): number {
  let sum = 0;
  for (let x = 0; x < size; x += 1) sum += Math.abs((values[a * size + x] as number) - (values[b * size + x] as number));
  return sum / size;
}

function columnMean(values: Float32Array, size: number, x: number): number {
  let sum = 0;
  for (let y = 0; y < size; y += 1) sum += values[y * size + x] as number;
  return sum / size;
}

function rowMean(values: Float32Array, size: number, y: number): number {
  let sum = 0;
  for (let x = 0; x < size; x += 1) sum += values[y * size + x] as number;
  return sum / size;
}

const SMOOTH_KINDS: readonly SurfaceKind[] = ['stone', 'soil', 'path'];

describe('surface pixels', () => {
  it('Feature: world-surfaces, Property 1: every surface is grey, opaque and the size asked for', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SURFACE_KINDS), fc.integer({ min: 4, max: 48 }), (kind, size) => {
        const pixels = surfacePixels(kind, size);
        expect(pixels).toHaveLength(size * size * 4);
        for (let index = 0; index < size * size; index += 1) {
          expect(pixels[index * 4 + 1]).toBe(pixels[index * 4]);
          expect(pixels[index * 4 + 2]).toBe(pixels[index * 4]);
          expect(pixels[index * 4 + 3]).toBe(255);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('holds a bad size to a usable one', () => {
    expect(surfacePixels('stone', Number.NaN)).toHaveLength(SURFACE_SIZE * SURFACE_SIZE * 4);
    expect(surfacePixels('stone', 1)).toHaveLength(4 * 4 * 4);
    expect(surfacePixels('stone', 3.9)).toHaveLength(4 * 4 * 4);
  });

  it('gives the same pixels for the same kind and size, and a different look for each kind', () => {
    for (const kind of SURFACE_KINDS) expect(Array.from(surfacePixels(kind, 32))).toEqual(Array.from(surfacePixels(kind, 32)));
    const looks = SURFACE_KINDS.map((kind) => Array.from(surfacePixels(kind, 32)).join(','));
    expect(new Set(looks).size).toBe(SURFACE_KINDS.length);
  });

  describe.each(SURFACE_KINDS)('%s at full size', (kind) => {
    const size = SURFACE_SIZE;
    const values = shades(sharedPixels(kind));

    it('only darkens the material a little, and has visible detail', () => {
      const average = mean(values);
      expect(average).toBeGreaterThan(0.72);
      expect(average).toBeLessThan(0.97);
      let spread = 0;
      for (const value of values) spread += (value - average) ** 2;
      expect(Math.sqrt(spread / values.length)).toBeGreaterThan(0.02);
    });

    it('Feature: world-surfaces, Property 2: tiles with no new seam, left to right and top to bottom', () => {
      // The edge where the texture repeats is never harsher than the harshest edge inside it.
      let hardestColumn = 0;
      let hardestRow = 0;
      let columns = 0;
      let rows = 0;
      for (let index = 0; index + 1 < size; index += 1) {
        const column = columnStep(values, size, index, index + 1);
        const row = rowStep(values, size, index, index + 1);
        hardestColumn = Math.max(hardestColumn, column);
        hardestRow = Math.max(hardestRow, row);
        columns += column;
        rows += row;
      }
      const wrapColumn = columnStep(values, size, size - 1, 0);
      const wrapRow = rowStep(values, size, size - 1, 0);
      expect(wrapColumn).toBeLessThanOrEqual(1.15 * hardestColumn + 1 / 255);
      expect(wrapRow).toBeLessThanOrEqual(1.15 * hardestRow + 1 / 255);
      if (SMOOTH_KINDS.includes(kind)) {
        // Smooth surfaces join like any two neighbouring columns or rows.
        expect(wrapColumn).toBeLessThanOrEqual(3 * (columns / (size - 1)) + 1 / 255);
        expect(wrapRow).toBeLessThanOrEqual(3 * (rows / (size - 1)) + 1 / 255);
      }
    });
  });

  it('draws planks with a dark seam between each pair', () => {
    const size = SURFACE_SIZE;
    const values = shades(sharedPixels('planks'));
    const width = size / PLANKS_PER_TILE;
    for (let plank = 0; plank < PLANKS_PER_TILE; plank += 1) {
      const seam = Math.round(plank * width) % size;
      const middle = Math.round((plank + 0.5) * width);
      expect(columnMean(values, size, seam), `plank ${plank}`).toBeLessThan(columnMean(values, size, middle) - 0.15);
    }
  });

  it('draws shingle rows whose tops are shaded by the row above', () => {
    const size = SURFACE_SIZE;
    const values = shades(sharedPixels('shingles'));
    const height = size / SHINGLE_ROWS;
    for (let row = 0; row < SHINGLE_ROWS; row += 1) {
      const top = Math.floor(row * height + 0.05 * height);
      const lower = Math.floor(row * height + 0.65 * height);
      expect(rowMean(values, size, top), `row ${row}`).toBeLessThan(rowMean(values, size, lower) - 0.1);
    }
  });
});

describe('world texture coordinates', () => {
  const anyNumber = fc.oneof(fc.double({ min: -100, max: 100, noNaN: true }), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, 0));

  it('Feature: world-surfaces, Property 3: two finite coordinates per vertex for any positions and any tile', () => {
    fc.assert(
      fc.property(fc.array(anyNumber, { maxLength: 60 }), anyNumber, fc.constantFrom('box' as const, 'roof' as const), (positions, tile, mode) => {
        const uvs = projectUvs(positions, tile, mode);
        expect(uvs).toHaveLength(Math.floor(positions.length / 3) * 2);
        for (const value of uvs) expect(Number.isFinite(value)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: world-surfaces, Property 4: the scale is the same everywhere: one repeat per tile', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -20, max: 20, noNaN: true }), { minLength: 9, maxLength: 9 }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        (triangle, tile) => {
          const one = projectUvs(triangle, 1);
          const scaled = projectUvs(triangle, tile);
          for (let index = 0; index < one.length; index += 1) expect(scaled[index]).toBeCloseTo((one[index] as number) / tile, 4);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('maps a floor from above, a wall upright, and a roof along its slope', () => {
    // A floor at y = 1: u is x and v is z.
    expect(Array.from(projectUvs([0, 1, 0, 2, 1, 0, 0, 1, 4], 2))).toEqual([0, 0, 1, 0, 0, 2]);
    // A wall facing +z: u is x and v is the height.
    expect(Array.from(projectUvs([0, 0, 3, 2, 0, 3, 0, 4, 3], 2))).toEqual([0, 0, 1, 0, 0, 2]);
    // A wall facing +x: u is z and v is the height.
    expect(Array.from(projectUvs([5, 0, 0, 5, 0, 2, 5, 4, 0], 2))).toEqual([0, 0, 1, 0, 0, 2]);
    // A shallow roof facing +x and up: as a box it would be mapped from above; as a roof v runs up the slope (x).
    const roof = [0, 0, 0, 0, 0, 2, -4, 1, 0];
    expect(Array.from(projectUvs(roof, 1, 'box'))).toEqual([0, 0, 0, 2, -4, 0]);
    expect(Array.from(projectUvs(roof, 1, 'roof'))).toEqual([0, 0, 2, 0, 0, -4]);
  });

  it('takes a bad tile as one metre', () => {
    const floor = [0, 0, 0, 3, 0, 0, 0, 0, 3];
    for (const tile of [0, -2, Number.NaN, Number.POSITIVE_INFINITY, 5e-324, 1e-9]) {
      expect(Array.from(projectUvs(floor, tile))).toEqual(Array.from(projectUvs(floor, 1)));
    }
  });
});

describe('surface textures on the GPU side', () => {
  it('repeats, has mipmaps and reads as plain shades', () => {
    const texture = createSurfaceTexture('stone');
    expect(texture.image.width).toBe(SURFACE_SIZE);
    expect(texture.image.height).toBe(SURFACE_SIZE);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.wrapT).toBe(THREE.RepeatWrapping);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    texture.dispose();
  });

  it('generates the pixels of a kind once and shares them', () => {
    const first = createSurfaceTexture('soil');
    const second = createSurfaceTexture('soil');
    expect(first).not.toBe(second);
    expect(first.image.data).toBe(second.image.data);
    first.dispose();
    second.dispose();
  });

  it('gives a geometry one pair of coordinates per vertex, disposing the indexed original', () => {
    const box = new THREE.BoxGeometry(2, 3, 4);
    const dispose = vi.spyOn(box, 'dispose');
    const mapped = withWorldUvs(box, 2);
    expect(mapped).not.toBe(box);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(mapped.index).toBeNull();
    expect(mapped.getAttribute('uv').count).toBe(mapped.getAttribute('position').count);
    expect(mapped.getAttribute('normal').count).toBe(mapped.getAttribute('position').count);
    // The 2 m wide face shows one repeat at a 2 m tile.
    const uv = mapped.getAttribute('uv');
    let widest = 0;
    for (let index = 0; index < uv.count; index += 1) widest = Math.max(widest, Math.abs(uv.getX(index)));
    expect(widest).toBeCloseTo(1, 6);
    mapped.dispose();
  });

  it('keeps a geometry that is already non-indexed', () => {
    const flat = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    expect(withWorldUvs(flat, 1)).toBe(flat);
    flat.dispose();
  });
});

describe('textured world', () => {
  it('textures every tomb with one shared stone texture, and disposes it with the tombs', () => {
    const assets = createTombAssets();
    const stone = assets.stone as THREE.MeshStandardMaterial;
    const slab = assets.slabStone as THREE.MeshStandardMaterial;
    expect(stone.map).toBeInstanceOf(THREE.Texture);
    expect(slab.map).toBe(stone.map);
    for (const geometry of [...Object.values(assets.bodies), assets.plinth, assets.slab]) {
      expect(geometry.getAttribute('uv').count).toBe(geometry.getAttribute('position').count);
    }
    // The engraved name keeps its own 0 to 1 coordinates.
    const name = assets.namePlane.getAttribute('uv');
    for (let index = 0; index < name.count; index += 1) {
      expect(name.getX(index)).toBeGreaterThanOrEqual(0);
      expect(name.getX(index)).toBeLessThanOrEqual(1);
    }
    const texture = vi.spyOn(stone.map as THREE.Texture, 'dispose');
    assets.dispose();
    expect(texture).toHaveBeenCalled();
  });

  it('puts a surface material on the ground, the paths, the gate and the hut, with world coordinates', () => {
    const expected: Record<string, string[]> = {
      'GroundMesh.tsx': ["useSurfaceMaterial('soil'", 'SURFACE_TILE.soil'],
      'Paths.tsx': ["useSurfaceMaterial('path'", 'SURFACE_TILE.path'],
      'Gate.tsx': ["useSurfaceMaterial('stone'", 'SURFACE_TILE.stone'],
      'Hut.tsx': ["useSurfaceMaterial('planks'", "useSurfaceMaterial('shingles'", "SURFACE_TILE.shingles, 'roof'"],
    };
    for (const [file, needles] of Object.entries(expected)) {
      const source = Object.entries(WORLD).find(([path]) => path.endsWith(`/${file}`))?.[1] ?? '';
      expect(source, file).not.toBe('');
      for (const needle of needles) expect(source, `${file}: ${needle}`).toContain(needle);
      // No texture is made outside the surface material, which disposes it.
      expect(source, file).not.toMatch(/createSurfaceTexture/);
    }
  });

  it('keeps every tile size sensible: a texture never stretches across a whole object or shrinks to noise', () => {
    for (const [kind, tile] of Object.entries(SURFACE_TILE)) {
      expect(tile, kind).toBeGreaterThanOrEqual(1);
      expect(tile, kind).toBeLessThanOrEqual(6);
    }
  });
});