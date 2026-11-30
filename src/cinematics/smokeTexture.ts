import { mulberry32 } from '../world/atmosphere/rng';
import { fbm, fractal } from '../world/surface/surfacePixels';
/**
 * The cloud of one smoke puff, as pixels. Pure: no React, Three.js, DOM, store or timers. The same size
 * always gives the same pixels. The value is highest in the middle and falls to 0 before the edge, broken
 * up by fractal noise so the outline is ragged and the inside is mottled like real smoke.
 */
const MIN_SIZE = 8;
const MAX_SIZE = 512;
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = x <= edge0 ? 0 : x >= edge1 ? 1 : (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}
/** RGBA pixels (`size` by `size`; the cloud value in red, green and blue, 255 alpha), peak value 255. */
export function smokePixels(size: number): Uint8Array {
  const n = Number.isFinite(size) ? Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.floor(size))) : MIN_SIZE;
  const noise = fractal(4, 4, 4, mulberry32(0x5e0c));
  const values = new Float32Array(n * n);
  let peak = 0;
  for (let y = 0; y < n; y += 1) {
    const v = (y + 0.5) / n;
    for (let x = 0; x < n; x += 1) {
      const u = (x + 0.5) / n;
      const distance = Math.hypot((u - 0.5) / 0.5, (v - 0.5) / 0.5);
      const body = 1 - smoothstep(0.2, 1, distance);
      const value = Math.max(0, body * (0.25 + 0.95 * fbm(noise, u, v)) - 0.12);
      values[y * n + x] = value;
      peak = Math.max(peak, value);
    }
  }
  const pixels = new Uint8Array(n * n * 4);
  for (let index = 0; index < values.length; index += 1) {
    const level = peak > 0 ? Math.round(((values[index] as number) / peak) * 255) : 0;
    pixels[index * 4] = level;
    pixels[index * 4 + 1] = level;
    pixels[index * 4 + 2] = level;
    pixels[index * 4 + 3] = 255;
  }
  return pixels;
}
