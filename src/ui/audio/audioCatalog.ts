import type { CueName } from '../../world/atmosphere/cues';

/**
 * The sounds as data. Pure: no React, Three.js, DOM, store or timers. Every sound is a recorded file in
 * `public/audio/sfx/` (see `docs/ASSETS.md`); nothing is generated. A file that is missing or cannot be
 * decoded is silent, with no message. A moment that has no recording plays nothing.
 */

export type SoundId = 'pageTurn' | 'bookClose' | 'magic' | 'ghostReleased' | 'thunder' | 'footstepGrass' | 'footstepPath' | 'ghosts';

export interface SoundSpec {
  readonly id: SoundId;
  /** URL of the recording under `/audio/sfx/`. */
  readonly file: string;
  /** Loudness at rest, in [0, 1], against 1 for the guardian's voice. */
  readonly baseGain: number;
  /** Share of the loudness kept in calm mode and with reduced animations, in [0, 1]. */
  readonly gentleScale: number;
}

const SFX = '/audio/sfx/';

/** The one-shot sounds. They are short, so each is decoded once into memory. */
export const SOUNDS: readonly SoundSpec[] = [
  { id: 'pageTurn', file: `${SFX}page_turn.mp3`, baseGain: 0.6, gentleScale: 1 },
  { id: 'bookClose', file: `${SFX}book_close.mp3`, baseGain: 0.7, gentleScale: 1 },
  { id: 'magic', file: `${SFX}magic_sound.mp3`, baseGain: 0.6, gentleScale: 1 },
  { id: 'ghostReleased', file: `${SFX}ghost_released_resurrection.mp3`, baseGain: 0.7, gentleScale: 0.8 },
  { id: 'thunder', file: `${SFX}thunder.mp3`, baseGain: 0.8, gentleScale: 0.5 },
  { id: 'footstepGrass', file: `${SFX}one_footstep_on_grass.mp3`, baseGain: 0.22, gentleScale: 1 },
  { id: 'footstepPath', file: `${SFX}one_footstep_on_path.mp3`, baseGain: 0.22, gentleScale: 1 },
  // Distant ghosts, now and then: kept low, under everything else.
  { id: 'ghosts', file: `${SFX}ghosts_sounds_for_background.mp3`, baseGain: 0.14, gentleScale: 0.6 },
];

/**
 * The background loop. It is long (about three minutes), so it is streamed from an audio element instead of
 * being decoded into memory, and it loops from the first click for good.
 */
export const BACKGROUND = { file: `${SFX}background_sound.mp3`, baseGain: 0.35 } as const;

/** The sound with this id, or `undefined`. */
export function soundSpec(id: SoundId): SoundSpec | undefined {
  return SOUNDS.find((sound) => sound.id === id);
}

/** The sound each cue plays. A whisper has no recording, so it plays nothing. */
export const CUE_SOUNDS: Readonly<Record<CueName, SoundId | null>> = {
  thunder: 'thunder',
  whisper: null,
  ghosts: 'ghosts',
  ghostReleased: 'ghostReleased',
  bookClose: 'bookClose',
  footstepGrass: 'footstepGrass',
  footstepPath: 'footstepPath',
};
