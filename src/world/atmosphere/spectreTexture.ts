import { mulberry32 } from './rng';
import { fbm, fractal } from '../surface/surfacePixels';
/**
 * The picture of one distant spectre: a tall, ragged wisp of black smoke, narrower at the top and
 * tattered and faint at the bottom. Pure: no React, Three.js, DOM, store or timers. The same size gives
 * the same pixels. The cloud value is in the alpha channel (the sprite's color makes it black).
 */
const MIN_SIDE = 8;
const MAX_SIDE = 256;
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = x <= edge0 ? 0 : x >= edge1 ? 1 : (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}
function side(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.floor(value))) : fallback;
}
/** RGBA pixels, row 0 at the bottom: white in color, the cloud in alpha, peak alpha 255. */
export function spectrePixels(width: number, height: number): Uint8Array {
  const w = side(width, MIN_SIDE);
  const h = side(height, MIN_SIDE);
  const noise = fractal(3, 5, 4, mulberry32(0x59ec));
  const values = new Float32Array(w * h);
  let peak = 0;
  for (let y = 0; y < h; y += 1) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x += 1) {
      const u = (x + 0.5) / w;
      // Half-width of the wisp at this height: wide at the bottom, narrow at the top.
      const half = 0.14 + 0.3 * (1 - v);
      const across = Math.abs(u - 0.5) / half;
      const body = (1 - smoothstep(0.2, 1, across)) * smoothstep(0, 0.3, 1 - v) * (1 - smoothstep(0.75, 1, v));
      const value = body * (0.3 + 0.7 * fbm(noise, u, v)) * (0.35 + 0.65 * smoothstep(0, 0.35, v));
      values[y * w + x] = value;
      peak = Math.max(peak, value);
    }
  }
  const pixels = new Uint8Array(w * h * 4);
  for (let index = 0; index < values.length; index += 1) {
    pixels[index * 4] = 255;
    pixels[index * 4 + 1] = 255;
    pixels[index * 4 + 2] = 255;
    pixels[index * 4 + 3] = peak > 0 ? Math.round(((values[index] as number) / peak) * 255) : 0;
  }
  return pixels;
}
