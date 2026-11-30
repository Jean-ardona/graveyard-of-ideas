/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { seedDemoProjects } from '../domain';
import { emptyData } from '../store/persistence';
import { hashId, sigilFor } from '../book/sigil';
import type { SigilSpec } from '../book/sigil';

const SOURCE = Object.values(
  import.meta.glob<string>('../book/sigil.ts', { query: '?raw', import: 'default', eager: true }),
)[0] as string;

const projectId = fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom('', '墓', 'идея-🕯', 'a'));
const TOLERANCE = 1e-9;

function distance(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function rotate(point: readonly [number, number], angle: number): [number, number] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [point[0] * cos - point[1] * sin, point[0] * sin + point[1] * cos];
}

function isBounded(spec: SigilSpec): boolean {
  return spec.strokes.every((stroke) =>
    stroke.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.hypot(x, y) <= 1),
  );
}

function isSymmetric(spec: SigilSpec): boolean {
  const turn = (Math.PI * 2) / spec.fold;
  const motif = spec.strokes.slice(1, 1 + spec.motifStrokes);
  return motif.every((stroke, index) => {
    const block = Math.floor(index / spec.fold) * spec.fold;
    const next = motif[block + ((index - block + 1) % spec.fold)];
    return (
      next !== undefined &&
      next.kind === stroke.kind &&
      next.points.length === stroke.points.length &&
      stroke.points.every((point, i) => distance(rotate(point, turn), next.points[i] as [number, number]) < TOLERANCE)
    );
  });
}

describe('sigil', () => {
  // Feature: graveyard-core, Property 67: The sigil is deterministic, bounded and symmetric
  it('is deterministic, bounded and symmetric for any id', () => {
    fc.assert(
      fc.property(projectId, (id) => {
        const spec = sigilFor(id);
        expect(sigilFor(id)).toEqual(spec);
        expect(spec.strokes.length).toBeGreaterThanOrEqual(6);
        expect(spec.strokes.length).toBeLessThanOrEqual(14);
        expect(Number.isInteger(spec.fold) && spec.fold >= 3 && spec.fold <= 8).toBe(true);
        expect(spec.strokes.length).toBeGreaterThan(1 + spec.motifStrokes);
        expect(isBounded(spec)).toBe(true);
        expect(isSymmetric(spec)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  it('starts with one outer ring', () => {
    const ring = sigilFor('ring').strokes[0];
    expect(ring?.kind).toBe('arc');
  });

  it('hashes with FNV-1a 32 bit', () => {
    expect(hashId('')).toBe(0x811c9dc5);
    expect(hashId('a')).toBe(0xe40c292c);
    expect(hashId('foobar')).toBe(0xbf9cf968);
  });

  it('gives the three seeded demo projects three different keys', () => {
    const ids = seedDemoProjects(emptyData(), '2026-11-01T00:00:00.000Z').projects.map((project) => project.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids.map((id) => sigilFor(id).key)).size).toBe(3);
  });

  it('imports no React, Three.js, DOM or timers', () => {
    const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/from\s+['"](react|react-dom|three|@react-three\/[^'"]*)['"]|from\s+['"]three\//);
    expect(code).not.toMatch(
      /\b(window|document|navigator|localStorage|setTimeout|setInterval|requestAnimationFrame|performance|HTMLElement|addEventListener)\b/,
    );
  });
});
