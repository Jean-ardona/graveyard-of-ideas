import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SOUNDS } from '../ui/audio/audioCatalog';
import { WIND_BASE_GAIN, cueGain, masterLevel, windGain } from '../ui/audio/audioMix';

const anyNumber = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0, 1e300, -1e300),
);

describe('audio mix', () => {
  it('Feature: graveyard-core, Property 55: The audio mix is silent until unlocked and respects mute and comfort', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), anyNumber, anyNumber, anyNumber, (unlocked, muted, gentle, strength, base, scale) => {
        // Mute silences the master gain, whatever else is set.
        expect(masterLevel(muted)).toBe(muted ? 0 : 1);
        // Nothing plays until unlocked.
        const wind = windGain({ unlocked, strength });
        const cue = cueGain({ base, gentleScale: scale, gentle, unlocked });
        if (!unlocked) {
          expect(wind).toBe(0);
          expect(cue).toBe(0);
        }
        // Every gain is a usable number in range, and never louder than its own limit.
        expect(wind).toBeGreaterThanOrEqual(0);
        expect(wind).toBeLessThanOrEqual(WIND_BASE_GAIN);
        expect(cue).toBeGreaterThanOrEqual(0);
        expect(cue).toBeLessThanOrEqual(1);
        // Calm mode never makes a sound louder.
        expect(cueGain({ base, gentleScale: scale, gentle: true, unlocked })).toBeLessThanOrEqual(cueGain({ base, gentleScale: scale, gentle: false, unlocked }));
        // The wind follows its strength.
        expect(windGain({ unlocked: true, strength: 1 })).toBeGreaterThanOrEqual(windGain({ unlocked: true, strength }));
      }),
      { numRuns: 300 },
    );
  });

  it('keeps a one-shot at its base loudness when calm mode is off, and scales it when on', () => {
    expect(cueGain({ base: 0.7, gentleScale: 0.5, gentle: false, unlocked: true })).toBe(0.7);
    expect(cueGain({ base: 0.7, gentleScale: 0.5, gentle: true, unlocked: true })).toBeCloseTo(0.35, 12);
  });

  it('has a catalog whose every gain is in range, with the sudden sounds quieter in calm mode', () => {
    for (const sound of SOUNDS) {
      expect(sound.baseGain).toBeGreaterThan(0);
      expect(sound.baseGain).toBeLessThanOrEqual(1);
      expect(sound.gentleScale).toBeGreaterThan(0);
      expect(sound.gentleScale).toBeLessThanOrEqual(1);
    }
    for (const id of ['thunder-1', 'thunder-2', 'whisper-1', 'whisper-2']) {
      expect(SOUNDS.find((sound) => sound.id === id)?.gentleScale).toBeLessThan(1);
    }
    expect(new Set(SOUNDS.map((sound) => sound.id)).size).toBe(SOUNDS.length);
  });
});
