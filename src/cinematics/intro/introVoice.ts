import { resumeAudio } from '../../ui/audio/audioContext';
import { releaseElement, routeElement } from '../../ui/audio/audioEngine';
import { INTRO_LINES, voiceUrl } from './introScript';

/**
 * The seven voice files of the guardian (adapter: the browser's audio elements, no React). The files are
 * played exactly as recorded: no reverb, no pitch change, no effect chain. A file is loaded only when
 * asked for (`preload`), and only its metadata, which gives the length the timeline follows. A file that
 * cannot be loaded is `failed`: the intro then uses a length from the text and goes on in silence.
 * Nothing here throws, writes to the console or schedules a timer: it only reacts to the elements' events.
 */

/** `pending` until the file reports a length or fails. */
export type VoiceStatus = 'pending' | 'ready' | 'failed';

export interface IntroVoice {
  /** Starts loading the metadata of line `index`. Safe to call twice. */
  preload(index: number): void;
  status(index: number): VoiceStatus;
  /** The length the file reported, or NaN while it has not. */
  seconds(index: number): number;
  /** Plays line `index` from its start. Does nothing unless the file is `ready`. */
  play(index: number): void;
  /** Stops whatever is playing, at once. */
  stop(): void;
  /** Stops, releases every element and forgets every file. The voice can be used again afterwards. */
  dispose(): void;
}

interface Entry {
  element: HTMLAudioElement;
  status: VoiceStatus;
  seconds: number;
  source: MediaElementAudioSourceNode | null;
  routed: boolean;
  onMetadata: () => void;
  onError: () => void;
}

function stopElement(element: HTMLAudioElement): void {
  try {
    if (!element.paused) element.pause();
    element.currentTime = 0;
  } catch {
    // An element in a bad state has nothing to stop.
  }
}

export function createIntroVoice(): IntroVoice {
  const entries: Array<Entry | undefined> = INTRO_LINES.map(() => undefined);

  /** Lines whose element could not even be created. */
  const unavailable = new Set<number>();

  return {
    preload(index) {
      if (index < 0 || index >= entries.length || entries[index] !== undefined || unavailable.has(index)) return;
      try {
        if (typeof Audio === 'undefined') throw new Error('no audio');
        const element = new Audio();
        const entry: Entry = {
          element,
          status: 'pending',
          seconds: Number.NaN,
          source: null,
          routed: false,
          onMetadata: () => {
            entry.seconds = element.duration;
            entry.status = Number.isFinite(element.duration) && element.duration > 0 ? 'ready' : 'failed';
          },
          onError: () => {
            entry.status = 'failed';
          },
        };
        entries[index] = entry;
        element.preload = 'metadata';
        element.addEventListener('loadedmetadata', entry.onMetadata);
        element.addEventListener('error', entry.onError);
        element.src = voiceUrl(index);
      } catch {
        const broken = entries[index];
        if (broken === undefined) unavailable.add(index);
        else broken.status = 'failed';
      }
    },
    status(index) {
      return unavailable.has(index) ? 'failed' : (entries[index]?.status ?? 'pending');
    },
    seconds(index) {
      return entries[index]?.seconds ?? Number.NaN;
    },
    play(index) {
      const entry = entries[index];
      if (entry === undefined || entry.status !== 'ready') return;
      try {
        resumeAudio();
        if (!entry.routed) {
          entry.routed = true;
          entry.source = routeElement(entry.element);
        }
        entry.element.currentTime = 0;
        const started = entry.element.play() as Promise<void> | undefined;
        started?.catch(() => undefined);
      } catch {
        entry.status = 'failed';
      }
    },
    stop() {
      for (const entry of entries) if (entry !== undefined) stopElement(entry.element);
    },
    dispose() {
      unavailable.clear();
      entries.forEach((entry, index) => {
        if (entry === undefined) return;
        entries[index] = undefined;
        entry.element.removeEventListener('loadedmetadata', entry.onMetadata);
        entry.element.removeEventListener('error', entry.onError);
        stopElement(entry.element);
        releaseElement(entry.element, entry.source);
        try {
          entry.element.removeAttribute('src');
          entry.element.load();
        } catch {
          // Nothing left to release.
        }
      });
    },
  };
}

/** The one voice of the app, shared so that line 1 can be preloaded before the cinematic starts. */
export const introVoice: IntroVoice = createIntroVoice();
