import { comfortFlags } from '../../domain/comfort';
import { appStore } from '../../store/appStore';
import { subscribeCues, subscribeWind } from '../../world/atmosphere/cues';
import type { CueName } from '../../world/atmosphere/cues';
import { CUE_SOUNDS, soundSpec } from './audioCatalog';
import type { SoundId, SoundSpec } from './audioCatalog';
import { getAudioContext, resumeAudio } from './audioContext';
import { getMasterGain } from './audioEngine';
import { DEFAULT_WIND_STRENGTH, cueGain, windGain } from './audioMix';
import { attachGameSounds } from './gameSounds';
import { synthesize } from './soundSynthesis';

/**
 * The ambient sound (adapter: the browser's audio context, no React). Nothing is created or played
 * before `startAmbient`, which the first click calls, so the page is silent until then. Every sound goes
 * through the master gain of `audioEngine`, which carries the mute. A sound is built the first time it is
 * needed: from a recorded file when the catalog names one and it can be decoded, otherwise generated in
 * code. A missing context, file or buffer is silent, with no message and no console output. Nothing here
 * schedules a timer: it reacts to the cue queue, to the game's own state and to the audio nodes' events.
 */

/** One sound that is playing: its source and its own gain. */
interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  id: SoundId;
}

/** Seconds the wind takes to rise (a time constant: it is mostly there after three of them). */
const WIND_RISE = 1.2;
/** Seconds a stopped sound takes to fade (a time constant). */
const STOP_FADE = 0.05;

let started = false;
let windStrength = DEFAULT_WIND_STRENGTH;
let wind: Playing | null = null;
const playing = new Set<Playing>();
const buffers = new Map<SoundId, Promise<AudioBuffer | null>>();
/** Grows each time a sound is stopped, so a sound that was asked for and stopped before it loaded stays silent. */
const generations = new Map<SoundId, number>();
/** The next variant of each cue to play. */
const turns = new Map<CueName, number>();
let detachers: Array<() => void> = [];

function clamp01(value: number): number {
  return value > 0 ? (value < 1 ? value : 1) : 0;
}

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

function generate(context: AudioContext, spec: SoundSpec): AudioBuffer | null {
  try {
    const samples = synthesize(spec.synth, context.sampleRate);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  } catch {
    return null;
  }
}

/** The buffer of a sound, built once: from its file when there is one, otherwise generated. `null` when neither works. */
function loadBuffer(id: SoundId): Promise<AudioBuffer | null> {
  const cached = buffers.get(id);
  if (cached !== undefined) return cached;
  const context = getAudioContext();
  const spec = soundSpec(id);
  if (context === null || spec === undefined) return Promise.resolve(null);
  const fromFile = spec.file === undefined ? Promise.resolve<AudioBuffer | null>(null) : decodeFile(context, spec.file);
  const pending = fromFile.then((decoded) => decoded ?? generate(context, spec)).catch(() => null);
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

/** Plays a buffer through its own gain into the master gain. `null` when the browser refuses. */
function connect(buffer: AudioBuffer, id: SoundId, level: number, loop: boolean): Playing | null {
  const context = getAudioContext();
  const master = getMasterGain();
  if (context === null || master === null) return null;
  try {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = context.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(master);
    const entry: Playing = { source, gain, id };
    playing.add(entry);
    source.onended = () => release(entry);
    source.start();
    return entry;
  } catch {
    return null;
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
    connect(buffer, id, level * volume, false);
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
  const variants = CUE_SOUNDS[cue];
  const turn = turns.get(cue) ?? 0;
  turns.set(cue, turn + 1);
  const id = variants[turn % variants.length];
  if (id !== undefined) playSound(id, Number.isFinite(gain) ? Math.max(0, Math.min(1, gain)) : 1);
}

function applyWind(): void {
  if (wind === null) return;
  const spec = soundSpec('wind');
  ease(wind.gain, windGain({ unlocked: started, strength: windStrength }) * (spec?.baseGain ?? 1), WIND_RISE);
}

function startWind(): void {
  void loadBuffer('wind').then((buffer) => {
    if (!started || buffer === null || wind !== null) return;
    wind = connect(buffer, 'wind', 0, true);
    applyWind();
  });
}

/**
 * Unlocks and starts the ambient sound. Call it from the first click (the title screen's Enter): it
 * resumes the audio context, starts the wind, and begins to listen to the cue queue and to the game's
 * state. Safe to call again. Without an audio context it does nothing, silently.
 */
export function startAmbient(): void {
  resumeAudio();
  if (started) return;
  if (getAudioContext() === null || getMasterGain() === null) return;
  started = true;
  detachers = [subscribeCues(onCue), subscribeWind(setWindStrength), attachGameSounds({ play: playSound, stop: stopSound })];
  startWind();
}

/** Sets how strong the wind is, in [0, 1]. A bad number counts as 0. The wind of the atmosphere driver calls this through the wind channel of the cue queue. */
export function setWindStrength(strength: number): void {
  windStrength = clamp01(Number.isFinite(strength) ? strength : 0);
  applyWind();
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
  wind = null;
  buffers.clear();
  generations.clear();
  turns.clear();
  windStrength = DEFAULT_WIND_STRENGTH;
}
