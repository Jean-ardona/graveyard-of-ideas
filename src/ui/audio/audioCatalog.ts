import { EMBERS_SECONDS } from '../../cinematics/resurrectionTimeline';
import type { CueName } from '../../world/atmosphere/cues';
import type { SynthSpec } from './soundSynthesis';

/**
 * The ambient sounds as data. Pure: no React, Three.js, DOM, store or timers.
 * Every sound is generated in code (`synth`), so the game needs no sound file, and no license, to be
 * heard. A recorded file can take the place of any of them: set `file` to its URL under `/audio/`, add the
 * file to `public/audio/` and give it a row in `docs/ASSETS.md`. A file that is missing or cannot be
 * decoded falls back to the generated sound, silently.
 */

export type SoundId = 'wind' | 'pageTurn' | 'emberCrackle' | 'thunder-1' | 'thunder-2' | 'whisper-1' | 'whisper-2';

export interface SoundSpec {
  readonly id: SoundId;
  /** Loops for as long as it is wanted (the wind), or plays once. */
  readonly loop: boolean;
  /** Loudness at rest, in [0, 1]. */
  readonly baseGain: number;
  /** Share of the loudness kept in calm mode and with reduced animations, in [0, 1]. */
  readonly gentleScale: number;
  /** How the sound is generated when there is no file. */
  readonly synth: SynthSpec;
  /** URL of a recorded file under `/audio/` that replaces the generated sound. Unset for now. */
  readonly file?: string;
}

/** Seconds after the embers step that the crackle takes to die out. */
const CRACKLE_TAIL_SECONDS = 0.9;

export const SOUNDS: readonly SoundSpec[] = [
  { id: 'wind', loop: true, baseGain: 1, gentleScale: 1, synth: { kind: 'wind', variant: 0, seconds: 10 } },
  { id: 'pageTurn', loop: false, baseGain: 0.5, gentleScale: 1, synth: { kind: 'pageTurn', variant: 0, seconds: 0.5 } },
  {
    id: 'emberCrackle',
    loop: false,
    baseGain: 0.45,
    gentleScale: 1,
    synth: { kind: 'crackle', variant: 0, seconds: EMBERS_SECONDS + CRACKLE_TAIL_SECONDS },
  },
  { id: 'thunder-1', loop: false, baseGain: 0.7, gentleScale: 0.5, synth: { kind: 'thunder', variant: 0, seconds: 5.5 } },
  { id: 'thunder-2', loop: false, baseGain: 0.7, gentleScale: 0.5, synth: { kind: 'thunder', variant: 1, seconds: 7 } },
  { id: 'whisper-1', loop: false, baseGain: 0.35, gentleScale: 0.6, synth: { kind: 'whisper', variant: 0, seconds: 2.6 } },
  { id: 'whisper-2', loop: false, baseGain: 0.35, gentleScale: 0.6, synth: { kind: 'whisper', variant: 1, seconds: 3.2 } },
];

/** The sound with this id, or `undefined`. */
export function soundSpec(id: SoundId): SoundSpec | undefined {
  return SOUNDS.find((sound) => sound.id === id);
}

/** The variants a cue plays, in turn. */
export const CUE_SOUNDS: Readonly<Record<CueName, readonly SoundId[]>> = {
  thunder: ['thunder-1', 'thunder-2'],
  whisper: ['whisper-1', 'whisper-2'],
};
