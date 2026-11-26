/**
 * The drawing plan of the aged paper: data only. Pure: no React, DOM or timers, no `Math.random`.
 * Ops use unit-square coordinates and token names, never color literals. The adapter `paperTexture.ts` draws them once.
 * Only `parchment` and `parchmentAged` paint the text-safe rectangle; only the thin rim band reaches `parchmentEdge`.
 */
import { mulberry32 } from '../../world/atmosphere/rng';
export type PaperTone = 'parchment' | 'parchmentAged' | 'parchmentEdge';
export type PaperOp =
  | { readonly kind: 'fill'; readonly color: PaperTone }
  /** A short line, `width` and every coordinate as a fraction of the paper width. */
  | {
      readonly kind: 'fiber';
      readonly color: PaperTone;
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly width: number;
      readonly alpha: number;
    }
  /** A soft stain: the adapter draws `STAIN_RINGS` nested discs that add up to `alpha` at the centre. */
  | { readonly kind: 'stain'; readonly color: PaperTone; readonly x: number; readonly y: number; readonly radius: number; readonly alpha: number }
  /** One ring of the rim band, `inset` from the border and `width` thick. */
  | { readonly kind: 'rim'; readonly color: PaperTone; readonly inset: number; readonly width: number; readonly alpha: number }
  /** A horizontal crease at `y`: a dark line and a light line just below it. */
  | {
      readonly kind: 'fold';
      readonly y: number;
      readonly dark: PaperTone;
      readonly light: PaperTone;
      readonly width: number;
      readonly darkAlpha: number;
      readonly lightAlpha: number;
    };
export interface UnitRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface PaperPlan {
  readonly ops: readonly PaperOp[];
  /** The area where page text sits. No op that touches it is darker than `parchmentAged`. */
  readonly textSafe: UnitRect;
}
export const STAIN_MAX_ALPHA = 0.18;
export const STAIN_RINGS = 4;
export const FIBER_COUNT = 200;
export const RIM_RINGS = 4;
export const RIM_THICKNESS = 0.04;
export const FOLD_Y = 1 / 3;
export const TEXT_SAFE: UnitRect = { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };
/** Darkness order, lightest first. */
export const TONE_ORDER: readonly PaperTone[] = ['parchment', 'parchmentAged', 'parchmentEdge'];
const STAIN_MIN = 4;
const STAIN_SPAN = 3;
/** Bounding box of an op in the unit square, for the text-safe test. */
export function opBounds(op: PaperOp): UnitRect {
  switch (op.kind) {
    case 'fill':
      return { x: 0, y: 0, w: 1, h: 1 };
    case 'fiber': {
      const half = op.width / 2;
      const x = Math.min(op.x1, op.x2) - half;
      const y = Math.min(op.y1, op.y2) - half;
      return { x, y, w: Math.max(op.x1, op.x2) + half - x, h: Math.max(op.y1, op.y2) + half - y };
    }
    case 'stain':
      return { x: op.x - op.radius, y: op.y - op.radius, w: op.radius * 2, h: op.radius * 2 };
    case 'rim':
      // The ring is a frame: its outer edge is the border and its inner edge is `inset + width` inside.
      return { x: 0, y: 0, w: 1, h: 1 };
    case 'fold':
      return { x: 0, y: op.y - op.width, w: 1, h: op.width * 3 };
  }
}
/** True when an op paints any pixel inside the rectangle. A rim ring paints only the frame, not the inside. */
export function opTouches(op: PaperOp, rect: UnitRect): boolean {
  if (op.kind === 'rim') {
    const reach = op.inset + op.width;
    return reach > rect.x || reach > rect.y || 1 - reach < rect.x + rect.w || 1 - reach < rect.y + rect.h;
  }
  const box = opBounds(op);
  return box.x < rect.x + rect.w && box.x + box.w > rect.x && box.y < rect.y + rect.h && box.y + box.h > rect.y;
}
function range(next: () => number, min: number, max: number): number {
  return min + next() * (max - min);
}
/** The same seed always gives the same plan. NaN and infinities count as 0. */
export function paperPlan(seed: number): PaperPlan {
  const next = mulberry32(Number.isFinite(seed) ? Math.trunc(seed) : 0);
  const ops: PaperOp[] = [{ kind: 'fill', color: 'parchment' }];
  const stains = STAIN_MIN + Math.floor(next() * STAIN_SPAN);
  for (let i = 0; i < stains; i += 1) {
    ops.push({
      kind: 'stain',
      color: 'parchmentAged',
      x: range(next, 0.1, 0.9),
      y: range(next, 0.1, 0.9),
      radius: range(next, 0.08, 0.22),
      alpha: range(next, 0.08, STAIN_MAX_ALPHA),
    });
  }
  for (let i = 0; i < FIBER_COUNT; i += 1) {
    const x1 = next();
    const y1 = next();
    const length = range(next, 0.015, 0.06);
    const angle = next() * Math.PI;
    ops.push({
      kind: 'fiber',
      color: next() < 0.5 ? 'parchment' : 'parchmentAged',
      x1,
      y1,
      x2: x1 + Math.cos(angle) * length,
      y2: y1 + Math.sin(angle) * length,
      width: range(next, 0.001, 0.003),
      alpha: range(next, 0.15, 0.5),
    });
  }
  for (let ring = 0; ring < RIM_RINGS; ring += 1) {
    const width = RIM_THICKNESS / RIM_RINGS;
    ops.push({ kind: 'rim', color: 'parchmentEdge', inset: ring * width, width, alpha: 0.9 * (1 - ring / RIM_RINGS) });
  }
  ops.push({ kind: 'fold', y: FOLD_Y, dark: 'parchmentAged', light: 'parchment', width: 0.004, darkAlpha: 0.5, lightAlpha: 0.7 });
  return { ops, textSafe: TEXT_SAFE };
}
