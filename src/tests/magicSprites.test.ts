/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { AURA_COLOR, AURA_SIZE, auraAlpha, CELL_COLORS, CELL_STOPS, createMagicSprites, MAGIC_CELL } from '../ui/summon/magicSprites';
import { STREAM_LOOK } from '../ui/summon/summonTimings';
import { MAGIC_COLORS } from '../ui/summon/magicColors';
import { MAGIC_CELLS } from '../ui/summon/pageMagic';
import { hexToRgb, isAmberHue } from '../ui/theme/colorMath';
import { TOKENS } from '../ui/theme/tokens';

const SOURCES = import.meta.glob<string>(['../ui/summon/*.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

interface FakeCanvas {
  width: number;
  height: number;
  widthWrites: number[];
  getContext: () => unknown;
}

/** A document whose canvases record every write of their width, and share one recording 2D context. */
function fakeDocument(withContext = true): { doc: Document; canvases: FakeCanvas[]; radial: number; linear: number; stops: string[]; images: ImageData[] } {
  const canvases: FakeCanvas[] = [];
  const counts = { radial: 0, linear: 0 };
  const stops: string[] = [];
  const images: ImageData[] = [];
  const gradient = () => ({
    addColorStop: vi.fn((_offset: number, color: string) => {
      stops.push(color);
    }),
  });
  const context = {
    fillStyle: '' as unknown,
    createRadialGradient: vi.fn(() => {
      counts.radial += 1;
      return gradient();
    }),
    createLinearGradient: vi.fn(() => {
      counts.linear += 1;
      return gradient();
    }),
    fillRect: vi.fn(),
    createImageData: vi.fn((width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) })),
    putImageData: vi.fn((image: ImageData) => {
      images.push(image);
    }),
  };
  const doc = {
    createElement: (): FakeCanvas => {
      let width = 0;
      const canvas: FakeCanvas = {
        widthWrites: [],
        height: 0,
        getContext: () => (withContext ? context : null),
        get width() {
          return width;
        },
        set width(next: number) {
          canvas.widthWrites.push(next);
          width = next;
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  } as unknown as Document;
  return {
    doc,
    canvases,
    stops,
    images,
    get radial() {
      return counts.radial;
    },
    get linear() {
      return counts.linear;
    },
  };
}

describe('magic sprites', () => {
  it('Feature: graveyard-core, Property 118: Magic colors come from one data place and avoid amber (sprites)', () => {
    const allowed = new Set<string>([...MAGIC_COLORS.map((entry) => TOKENS.color[entry.token]), AURA_COLOR]);
    expect(CELL_COLORS).toHaveLength(MAGIC_CELLS);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAGIC_CELLS - 1 }), fc.double({ min: 0, max: 1, noNaN: true }), (cell, alpha) => {
        const color = CELL_COLORS[cell] as string;
        expect(allowed.has(color)).toBe(true);
        expect(alpha).toBeGreaterThanOrEqual(0);
        expect(isAmberHue(color)).toBe(false);
        expect(color).toBe(TOKENS.color[MAGIC_COLORS[Math.floor(cell / 3)]?.token ?? 'revealGlow']);
      }),
      { numRuns: 120 },
    );
    expect(isAmberHue(AURA_COLOR)).toBe(false);
    for (const stops of CELL_STOPS) {
      for (const stop of stops) {
        expect(stop.alpha).toBeGreaterThanOrEqual(0);
        expect(stop.alpha).toBeLessThanOrEqual(1);
      }
    }
  });

  it('no effect module references an ember token', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(5);
    for (const [file, source] of Object.entries(SOURCES)) {
      expect(withoutComments(source), file).not.toMatch(/TOKENS\.ember|\bember\b/i);
    }
  });

  it('draws the sheet with one radial gradient per cell and the aura as one image in the aura color, once', () => {
    const fake = fakeDocument();
    const sprites = createMagicSprites(fake.doc);
    expect(sprites).not.toBeNull();
    expect(fake.canvases).toHaveLength(2);
    expect(fake.canvases[0]?.width).toBe(MAGIC_CELL * MAGIC_CELLS);
    expect(fake.canvases[0]?.height).toBe(MAGIC_CELL);
    expect(fake.canvases[1]?.width).toBe(AURA_SIZE);
    expect(fake.canvases[1]?.height).toBe(AURA_SIZE);
    expect(fake.radial).toBe(MAGIC_CELLS);
    expect(fake.linear).toBe(0);
    expect(fake.images).toHaveLength(1);
    const [ar, ag, ab] = hexToRgb(AURA_COLOR);
    const data = fake.images[0]?.data ?? new Uint8ClampedArray(0);
    expect(data.length).toBe(AURA_SIZE * AURA_SIZE * 4);
    for (let i = 0; i < data.length; i += 4) expect([data[i], data[i + 1], data[i + 2]]).toEqual([ar, ag, ab]);
    expect(sprites?.cellX(0)).toBe(0);
    expect(sprites?.cellX(4)).toBe(4 * MAGIC_CELL);
    const expected = new Set([...CELL_COLORS, AURA_COLOR].map((hex) => hexToRgb(hex).join(',')));
    expect(fake.stops.length).toBeGreaterThan(0);
    for (const stop of fake.stops) {
      const [r, g, b] = (/rgba\((\d+), (\d+), (\d+), /.exec(stop) ?? []).slice(1);
      expect(expected.has(`${r},${g},${b}`), stop).toBe(true);
    }
  });

  it('the aura is soft and rounded: brightest on the page outline, exactly 0 on the sprite border and at the corners', () => {
    const edge = 1 / STREAM_LOOK.auraScale;
    expect(auraAlpha(edge, 0)).toBeCloseTo(1, 12);
    expect(auraAlpha(0, -edge)).toBeCloseTo(1, 12);
    expect(auraAlpha(0, 0)).toBe(0);
    expect(auraAlpha(Number.NaN, 0)).toBe(0);
    expect(auraAlpha(Infinity, 0)).toBe(0);
    // The corner of the page rectangle is cut round, so it is dimmer than the middle of an edge.
    expect(auraAlpha(edge, edge)).toBeLessThan(auraAlpha(edge, 0));
    const border = fc.double({ min: -1, max: 1, noNaN: true });
    fc.assert(
      fc.property(border, border, fc.boolean(), (a, b, flip) => {
        const value = auraAlpha(a, b);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
        expect(auraAlpha(-a, b)).toBe(value);
        expect(auraAlpha(a, -b)).toBe(value);
        expect(flip ? auraAlpha(1, a) : auraAlpha(a, -1)).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it('releases both canvases once, and a second dispose does nothing', () => {
    const { doc, canvases } = fakeDocument();
    const sprites = createMagicSprites(doc);
    const writesBefore = canvases.map((canvas) => canvas.widthWrites.length);
    sprites?.dispose();
    sprites?.dispose();
    canvases.forEach((canvas, index) => {
      expect(canvas.widthWrites.length - (writesBefore[index] ?? 0)).toBe(1);
      expect(canvas.width).toBe(0);
      expect(canvas.height).toBe(0);
    });
  });

  it('returns null and releases the canvases when no 2D context can be had', () => {
    const { doc, canvases } = fakeDocument(false);
    expect(createMagicSprites(doc)).toBeNull();
    for (const canvas of canvases) expect(canvas.width).toBe(0);
  });
});
