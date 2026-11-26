import { hexToRgb } from '../theme/colorMath';
import { TOKENS } from '../theme/tokens';
import { AURA_TOKEN, MAGIC_COLORS } from './magicColors';
import { STREAM_LOOK } from './summonTimings';

/**
 * The sprites of the page streams, drawn once per session and released with it: one sheet with a 16 by 16 px
 * cell for every color and size class (dust, medium dot, soft point), and one 128 by 128 px aura sprite (a soft
 * glow hugging a rounded outline of the page, fading to exactly nothing before the sprite border, so no straight
 * edge or square corner ever shows). Canvas adapter: never called per frame.
 */
export const MAGIC_CELL = 16;
export const AURA_SIZE = 128;
/** Corner radius of the lit outline, and how far the glow reaches inside it, in half-sprite units. */
export const AURA_CORNER = 0.12;
export const AURA_INNER = 0.12;
/** Share of the gap between the page edge and the sprite border that the glow reaches outward. */
export const AURA_REACH = 0.9;
const SIZE_CLASSES = 3;

export interface AlphaStop {
  readonly offset: number;
  readonly alpha: number;
}

/** Radial falloff of a cell per size class: dust is nearly solid, soft points are faint and wide. */
export const CELL_STOPS: readonly (readonly AlphaStop[])[] = Object.freeze([
  Object.freeze([
    { offset: 0, alpha: 1 },
    { offset: 0.55, alpha: 0.9 },
    { offset: 1, alpha: 0 },
  ]),
  Object.freeze([
    { offset: 0, alpha: 1 },
    { offset: 0.45, alpha: 0.6 },
    { offset: 1, alpha: 0 },
  ]),
  Object.freeze([
    { offset: 0, alpha: 0.85 },
    { offset: 0.4, alpha: 0.35 },
    { offset: 1, alpha: 0 },
  ]),
]);

/** The hex colors of the cells, in cell order (`colorIndex * 3 + sizeClass`), and of the aura. */
export const CELL_COLORS: readonly string[] = Object.freeze(
  MAGIC_COLORS.flatMap((entry) => Array.from({ length: SIZE_CLASSES }, () => TOKENS.color[entry.token])),
);
export const AURA_COLOR: string = TOKENS.color[AURA_TOKEN];

export interface MagicSprites {
  /** The sheet: cells side by side, `MAGIC_CELL` px wide each. */
  readonly sheet: HTMLCanvasElement;
  readonly aura: HTMLCanvasElement;
  /** Pixels from the left of the sheet to the cell of `variant`. */
  cellX(variant: number): number;
  /** Drops the pixels of both canvases. A second call does nothing. */
  dispose(): void;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawCell(context: CanvasRenderingContext2D, cell: number): void {
  const half = MAGIC_CELL / 2;
  const left = cell * MAGIC_CELL;
  const color = CELL_COLORS[cell] ?? AURA_COLOR;
  const gradient = context.createRadialGradient(left + half, half, 0, left + half, half, half);
  for (const stop of CELL_STOPS[cell % SIZE_CLASSES] ?? []) gradient.addColorStop(stop.offset, rgba(color, stop.alpha));
  context.fillStyle = gradient;
  context.fillRect(left, 0, MAGIC_CELL, MAGIC_CELL);
}

/**
 * Opacity of the aura at a sprite point, `x` and `y` in [-1, 1] from the center. It is 1 on a rounded outline of the
 * page (the page edge sits at `1 / auraScale`), falls smoothly inward and outward, and is exactly 0 well before the
 * sprite border, so the stretched sprite never shows a straight edge. Non-finite input counts as outside.
 */
export function auraAlpha(x: number, y: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const edge = 1 / STREAM_LOOK.auraScale;
  const core = edge - AURA_CORNER;
  const dx = Math.max(Math.abs(x) - core, 0);
  const dy = Math.max(Math.abs(y) - core, 0);
  const distance = Math.hypot(dx, dy) - AURA_CORNER;
  const t = distance >= 0 ? distance / ((1 - edge) * AURA_REACH) : -distance / AURA_INNER;
  if (t >= 1) return 0;
  const f = 1 - t;
  return f * f * (3 - 2 * f);
}

function drawAura(context: CanvasRenderingContext2D): void {
  const image = context.createImageData(AURA_SIZE, AURA_SIZE);
  const [r, g, b] = hexToRgb(AURA_COLOR);
  const half = AURA_SIZE / 2;
  for (let row = 0; row < AURA_SIZE; row++) {
    for (let col = 0; col < AURA_SIZE; col++) {
      const i = (row * AURA_SIZE + col) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.round(255 * auraAlpha((col + 0.5 - half) / half, (row + 0.5 - half) / half));
    }
  }
  context.putImageData(image, 0, 0);
}

function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Draws both sprites, or returns null when no canvas or 2D context can be had. */
export function createMagicSprites(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): MagicSprites | null {
  if (doc === undefined) return null;
  const sheet = doc.createElement('canvas');
  const aura = doc.createElement('canvas');
  sheet.width = MAGIC_CELL * CELL_COLORS.length;
  sheet.height = MAGIC_CELL;
  aura.width = AURA_SIZE;
  aura.height = AURA_SIZE;
  const sheetContext = sheet.getContext('2d');
  const auraContext = aura.getContext('2d');
  if (!sheetContext || !auraContext) {
    release(sheet);
    release(aura);
    return null;
  }
  for (let cell = 0; cell < CELL_COLORS.length; cell++) drawCell(sheetContext, cell);
  drawAura(auraContext);
  let released = false;
  return {
    sheet,
    aura,
    cellX: (variant) => variant * MAGIC_CELL,
    dispose: () => {
      if (released) return;
      released = true;
      release(sheet);
      release(aura);
    },
  };
}
