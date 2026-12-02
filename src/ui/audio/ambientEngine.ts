import { comfortFlags } from '../../domain/comfort';
import { appStore } from '../../store/appStore';
import { subscribeCueCancels, subscribeCues } from '../../world/atmosphere/cues';
import type { CueName } from '../../world/atmosphere/cues';
import { BACKGROUND, CUE_SOUNDS, SOUNDS, soundSpec } from './audioCatalog';
import type { SoundId } from './audioCatalog';
import { getAudioContext, resumeAudio } from './audioContext';
import { getMasterGain } from './audioEngine';
import { cueGain } from './audioMix';
import { attachGameSounds } from './gameSounds';

/**
 * The game's sound effects and background (adapter: the browser's audio context, no React). Nothing is
 * created, loaded or played before `startAmbient`, which the first click calls, so the page is silent until
 * then. Every sound goes through the master gain of `audioEngine`, which carries the mute. The one-shot
 * recordings are fetched and decoded once, at the first click; the background loop is streamed from an audio
 * element. A missing context, file or buffer is silent, with no message and no console output. Nothing here
 * schedules a timer: it reacts to the cue queue, to the game's own state and to the audio nodes' events.
 */

/** One sound that is playing: its source and its own gain. */
interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  id: SoundId;
}

interface Background {
  element: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
}

/** Seconds a stopped sound takes to fade (a time constant). */
const STOP_FADE = 0.05;
/** Seconds the background takes to rise after the first click (a time constant). */
const BACKGROUND_RISE = 1.5;

let started = false;
let background: Background | null = null;
const playing = new Set<Playing>();
const buffers = new Map<SoundId, Promise<AudioBuffer | null>>();
/** Grows each time a sound is stopped, so a sound that was asked for and stopped before it loaded stays silent. */
const generations = new Map<SoundId, number>();
let detachers: Array<() => void> = [];

/** Moves a gain towards `target`: smoothly when the browser can, at once otherwise. */
function ease(gain: GainNode, target: number, timeConstant: number): void {
  try {
    const context = getAudioContext();
    if (context !== null && typeof gain.gain.setTargetAtTime === 'function') gain.gain.setTargetAtTime(target, context.currentTime, timeConstant);
    else gain.gain.value = target;
  } catch {
    gain.gain.value = target;
  }
}

async function decodeFile(context: AudioContext, url: string): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await context.decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
}

/** The buffer of a sound, decoded once from its file. `null` when it cannot be had. */
function loadBuffer(id: SoundId): Promise<AudioBuffer | null> {
  const cached = buffers.get(id);
  if (cached !== undefined) return cached;
  const context = getAudioContext();
  const spec = soundSpec(id);
  if (context === null || spec === undefined) return Promise.resolve(null);
  const pending = decodeFile(context, spec.file);
  buffers.set(id, pending);
  return pending;
}

function release(entry: Playing): void {
  playing.delete(entry);
  try {
    entry.source.disconnect();
    entry.gain.disconnect();
  } catch {
    // Already disconnected.
  }
}

/** Plays a buffer once through its own gain into the master gain. */
function connect(buffer: AudioBuffer, id: SoundId, level: number): void {
  const context = getAudioContext();
  const master = getMasterGain();
  if (context === null || master === null) return;
  try {
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(master);
    const entry: Playing = { source, gain, id };
    playing.add(entry);
    source.onended = () => release(entry);
    source.start();
  } catch {
    // The browser refused: silent.
  }
}

/** Calm mode or reduced animations is on. */
function isGentle(): boolean {
  return !comfortFlags(appStore.getState().data.prefs).flashes;
}

function playSound(id: SoundId, volume = 1): void {
  if (!started) return;
  const spec = soundSpec(id);
  if (spec === undefined) return;
  const generation = generations.get(id) ?? 0;
  void loadBuffer(id).then((buffer) => {
    if (!started || buffer === null || (generations.get(id) ?? 0) !== generation) return;
    const level = cueGain({ base: spec.baseGain, gentleScale: spec.gentleScale, gentle: isGentle(), unlocked: started });
    connect(buffer, id, level * volume);
  });
}

function stopSound(id: SoundId): void {
  generations.set(id, (generations.get(id) ?? 0) + 1);
  const context = getAudioContext();
  for (const entry of [...playing]) {
    if (entry.id !== id) continue;
    try {
      ease(entry.gain, 0, STOP_FADE);
      entry.source.stop((context?.currentTime ?? 0) + 0.3);
    } catch {
      release(entry);
    }
  }
}

function onCue(cue: CueName, gain = 1): void {
  const id = CUE_SOUNDS[cue];
  if (id !== null) playSound(id, Number.isFinite(gain) ? Math.max(0, Math.min(1, gain)) : 1);
}

function onCancel(cue: CueName): void {
  const id = CUE_SOUNDS[cue];
  if (id !== null) stopSound(id);
}

/** Streams the background loop through its own gain into the master gain. Silent when the browser refuses. */
function startBackground(): void {
  const context = getAudioContext();
  const master = getMasterGain();
  if (context === null || master === null || typeof Audio === 'undefined' || background !== null) return;
  try {
    const element = new Audio(BACKGROUND.file);
    element.loop = true;
    element.preload = 'auto';
    const source = context.createMediaElementSource(element);
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(master);
    background = { element, source, gain };
    ease(gain, BACKGROUND.baseGain, BACKGROUND_RISE);
    void Promise.resolve(element.play()).catch(() => undefined);
  } catch {
    background = null;
  }
}

function stopBackground(): void {
  if (background === null) return;
  const { element, source, gain } = background;
  background = null;
  try {
    element.pause();
    element.removeAttribute('src');
    element.load();
    source.disconnect();
    gain.disconnect();
  } catch {
    // Already stopped.
  }
}

/**
 * Unlocks and starts the sound. Call it from the first click (the title screen's Enter): it resumes the audio
 * context, starts the background loop, loads every recording, and begins to listen to the cue queue and to
 * the game's state. Safe to call again. Without an audio context it does nothing, silently.
 */
export function startAmbient(): void {
  resumeAudio();
  if (started) return;
  if (getAudioContext() === null || getMasterGain() === null) return;
  started = true;
  detachers = [subscribeCues(onCue), subscribeCueCancels(onCancel), attachGameSounds({ play: playSound, stop: stopSound })];
  startBackground();
  // Loaded ahead, so the first footstep or page turn is not late.
  for (const sound of SOUNDS) void loadBuffer(sound.id);
}

/** Stops everything at once and forgets every sound and listener. A later `startAmbient` starts afresh. */
export function stopAmbient(): void {
  started = false;
  detachers.forEach((detach) => detach());
  detachers = [];
  for (const entry of [...playing]) {
    try {
      entry.source.stop();
    } catch {
      // Not started, or already stopped.
    }
    release(entry);
  }
  stopBackground();
  buffers.clear();
  generations.clear();
}
