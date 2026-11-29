import { mulberry32 } from '../../world/atmosphere/rng';

/**
 * The ambient sounds, generated as plain sample arrays. Pure: no React, Three.js, DOM, store or timers.
 * Every sound is made from filtered noise and a few envelopes, from a fixed seed, so the same spec and
 * sample rate always give the same samples, and every sample is finite and within [-1, 1]. The wind is
 * built to loop without a click. The adapter copies the samples into audio buffers.
 */

export type SynthKind = 'wind' | 'crackle' | 'pageTurn' | 'thunder' | 'whisper';

export interface SynthSpec {
  readonly kind: SynthKind;
  /** Chooses a variation of the same kind (another seed and shape). */
  readonly variant: number;
  readonly seconds: number;
}

const TWO_PI = Math.PI * 2;
/** Sample rates a sound can be built at; anything outside is clamped. */
export const MIN_RATE = 8000;
export const MAX_RATE = 192000;
const DEFAULT_RATE = 44100;

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** The sample rate a sound is actually built at: 44100 for a bad number, otherwise clamped to [8000, 192000]. */
export function effectiveRate(sampleRate: number): number {
  return Math.min(MAX_RATE, Math.max(MIN_RATE, finiteOr(sampleRate, DEFAULT_RATE)));
}

/** Number of samples for a length in seconds, at least 1. */
export function sampleCount(seconds: number, rate: number): number {
  return Math.max(1, Math.round(Math.max(0, finiteOr(seconds, 1)) * rate));
}

function whiteNoise(length: number, random: () => number): Float32Array {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) out[index] = random() * 2 - 1;
  return out;
}

function limitCutoff(cutoff: number, rate: number): number {
  return Math.max(10, Math.min(cutoff, rate * 0.45));
}

/** One-pole low-pass, in place. */
function lowpass(data: Float32Array, cutoff: number, rate: number): void {
  const coefficient = 1 - Math.exp((-TWO_PI * limitCutoff(cutoff, rate)) / rate);
  let state = 0;
  for (let index = 0; index < data.length; index += 1) {
    state += coefficient * ((data[index] as number) - state);
    data[index] = state;
  }
}

/** One-pole high-pass, in place. */
function highpass(data: Float32Array, cutoff: number, rate: number): void {
  const coefficient = 1 - Math.exp((-TWO_PI * limitCutoff(cutoff, rate)) / rate);
  let state = 0;
  for (let index = 0; index < data.length; index += 1) {
    const sample = data[index] as number;
    state += coefficient * (sample - state);
    data[index] = sample - state;
  }
}

/** Band-pass biquad (constant peak gain), in place. */
function bandpass(data: Float32Array, frequency: number, quality: number, rate: number): void {
  const omega = (TWO_PI * limitCutoff(frequency, rate)) / rate;
  const alpha = Math.sin(omega) / (2 * Math.max(0.1, quality));
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(omega)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let index = 0; index < data.length; index += 1) {
    const x0 = data[index] as number;
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    data[index] = y0;
  }
}

/** Scales the data so that its largest sample is `peak`. Silence stays silent. */
function normalize(data: Float32Array, peak: number): void {
  let largest = 0;
  for (let index = 0; index < data.length; index += 1) largest = Math.max(largest, Math.abs(data[index] as number));
  if (!(largest > 0)) return;
  const scale = peak / largest;
  for (let index = 0; index < data.length; index += 1) data[index] = (data[index] as number) * scale;
}

/** Linear fade in over `fadeIn` seconds and fade out over `fadeOut` seconds, in place. */
function fadeEdges(data: Float32Array, fadeIn: number, fadeOut: number, rate: number): void {
  const inSamples = Math.min(Math.round(fadeIn * rate), data.length);
  const outSamples = Math.min(Math.round(fadeOut * rate), data.length);
  for (let index = 0; index < inSamples; index += 1) data[index] = (data[index] as number) * (index / inSamples);
  for (let index = 0; index < outSamples; index += 1) {
    const at = data.length - 1 - index;
    data[at] = (data[at] as number) * (index / outSamples);
  }
}

/**
 * Wind: low rumble and a mid hush, swelling and fading slowly. The swells repeat a whole number of times
 * over the loop, and the end is cross-faded into the start, so the loop has no seam.
 */
function synthWind(spec: SynthSpec, rate: number): Float32Array {
  const random = mulberry32(0x57a1 + Math.floor(spec.variant) * 7919);
  const length = sampleCount(spec.seconds, rate);
  const fade = Math.min(Math.floor(length / 3), Math.round(1.5 * rate));
  const total = length + fade;
  const low = whiteNoise(total, random);
  lowpass(low, 260, rate);
  lowpass(low, 260, rate);
  normalize(low, 1);
  const mid = whiteNoise(total, random);
  bandpass(mid, 650, 0.8, rate);
  normalize(mid, 1);
  const phaseA = random() * TWO_PI;
  const phaseB = random() * TWO_PI;
  const mixed = new Float32Array(total);
  for (let index = 0; index < total; index += 1) {
    const cycle = (index % length) / length;
    const swell = 0.62 + 0.22 * Math.sin(TWO_PI * 3 * cycle + phaseA) + 0.16 * Math.sin(TWO_PI * 7 * cycle + phaseB);
    mixed[index] = ((low[index] as number) * 0.8 + (mid[index] as number) * 0.35) * swell;
  }
  normalize(mixed, 0.9);
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    if (index < fade) {
      const weight = index / fade;
      out[index] = (mixed[index] as number) * weight + (mixed[length + index] as number) * (1 - weight);
    } else {
      out[index] = mixed[index] as number;
    }
  }
  return out;
}

/** One pop of the crackle: a very short burst of noise that dies away at once. */
function addPop(out: Float32Array, start: number, random: () => number, rate: number): void {
  if (start < 0 || start >= out.length) return;
  const amplitude = 0.25 + 0.75 * random() * random();
  const tau = (0.0006 + random() * 0.0022) * rate;
  const length = Math.min(out.length - start, Math.ceil(tau * 6));
  for (let index = 0; index < length; index += 1) {
    out[start + index] = (out[start + index] as number) + (random() * 2 - 1) * amplitude * Math.exp(-index / tau);
  }
}

/** Crackle: sparse pops, some in small bursts, fading in and out. */
function synthCrackle(spec: SynthSpec, rate: number): Float32Array {
  const random = mulberry32(0xc4acc1e + Math.floor(spec.variant) * 104729);
  const length = sampleCount(spec.seconds, rate);
  const seconds = length / rate;
  const out = new Float32Array(length);
  let time = random() * 0.1;
  while (time < seconds) {
    const pops = random() < 0.25 ? 2 + Math.floor(random() * 3) : 1;
    let at = time;
    for (let pop = 0; pop < pops; pop += 1) {
      addPop(out, Math.round(at * rate), random, rate);
      at += 0.004 + random() * 0.03;
    }
    time += -Math.log(1 - random()) / 9;
  }
  highpass(out, 1200, rate);
  fadeEdges(out, 0.2, Math.min(0.9, seconds / 2), rate);
  normalize(out, 0.9);
  return out;
}

/** Page turn: a short, soft rustle of high-passed noise. */
function synthPageTurn(spec: SynthSpec, rate: number): Float32Array {
  const random = mulberry32(0x9a6e + Math.floor(spec.variant) * 6151);
  const length = sampleCount(spec.seconds, rate);
  const out = whiteNoise(length, random);
  highpass(out, 700, rate);
  lowpass(out, 5500, rate);
  const phase = random() * TWO_PI;
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    const envelope = (1 - Math.exp(-time / 0.01)) * Math.exp(-time / 0.11);
    const rustle = 0.55 + 0.45 * Math.sin(TWO_PI * 18 * time + phase) ** 2;
    out[index] = (out[index] as number) * envelope * rustle;
  }
  fadeEdges(out, 0, 0.025, rate);
  normalize(out, 0.8);
  return out;
}

/** Thunder: a hard crack, then a low rumble that rolls on in several slowly dying waves. */
function synthThunder(spec: SynthSpec, rate: number): Float32Array {
  const variant = Math.floor(spec.variant);
  const random = mulberry32(0x7b0d + variant * 31337);
  const length = sampleCount(spec.seconds, rate);
  const seconds = length / rate;
  const rumble = whiteNoise(length, random);
  lowpass(rumble, 110, rate);
  lowpass(rumble, 110, rate);
  normalize(rumble, 1);
  const crack = whiteNoise(length, random);
  highpass(crack, 350, rate);
  lowpass(crack, 2200, rate);
  normalize(crack, 0.5);
  const waves: Array<{ at: number; amplitude: number; tau: number }> = [{ at: 0, amplitude: 1, tau: 1.4 }];
  let at = 0.4;
  let amplitude = 1;
  for (let wave = 0; wave < 3 + (variant % 3); wave += 1) {
    amplitude *= 0.55 + random() * 0.25;
    waves.push({ at, amplitude, tau: 0.9 + random() * 0.7 });
    at += 0.6 + random() * 0.9;
  }
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    let envelope = 0;
    for (const wave of waves) {
      if (time >= wave.at) {
        const since = time - wave.at;
        envelope += wave.amplitude * (1 - Math.exp(-since / 0.09)) * Math.exp(-since / wave.tau);
      }
    }
    const crackEnvelope = time < 0.6 ? 0.9 * Math.exp(-time / 0.05) * (1 - Math.exp(-time / 0.002)) : 0;
    out[index] = (rumble[index] as number) * Math.min(1, envelope) + (crack[index] as number) * crackEnvelope;
  }
  fadeEdges(out, 0, Math.min(0.4, seconds / 2), rate);
  normalize(out, 0.9);
  return out;
}

/** Whisper: breathy noise shaped by a few formants and a handful of soft syllables. */
function synthWhisper(spec: SynthSpec, rate: number): Float32Array {
  const variant = Math.floor(spec.variant);
  const random = mulberry32(0x3b15 + variant * 52361);
  const length = sampleCount(spec.seconds, rate);
  const seconds = length / rate;
  const source = whiteNoise(length, random);
  const formants: ReadonlyArray<readonly [number, number, number]> = [
    [2300, 4, 1],
    [3700, 5, 0.8],
    [1000, 2, 0.5],
  ];
  const mixed = new Float32Array(length);
  for (const [frequency, quality, weight] of formants) {
    const band = source.slice();
    bandpass(band, frequency, quality, rate);
    normalize(band, 1);
    for (let index = 0; index < length; index += 1) mixed[index] = (mixed[index] as number) + (band[index] as number) * weight;
  }
  const syllables = 5 + (variant % 3);
  const spans: Array<{ center: number; width: number }> = [];
  for (let syllable = 0; syllable < syllables; syllable += 1) {
    const slot = Math.max(0.1, seconds - 0.7) / syllables;
    spans.push({ center: 0.3 + (syllable + random() * 0.6) * slot, width: 0.14 + random() * 0.22 });
  }
  for (let index = 0; index < length; index += 1) {
    const time = index / rate;
    let envelope = 0;
    for (const span of spans) {
      const x = (time - span.center) / span.width;
      if (x > -1 && x < 1) envelope += 0.5 * (1 + Math.cos(Math.PI * x));
    }
    mixed[index] = (mixed[index] as number) * Math.min(1, envelope) * (0.85 + 0.15 * Math.sin(TWO_PI * 5 * time));
  }
  fadeEdges(mixed, 0.25, 0.25, rate);
  normalize(mixed, 0.8);
  return mixed;
}

/**
 * The samples of a sound at a sample rate: `sampleCount(spec.seconds, rate)` mono samples, each finite and
 * within [-1, 1]. A bad rate counts as 44100, and a rate outside 8000 to 192000 is clamped to that range.
 */
export function synthesize(spec: SynthSpec, sampleRate: number): Float32Array {
  const rate = effectiveRate(sampleRate);
  switch (spec.kind) {
    case 'wind':
      return synthWind(spec, rate);
    case 'crackle':
      return synthCrackle(spec, rate);
    case 'pageTurn':
      return synthPageTurn(spec, rate);
    case 'thunder':
      return synthThunder(spec, rate);
    case 'whisper':
      return synthWhisper(spec, rate);
  }
}
