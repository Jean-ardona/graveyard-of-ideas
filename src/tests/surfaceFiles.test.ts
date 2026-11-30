import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import * as THREE from 'three';
import { SURFACE_FILES, SURFACE_FILE_SIZE } from '../world/surface/surfaceFiles';
import { MAX_GAIN, MIN_GAIN, gradePixels, linearToSrgb, meanLuminance, srgbToLinear } from '../world/surface/surfaceGrade';
import { attachSurface, resetSurfaceFiles } from '../world/surface/surfaceLoader';
import type { ImageLoader } from '../world/surface/surfaceLoader';
import { SURFACE_TILE } from '../world/surface/surfaceTextures';

const ROOT = join(__dirname, '..', '..');
const ASSETS = readFileSync(join(ROOT, 'docs', 'ASSETS.md'), 'utf8');

const gradeArb = fc.record({
  saturation: fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(Number.NaN, -1, 2)),
  target: fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }), fc.constantFrom(Number.NaN, -1, 2)),
  contrast: fc.oneof(fc.double({ min: 0, max: 3, noNaN: true }), fc.constantFrom(Number.NaN, -1, 9)),
});

function image(bytes: number[]): Uint8ClampedArray {
  return new Uint8ClampedArray(bytes);
}

/** A grass-like photo: green, mid-bright, with a little detail. */
function grassPhoto(count: number): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(count * 4);
  for (let index = 0; index < count; index += 1) {
    const wobble = (index * 37) % 40;
    pixels[index * 4] = 40 + wobble;
    pixels[index * 4 + 1] = 110 + wobble;
    pixels[index * 4 + 2] = 30 + wobble / 2;
    pixels[index * 4 + 3] = 255;
  }
  return pixels;
}

describe('colour grading of photo textures', () => {
  it('converts between sRGB and linear light, both ways', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(255)).toBeCloseTo(1, 6);
    expect(srgbToLinear(128)).toBeCloseTo(0.2158, 3);
    for (let byte = 0; byte < 256; byte += 1) expect(linearToSrgb(srgbToLinear(byte))).toBe(byte);
    expect(linearToSrgb(Number.NaN)).toBe(0);
    expect(linearToSrgb(7)).toBe(255);
  });

  it('Feature: world-surfaces, Property 5: a grade always gives whole bytes, keeps alpha, and greys out what it is told to', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 255 }), { minLength: 4, maxLength: 64 }), gradeArb, (bytes, grade) => {
        const pixels = image(bytes.slice(0, Math.floor(bytes.length / 4) * 4));
        const alpha = Array.from(pixels).filter((_, index) => index % 4 === 3);
        gradePixels(pixels, grade);
        for (const value of pixels) {
          expect(Number.isInteger(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(255);
        }
        expect(Array.from(pixels).filter((_, index) => index % 4 === 3)).toEqual(alpha);
        if (grade.saturation === 0) {
          for (let index = 0; index < pixels.length; index += 4) {
            expect(Math.abs((pixels[index] as number) - (pixels[index + 1] as number))).toBeLessThanOrEqual(1);
            expect(Math.abs((pixels[index + 1] as number) - (pixels[index + 2] as number))).toBeLessThanOrEqual(1);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: world-surfaces, Property 6: a grade brings the average brightness to its target', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.1, max: 0.6, noNaN: true }), fc.integer({ min: 30, max: 160 }), (target, base) => {
        const pixels = new Uint8ClampedArray(64 * 4);
        for (let index = 0; index < 64; index += 1) {
          const value = base + ((index * 13) % 30);
          pixels.set([value, value, value, 255], index * 4);
        }
        const gain = target / meanLuminance(pixels);
        gradePixels(pixels, { saturation: 1, target, contrast: 1 });
        // Unless the gain had to be held, the average lands on the target, up to the rounding of the bytes.
        if (gain >= MIN_GAIN && gain <= MAX_GAIN) expect(meanLuminance(pixels)).toBeCloseTo(target, 1);
      }),
      { numRuns: 150 },
    );
  });

  it('turns green grass into dark grey earth with its detail kept', () => {
    const grade = SURFACE_FILES.soil?.grade;
    if (grade === undefined) throw new Error('no ground grade');
    const pixels = grassPhoto(400);
    const before = new Set(Array.from(pixels).filter((_, index) => index % 4 === 1)).size;
    gradePixels(pixels, grade);
    for (let index = 0; index < pixels.length; index += 4) {
      expect(pixels[index + 1]).toBe(pixels[index]);
      expect(pixels[index + 2]).toBe(pixels[index]);
    }
    expect(meanLuminance(pixels)).toBeLessThan(0.5);
    // Still textured: many grey levels, not one flat colour.
    const levels = new Set(Array.from(pixels).filter((_, index) => index % 4 === 0)).size;
    expect(levels).toBeGreaterThan(before / 3);
  });

  it('leaves a black photo black instead of failing', () => {
    const pixels = image([0, 0, 0, 255, 0, 0, 0, 255]);
    gradePixels(pixels, { saturation: 1, target: 0.8, contrast: 1 });
    expect(Array.from(pixels).every((value, index) => (index % 4 === 3 ? value === 255 : Number.isFinite(value)))).toBe(true);
  });
});

describe('photo texture files', () => {
  it('has every listed photo on disk, under /textures/, with its ambientCG row in the assets log', () => {
    for (const [kind, file] of Object.entries(SURFACE_FILES)) {
      for (const url of [file.color, file.normal].filter((value): value is string => value !== undefined)) {
        expect(url, kind).toMatch(/^\/textures\/[a-z]+\/[A-Za-z0-9]+_1K-JPG_(Color|NormalGL|NormalDX)\.jpg$/);
        // The file name says which kind of normal map it is.
        if (url === file.normal) expect(url.endsWith(file.normalConvention === 'dx' ? '_NormalDX.jpg' : '_NormalGL.jpg'), url).toBe(true);
        expect(existsSync(join(ROOT, 'public', ...url.split('/').filter(Boolean))), url).toBe(true);
      }
      expect(ASSETS, kind).toContain(file.asset);
      expect(ASSETS, kind).toMatch(new RegExp(`${file.asset}[^\\n]*CC0`));
    }
  });

  it('makes the ground the darkest and fully grey, and keeps a little colour elsewhere', () => {
    const soil = SURFACE_FILES.soil;
    expect(soil?.grade.saturation).toBe(0);
    for (const [kind, file] of Object.entries(SURFACE_FILES)) {
      if (kind === 'soil') continue;
      expect(file.grade.target, kind).toBeGreaterThan(soil?.grade.target ?? 1);
      expect(file.grade.saturation, kind).toBeLessThanOrEqual(0.4);
    }
  });

  it('keeps the photos light on the GPU and at a sensible scale', () => {
    expect(SURFACE_FILE_SIZE).toBeLessThanOrEqual(512);
    for (const [kind, file] of Object.entries(SURFACE_FILES)) {
      expect(file.tile, kind).toBeGreaterThanOrEqual(1);
      expect(file.tile, kind).toBeLessThanOrEqual(4);
    }
  });
});

describe('putting a photo on materials', () => {
  const contexts: Array<{ getImageData: ReturnType<typeof vi.fn>; putImageData: ReturnType<typeof vi.fn>; drawImage: ReturnType<typeof vi.fn> }> = [];

  beforeEach(() => {
    resetSurfaceFiles();
    contexts.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      const data = { data: grassPhoto(SURFACE_FILE_SIZE * SURFACE_FILE_SIZE), width: SURFACE_FILE_SIZE, height: SURFACE_FILE_SIZE };
      const context = { drawImage: vi.fn(), getImageData: vi.fn(() => data), putImageData: vi.fn() };
      contexts.push(context);
      return context as never;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const loaded: ImageLoader = async () => ({ width: 1024, height: 1024 }) as unknown as HTMLImageElement;
  const failing: ImageLoader = async () => {
    throw new Error('missing');
  };

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  }

  function material(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial();
  }

  it('shows the generated texture at once, then the graded photo, at the right scale', async () => {
    const ground = material();
    const loader = vi.fn(loaded);
    const detach = attachSurface('soil', [ground], { quality: 'low', loadImage: loader });
    const generated = ground.map;
    expect(generated).toBeInstanceOf(THREE.DataTexture);
    await settle();
    expect(ground.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(ground.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(ground.map?.wrapS).toBe(THREE.RepeatWrapping);
    expect(ground.map?.repeat.x).toBeCloseTo(SURFACE_TILE.soil / (SURFACE_FILES.soil?.tile ?? 1), 9);
    // Scaled down to the file size and graded once.
    expect(contexts[0]?.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, SURFACE_FILE_SIZE, SURFACE_FILE_SIZE);
    expect(contexts[0]?.putImageData).toHaveBeenCalledTimes(1);
    // At Low there is no normal map and only the colour photo is fetched.
    expect(ground.normalMap).toBeNull();
    expect(loader).toHaveBeenCalledTimes(1);
    detach();
  });

  it('adds the normal map at Medium and High, untouched and read as plain data', async () => {
    for (const quality of ['medium', 'high'] as const) {
      resetSurfaceFiles();
      const path = material();
      const detach = attachSurface('path', [path], { quality, loadImage: loaded });
      await settle();
      expect(path.normalMap, quality).toBeInstanceOf(THREE.CanvasTexture);
      expect(path.normalMap?.colorSpace, quality).toBe(THREE.NoColorSpace);
      expect(path.normalScale.x, quality).toBe(SURFACE_FILES.path?.normalScale);
      // The path's normal map is the DirectX kind: its y is flipped back.
      expect(SURFACE_FILES.path?.normalConvention).toBe('dx');
      expect(path.normalScale.y, quality).toBe(-(SURFACE_FILES.path?.normalScale ?? 0));
      detach();
    }
  });

  it('keeps the generated texture, silently, when the photo cannot be loaded or there is no 2D canvas', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const stone = material();
    const detach = attachSurface('stone', [stone], { quality: 'high', loadImage: failing });
    const generated = stone.map;
    await settle();
    expect(stone.map).toBe(generated);
    expect(stone.normalMap).toBeNull();
    detach();
    resetSurfaceFiles();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const planks = material();
    const detachPlanks = attachSurface('planks', [planks], { quality: 'low', loadImage: loaded });
    const plain = planks.map;
    await settle();
    expect(planks.map).toBe(plain);
    detachPlanks();
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });

  it('keeps a surface with no photo on its generated texture', async () => {
    const roof = material();
    const loader = vi.fn(loaded);
    const detach = attachSurface('shingles', [roof], { quality: 'high', loadImage: loader });
    await settle();
    expect(roof.map).toBeInstanceOf(THREE.DataTexture);
    expect(loader).not.toHaveBeenCalled();
    detach();
  });

  it('loads and grades a photo once for every material that uses it', async () => {
    const loader = vi.fn(loaded);
    const tombs = material();
    const gate = material();
    const detachTombs = attachSurface('stone', [tombs], { quality: 'low', loadImage: loader });
    const detachGate = attachSurface('stone', [gate], { quality: 'low', loadImage: loader });
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(tombs.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(gate.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(tombs.map).not.toBe(gate.map);
    detachTombs();
    detachGate();
  });

  it('frees the generated texture once the photo shows, and every texture it made on detach', async () => {
    const ground = material();
    const disposed = vi.spyOn(THREE.Texture.prototype, 'dispose');
    const detach = attachSurface('soil', [ground], { quality: 'high', loadImage: loaded });
    const generated = ground.map;
    await settle();
    expect(disposed.mock.contexts).toContain(generated);
    const photo = ground.map;
    const normal = ground.normalMap;
    detach();
    expect(disposed.mock.contexts).toContain(photo);
    expect(disposed.mock.contexts).toContain(normal);
    detach();
  });

  it('ignores a photo that arrives after the material was detached', async () => {
    const ground = material();
    const detach = attachSurface('soil', [ground], { quality: 'low', loadImage: loaded });
    const generated = ground.map;
    detach();
    await settle();
    expect(ground.map).toBe(generated);
  });
});
