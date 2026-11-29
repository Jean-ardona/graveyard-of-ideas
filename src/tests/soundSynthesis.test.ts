import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SOUNDS } from '../ui/audio/audioCatalog';
import { MAX_RATE, MIN_RATE, effectiveRate, sampleCount, synthesize } from '../ui/audio/soundSynthesis';
import type { SynthKind, SynthSpec } from '../ui/audio/soundSynthesis';

/** A low rate keeps the tests fast; the sounds are built the same way at any rate. */
const RATE = 22050;

function spec(id: string): SynthSpec {
  const found = SOUNDS.find((sound) => sound.id === id);
  if (found === undefined) throw new Error(`no sound ${id}`);
  return found.synth;
}

function peak(data: Float32Array): number {
  let largest = 0;
  for (const value of data) largest = Math.max(largest, Math.abs(value));
  return largest;
}

/** Root mean square of `data` between two seconds. */
function rms(data: Float32Array, from: number, to: number): number {
  const start = Math.max(0, Math.round(from * RATE));
  const end = Math.min(data.length, Math.round(to * RATE));
  let sum = 0;
  for (let index = start; index < end; index += 1) sum += (data[index] as number) ** 2;
  return Math.sqrt(sum / Math.max(1, end - start));
}

const kindArb = fc.constantFrom<SynthKind>('wind', 'crackle', 'pageTurn', 'thunder', 'whisper');
const anyNumber = fc.oneof(fc.double(), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 1e300));

describe('sound synthesis', () => {
  it('Feature: graveyard-audio, Property 1: every generated sound is finite, in range and the length asked for', () => {
    fc.assert(
      fc.property(kindArb, fc.integer({ min: 0, max: 5 }), fc.double({ min: 0.05, max: 1.5, noNaN: true }), fc.oneof(fc.integer({ min: 8000, max: 48000 }), anyNumber), (kind, variant, seconds, rate) => {
        const data = synthesize({ kind, variant, seconds }, rate);
        const effective = effectiveRate(rate);
        expect(effective).toBeGreaterThanOrEqual(MIN_RATE);
        expect(effective).toBeLessThanOrEqual(MAX_RATE);
        expect(data).toHaveLength(sampleCount(seconds, effective));
        for (const value of data) {
          expect(Number.isFinite(value)).toBe(true);
          expect(Math.abs(value)).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: 60 },
    );
  });

  it('survives a bad length and a bad variant', () => {
    for (const seconds of [Number.NaN, -3, 0, Number.POSITIVE_INFINITY]) {
      for (const kind of ['wind', 'crackle', 'pageTurn', 'thunder', 'whisper'] as const) {
        const data = synthesize({ kind, variant: Number.NaN, seconds: Number.isFinite(seconds) ? seconds : 0.2 }, RATE);
        expect(data.length).toBeGreaterThanOrEqual(1);
        for (const value of data) expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it('gives the same samples for the same spec, and others for another variant', () => {
    for (const sound of SOUNDS) {
      const a = synthesize(sound.synth, RATE);
      const b = synthesize(sound.synth, RATE);
      expect(Array.from(a)).toEqual(Array.from(b));
    }
    const first = synthesize({ kind: 'whisper', variant: 0, seconds: 1.5 }, RATE);
    const second = synthesize({ kind: 'whisper', variant: 1, seconds: 1.5 }, RATE);
    expect(Array.from(first)).not.toEqual(Array.from(second));
  });

  it('makes every catalog sound audible, at the length the catalog says', () => {
    for (const sound of SOUNDS) {
      const data = synthesize(sound.synth, RATE);
      expect(data, sound.id).toHaveLength(sampleCount(sound.synth.seconds, RATE));
      expect(peak(data), sound.id).toBeGreaterThan(0.5);
      expect(peak(data), sound.id).toBeLessThanOrEqual(0.95);
    }
  });

  it('loops the wind without a seam: the end joins the start like any two neighbouring samples', () => {
    const wind = synthesize(spec('wind'), RATE);
    let sum = 0;
    for (let index = 1; index < wind.length; index += 1) sum += ((wind[index] as number) - (wind[index - 1] as number)) ** 2;
    const typicalStep = Math.sqrt(sum / (wind.length - 1));
    const seam = Math.abs((wind[0] as number) - (wind[wind.length - 1] as number));
    expect(seam).toBeLessThanOrEqual(6 * typicalStep);
    // And it never goes silent or loud for long: swells, but always there.
    for (let second = 0; second + 1 <= 9; second += 1) expect(rms(wind, second, second + 1)).toBeGreaterThan(0.03);
  });

  it('opens thunder with a crack and lets the rumble die away', () => {
    for (const id of ['thunder-1', 'thunder-2']) {
      const data = synthesize(spec(id), RATE);
      const seconds = data.length / RATE;
      expect(rms(data, 0, 1.5), id).toBeGreaterThan(3 * rms(data, seconds - 1.5, seconds));
      let at = 0;
      for (let index = 0; index < data.length; index += 1) if (Math.abs(data[index] as number) > Math.abs(data[at] as number)) at = index;
      expect(at / RATE, id).toBeLessThan(2);
      expect(Math.abs(data[data.length - 1] as number), id).toBeLessThan(0.01);
    }
  });

  it('crackles in sparse pops, fades in and dies out', () => {
    const data = synthesize(spec('emberCrackle'), RATE);
    const seconds = data.length / RATE;
    let quiet = 0;
    const from = Math.round(1 * RATE);
    const to = Math.round(3 * RATE);
    for (let index = from; index < to; index += 1) if (Math.abs(data[index] as number) < 0.02) quiet += 1;
    expect(quiet / (to - from)).toBeGreaterThan(0.5);
    expect(rms(data, seconds - 0.15, seconds)).toBeLessThan(rms(data, 1, 3));
    expect(Math.abs(data[0] as number)).toBeLessThan(0.01);
  });

  it('turns a page in a short rustle that starts and ends at rest', () => {
    const data = synthesize(spec('pageTurn'), RATE);
    expect(data.length / RATE).toBeLessThanOrEqual(0.6);
    expect(Math.abs(data[0] as number)).toBeLessThan(0.01);
    expect(Math.abs(data[data.length - 1] as number)).toBeLessThan(0.01);
    expect(rms(data, 0, 0.15)).toBeGreaterThan(rms(data, 0.35, 0.5));
  });

  it('whispers in soft syllables, not in a steady hiss', () => {
    for (const id of ['whisper-1', 'whisper-2']) {
      const data = synthesize(spec(id), RATE);
      const seconds = data.length / RATE;
      const levels: number[] = [];
      for (let at = 0.3; at + 0.05 <= seconds - 0.3; at += 0.05) levels.push(rms(data, at, at + 0.05));
      const mean = levels.reduce((sum, value) => sum + value, 0) / levels.length;
      const spread = Math.sqrt(levels.reduce((sum, value) => sum + (value - mean) ** 2, 0) / levels.length);
      expect(spread / mean, id).toBeGreaterThan(0.4);
      expect(Math.abs(data[0] as number), id).toBeLessThan(0.01);
    }
  });
});
