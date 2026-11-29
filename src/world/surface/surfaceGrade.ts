/**
 * Colour grading for photo textures, applied once to their pixels when they load. Pure: no React,
 * Three.js, DOM, store or timers. A photo carries its own colour and brightness (green grass, warm wood);
 * the grade takes away some or all of that colour and sets the average brightness, so the material colour
 * of the scene (the teal palette in `config.ts`) still decides the look. Work is done on linear light:
 * the bytes are sRGB, decoded, graded, and encoded back.
 */

export interface SurfaceGrade {
  /** Share of the photo's own colour kept, in [0, 1]: 0 is grey, 1 is the photo's colour. */
  readonly saturation: number;
  /** Average linear brightness after the grade, in [0, 1]. The material colour is multiplied by it. */
  readonly target: number;
  /** Contrast around the average, at least 0: 1 keeps it, above 1 deepens the detail. */
  readonly contrast: number;
}

/** The gain that brings the average to `target` is held to this range, so a near-black photo stays usable. */
export const MIN_GAIN = 0.2;
export const MAX_GAIN = 6;

const DECODE = new Float32Array(256);
for (let byte = 0; byte < 256; byte += 1) {
  const c = byte / 255;
  DECODE[byte] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

const ENCODE_STEPS = 4096;
const ENCODE = new Uint8Array(ENCODE_STEPS + 1);
for (let step = 0; step <= ENCODE_STEPS; step += 1) {
  const l = step / ENCODE_STEPS;
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  ENCODE[step] = Math.round(Math.min(1, Math.max(0, c)) * 255);
}

/** Linear light in [0, 1] of an sRGB byte. */
export function srgbToLinear(byte: number): number {
  return DECODE[Math.max(0, Math.min(255, Math.round(Number.isFinite(byte) ? byte : 0)))] as number;
}

/** The sRGB byte of linear light (clamped to [0, 1]; a bad number counts as 0). */
export function linearToSrgb(linear: number): number {
  const l = Number.isFinite(linear) ? Math.min(1, Math.max(0, linear)) : 0;
  return ENCODE[Math.round(l * ENCODE_STEPS)] as number;
}

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Average linear luminance of RGBA pixels, alpha ignored. 0 for no pixels. */
export function meanLuminance(pixels: ArrayLike<number>): number {
  const count = Math.floor(pixels.length / 4);
  if (count === 0) return 0;
  let sum = 0;
  for (let index = 0; index < count; index += 1) {
    sum += luminance(srgbToLinear(pixels[index * 4] as number), srgbToLinear(pixels[index * 4 + 1] as number), srgbToLinear(pixels[index * 4 + 2] as number));
  }
  return sum / count;
}

/**
 * Grades RGBA sRGB pixels in place: keeps `saturation` of their colour, sets their average linear
 * brightness to `target` (with the gain held to [`MIN_GAIN`, `MAX_GAIN`]) and scales the contrast around
 * it. Alpha is untouched. Every output byte is an integer in [0, 255]. Bad grade numbers are clamped:
 * saturation and target to [0, 1], contrast to [0, 4].
 */
export function gradePixels(pixels: Uint8ClampedArray | Uint8Array, grade: SurfaceGrade): void {
  const saturation = clamp01(Number.isFinite(grade.saturation) ? grade.saturation : 0);
  const target = clamp01(Number.isFinite(grade.target) ? grade.target : 0.8);
  const contrast = Math.min(4, Math.max(0, Number.isFinite(grade.contrast) ? grade.contrast : 1));
  const mean = meanLuminance(pixels);
  const gain = mean > 0 ? Math.min(MAX_GAIN, Math.max(MIN_GAIN, target / mean)) : 1;
  const count = Math.floor(pixels.length / 4);
  for (let index = 0; index < count; index += 1) {
    const at = index * 4;
    const r = srgbToLinear(pixels[at] as number);
    const g = srgbToLinear(pixels[at + 1] as number);
    const b = srgbToLinear(pixels[at + 2] as number);
    const l = luminance(r, g, b);
    const channels = [r, g, b];
    for (let channel = 0; channel < 3; channel += 1) {
      const kept = l + saturation * ((channels[channel] as number) - l);
      pixels[at + channel] = linearToSrgb(target + (kept * gain - target) * contrast);
    }
  }
}
