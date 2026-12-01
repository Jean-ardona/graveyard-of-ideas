import * as THREE from 'three';
import { hexToRgb } from '../ui/theme/colorMath';
import { TOKENS } from '../ui/theme/tokens';
import { PAGE_METRICS, textureSize } from './leafFaces';

/**
 * The paper of every book page: the Paper006 photo (ambientCG, CC0) washed to ivory, an aged rim and a
 * double-ruled ink frame with corner scrolls, drawn once on one canvas. The leaf textures draw it under the
 * text and the blank leaf material maps it, so a page looks the same at rest and while it turns.
 * Until the photo arrives (or when it cannot load) the same paper is drawn without it. Nothing runs per frame.
 */

export const BOOK_PAPER_URL = '/textures/paper/Paper006_1K-JPG_Color.jpg';

/** Look of the paper, in page-width units and alphas. */
export const BOOK_PAPER_LOOK = {
  /** Opacity of the ivory wash over the photo: the fibers show, the kraft brown does not. */
  wash: 0.72,
  /** Opacity of the aged rim at the very edge. */
  rimAlpha: 0.8,
  frameInset: 0.04,
  frameGap: 0.012,
  frameOuterWidth: 0.004,
  frameInnerWidth: 0.0016,
  frameAlpha: 0.62,
  /** Size of a corner scroll. */
  cornerSize: 0.075,
} as const;

let canvas: HTMLCanvasElement | null = null;
let attempted = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawPhoto(ctx: CanvasRenderingContext2D, photo: CanvasImageSource & { width: number; height: number }, w: number, h: number): void {
  // Cover the page with the square photo, centered, without stretching it.
  const scale = Math.max(w / photo.width, h / photo.height);
  const dw = photo.width * scale;
  const dh = photo.height * scale;
  ctx.drawImage(photo, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function drawRim(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const edge = TOKENS.color.bookPaperEdge;
  const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) / 2);
  gradient.addColorStop(0, rgba(edge, 0));
  gradient.addColorStop(1, rgba(edge, BOOK_PAPER_LOOK.rimAlpha));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

/** One corner scroll, drawn at the origin and pointing into the page (+x, +y). */
function drawCorner(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.beginPath();
  // A quarter curve tying the two inner rules together.
  ctx.moveTo(0, s);
  ctx.bezierCurveTo(0, s * 0.45, s * 0.45, 0, s, 0);
  // Two small curls running along each edge.
  ctx.moveTo(s, 0);
  ctx.bezierCurveTo(s * 1.25, s * 0.05, s * 1.3, s * 0.3, s * 1.1, s * 0.32);
  ctx.bezierCurveTo(s * 0.95, s * 0.33, s * 0.95, s * 0.18, s * 1.06, s * 0.17);
  ctx.moveTo(0, s);
  ctx.bezierCurveTo(s * 0.05, s * 1.25, s * 0.3, s * 1.3, s * 0.32, s * 1.1);
  ctx.bezierCurveTo(s * 0.33, s * 0.95, s * 0.18, s * 0.95, s * 0.17, s * 1.06);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s * 0.28, s * 0.28, s * 0.07, 0, Math.PI * 2);
  ctx.fill();
}

/** A small diamond with two short rules, in the middle of the top or bottom rule. */
function drawEdgeMark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.18);
  ctx.lineTo(x + s * 0.3, y);
  ctx.lineTo(x, y + s * 0.18);
  ctx.lineTo(x - s * 0.3, y);
  ctx.closePath();
  ctx.fill();
}

function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const look = BOOK_PAPER_LOOK;
  const ink = TOKENS.color.ink;
  ctx.strokeStyle = rgba(ink, look.frameAlpha);
  ctx.fillStyle = rgba(ink, look.frameAlpha);
  const outer = look.frameInset * w;
  const inner = (look.frameInset + look.frameGap) * w;
  ctx.lineWidth = look.frameOuterWidth * w;
  ctx.strokeRect(outer, outer, w - 2 * outer, h - 2 * outer);
  ctx.lineWidth = look.frameInnerWidth * w;
  ctx.strokeRect(inner, inner, w - 2 * inner, h - 2 * inner);
  const s = look.cornerSize * w;
  const corners: [number, number, number, number][] = [
    [inner, inner, 1, 1],
    [w - inner, inner, -1, 1],
    [inner, h - inner, 1, -1],
    [w - inner, h - inner, -1, -1],
  ];
  ctx.lineWidth = look.frameInnerWidth * w * 1.4;
  for (const [x, y, sx, sy] of corners) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    drawCorner(ctx, s);
    ctx.restore();
  }
  drawEdgeMark(ctx, w / 2, outer + (inner - outer) / 2, s);
  drawEdgeMark(ctx, w / 2, h - outer - (inner - outer) / 2, s);
}

type Photo = CanvasImageSource & { width: number; height: number };

/** The washed photo and the aged rim; the ruled frame only for a book page (HTML pages draw theirs in CSS). */
function paint(target: HTMLCanvasElement, photo: Photo | null, frame = true): boolean {
  const ctx = target.getContext('2d');
  if (ctx === null || ctx === undefined) return false;
  const { width: w, height: h } = target;
  ctx.globalAlpha = 1;
  if (photo !== null) {
    drawPhoto(ctx, photo, w, h);
    ctx.globalAlpha = BOOK_PAPER_LOOK.wash;
  }
  ctx.fillStyle = TOKENS.color.bookPaper;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  drawRim(ctx, w, h);
  if (frame) drawFrame(ctx, w, h);
  return true;
}

/** CSS variable that carries the frameless paper of the summoned pages (ritual, resurrection, risen). */
export const BOOK_PAPER_VARIABLE = '--book-paper-image';
const SHEET_SIZE = 512;
let sheetUrl: string | null = null;

/**
 * Once the photo has loaded, draws the paper without its frame on one square canvas and sets it as
 * `--book-paper-image`, so every summoned page is the same paper as the book. Until then (or without a
 * 2D context, an image or `toBlob`) the pages keep the flat `bookPaper` color. A second call does nothing.
 */
export function installBookPaperImage(doc: Document = document): void {
  if (sheetUrl !== null || typeof Image === 'undefined') return;
  sheetUrl = '';
  const image = new Image();
  image.decoding = 'async';
  image.onload = () => {
    const sheet = doc.createElement('canvas');
    sheet.width = SHEET_SIZE;
    sheet.height = SHEET_SIZE;
    try {
      if (!paint(sheet, image, false) || typeof sheet.toBlob !== 'function') return;
    } catch {
      return;
    }
    sheet.toBlob((blob) => {
      sheet.width = 0;
      sheet.height = 0;
      if (blob === null || sheetUrl !== '') return;
      sheetUrl = URL.createObjectURL(blob);
      doc.documentElement.style.setProperty(BOOK_PAPER_VARIABLE, `url("${sheetUrl}")`);
    }, 'image/jpeg', 0.9);
  };
  image.src = BOOK_PAPER_URL;
}

/** The paper canvas, drawn without the photo on first use. Null when no 2D context can be had. */
export function getBookPaper(): HTMLCanvasElement | null {
  if (canvas !== null || attempted || typeof document === 'undefined') return canvas;
  attempted = true;
  const { width, height } = textureSize(1, PAGE_METRICS.height);
  const made = document.createElement('canvas');
  made.width = width;
  made.height = height;
  try {
    if (paint(made, null)) canvas = made;
  } catch {
    canvas = null;
  }
  if (canvas === null) {
    made.width = 0;
    made.height = 0;
  }
  return canvas;
}

/** Calls `listener` once the photo has been drawn into the paper. */
export function subscribeBookPaper(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Loads the photo once and paints it into the paper. Always resolves, also when the image fails or no
 * canvas exists; the paper without the photo then stays.
 */
export function loadBookPaper(): Promise<void> {
  if (loading !== null) return loading;
  loading = new Promise<void>((resolve) => {
    const paper = getBookPaper();
    if (paper === null || typeof Image === 'undefined') {
      resolve();
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      try {
        if (paint(paper, image)) listeners.forEach((listener) => listener());
      } catch {
        // The paper without the photo stays.
      }
      resolve();
    };
    image.onerror = () => resolve();
    image.src = BOOK_PAPER_URL;
  });
  return loading;
}

/**
 * Maps the paper on a leaf material (front, back and edges of a blank leaf), with the same emissive
 * strength the textured fronts use. Returns a function that removes the texture again.
 */
export function attachBookPaper(material: THREE.MeshStandardMaterial): () => void {
  const paper = getBookPaper();
  if (paper === null) return () => undefined;
  const texture = new THREE.CanvasTexture(paper);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 1;
  const previous = { color: material.color.clone(), emissive: material.emissive.clone() };
  material.map = texture;
  material.emissiveMap = texture;
  material.color.set(0xffffff);
  material.emissive.set(0xffffff);
  material.needsUpdate = true;
  const stop = subscribeBookPaper(() => {
    texture.needsUpdate = true;
  });
  void loadBookPaper();
  return () => {
    stop();
    material.map = null;
    material.emissiveMap = null;
    material.color.copy(previous.color);
    material.emissive.copy(previous.emissive);
    material.needsUpdate = true;
    texture.dispose();
  };
}
