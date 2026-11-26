import { TOKENS } from '../theme/tokens';
import { paperPlan, STAIN_RINGS } from './paperPlan';
import type { PaperOp } from './paperPlan';
/**
 * Canvas adapter of the aged paper: draws the plan of `paperPlan` once on one canvas, shared by every page
 * (as one blob URL in the `--paper-image` variable) and by every leaf of the 3D book (as the canvas itself).
 * Nothing here runs per frame. Without a 2D context or without `toBlob` the flat `parchment` fill stays, silently.
 */
export const PAPER_SIZE = 512;
export const PAPER_SEED = 1707;
export const PAPER_VARIABLE = '--paper-image';
let canvas: HTMLCanvasElement | null = null;
let attempted = false;
let installed = false;
let blobUrl: string | null = null;
let installedOn: Document | null = null;
function drawOp(ctx: CanvasRenderingContext2D, op: PaperOp): void {
  const size = PAPER_SIZE;
  switch (op.kind) {
    case 'fill':
      ctx.globalAlpha = 1;
      ctx.fillStyle = TOKENS.color[op.color];
      ctx.fillRect(0, 0, size, size);
      return;
    case 'fiber':
      ctx.globalAlpha = op.alpha;
      ctx.strokeStyle = TOKENS.color[op.color];
      ctx.lineWidth = Math.max(1, op.width * size);
      ctx.beginPath();
      ctx.moveTo(op.x1 * size, op.y1 * size);
      ctx.lineTo(op.x2 * size, op.y2 * size);
      ctx.stroke();
      return;
    case 'stain':
      ctx.globalAlpha = op.alpha / STAIN_RINGS;
      ctx.fillStyle = TOKENS.color[op.color];
      for (let ring = 0; ring < STAIN_RINGS; ring += 1) {
        ctx.beginPath();
        ctx.arc(op.x * size, op.y * size, op.radius * size * (1 - ring / STAIN_RINGS), 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    case 'rim': {
      const middle = (op.inset + op.width / 2) * size;
      ctx.globalAlpha = op.alpha;
      ctx.strokeStyle = TOKENS.color[op.color];
      ctx.lineWidth = op.width * size;
      ctx.strokeRect(middle, middle, size - middle * 2, size - middle * 2);
      return;
    }
    case 'fold': {
      const y = op.y * size;
      const line = Math.max(1, op.width * size);
      ctx.lineWidth = line;
      ctx.globalAlpha = op.darkAlpha;
      ctx.strokeStyle = TOKENS.color[op.dark];
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      ctx.globalAlpha = op.lightAlpha;
      ctx.strokeStyle = TOKENS.color[op.light];
      ctx.beginPath();
      ctx.moveTo(0, y + line);
      ctx.lineTo(size, y + line);
      ctx.stroke();
      return;
    }
  }
}
function release(): void {
  if (canvas !== null) {
    canvas.width = 0;
    canvas.height = 0;
  }
  canvas = null;
}
function drawPaper(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const made = document.createElement('canvas');
  made.width = PAPER_SIZE;
  made.height = PAPER_SIZE;
  try {
    const ctx = made.getContext('2d');
    if (ctx === null || ctx === undefined) return null;
    for (const op of paperPlan(PAPER_SEED).ops) drawOp(ctx, op);
    ctx.globalAlpha = 1;
  } catch {
    made.width = 0;
    made.height = 0;
    return null;
  }
  return made;
}
/** The one paper canvas, drawn on first use. Null when no 2D context can be had. */
export function getPaperCanvas(): HTMLCanvasElement | null {
  if (canvas === null && !attempted) {
    attempted = true;
    canvas = drawPaper();
  }
  return canvas;
}
/** Draws the paper and sets `--paper-image` once. A second call does nothing. */
export function installPaper(doc: Document = document): void {
  if (installed) return;
  installed = true;
  installedOn = doc;
  const paper = getPaperCanvas();
  if (paper === null || typeof paper.toBlob !== 'function') return;
  paper.toBlob((blob) => {
    // The blob arrives later: if the paper was disposed meanwhile, no URL is made.
    if (!installed || blob === null || blobUrl !== null) return;
    blobUrl = URL.createObjectURL(blob);
    doc.documentElement.style.setProperty(PAPER_VARIABLE, `url("${blobUrl}")`);
  }, 'image/png');
}
/** Revokes the blob URL and drops the canvas. A second call does nothing. */
export function disposePaper(): void {
  if (!installed && !attempted && canvas === null && blobUrl === null) return;
  installed = false;
  attempted = false;
  if (blobUrl !== null) {
    URL.revokeObjectURL(blobUrl);
    blobUrl = null;
    installedOn?.documentElement.style.removeProperty(PAPER_VARIABLE);
  }
  installedOn = null;
  release();
}
