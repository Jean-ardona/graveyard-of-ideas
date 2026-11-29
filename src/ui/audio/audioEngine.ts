import { appStore, useAppStore } from '../../store/appStore';
import { getAudioContext } from './audioContext';
import { masterLevel } from './audioMix';

/**
 * The small, shared core of the sound: one master gain on the audio context that every sound routes
 * through, and the persisted mute. The mute is the saved `muted` preference, so it survives a reload
 * and travels with an export. It only changes the loudness: a muted sound still plays, so timings never
 * depend on it. Later sound (music, ambience, effects) plugs into `getMasterGain` and `routeElement`.
 */

/** Time constant of the mute ramp in seconds: the gain is settled in about 0.1 s, with no click. */
const MUTE_RAMP = 0.03;

let master: GainNode | null = null;
let unsubscribe: (() => void) | null = null;
/** Elements that play on their own (no audio context), which follow the mute by muted. */
const unrouted = new Set<HTMLMediaElement>();

/** Whether sound is muted. */
export function isMuted(): boolean {
  return appStore.getState().data.prefs.muted;
}

/** Saves the mute and applies it at once to everything playing. */
export function setMuted(muted: boolean): void {
  appStore.getState().setMuted(muted);
  applyMute(true);
}

/** Whether sound is muted, for components. */
export function useMuted(): boolean {
  return useAppStore((state) => state.data.prefs.muted);
}

/** Applies the saved mute to the master gain (with a short ramp when `ramp` is set) and to elements that play on their own. */
function applyMute(ramp: boolean): void {
  const muted = isMuted();
  if (master !== null) {
    const level = masterLevel(muted);
    const context = getAudioContext();
    if (ramp && context !== null && typeof master.gain.setTargetAtTime === 'function') master.gain.setTargetAtTime(level, context.currentTime, MUTE_RAMP);
    else master.gain.value = level;
  }
  unrouted.forEach((element) => {
    element.muted = muted;
  });
}

/**
 * The master gain every sound passes through, or `null` when the browser has no audio context.
 * Created on first use, already set to the saved mute, and kept in step with later changes.
 */
export function getMasterGain(): GainNode | null {
  if (master !== null) return master;
  const context = getAudioContext();
  if (context === null) return null;
  try {
    master = context.createGain();
    master.connect(context.destination);
  } catch {
    master = null;
    return null;
  }
  applyMute(false);
  unsubscribe = appStore.subscribe(() => applyMute(true));
  return master;
}

/**
 * Routes a media element through the master gain, so the mute and later sound controls apply to it.
 * Returns the source node (to disconnect it later), or `null` when there is no audio context: the
 * element then plays on its own and follows the mute by `muted`. Never throws.
 */
export function routeElement(element: HTMLMediaElement): MediaElementAudioSourceNode | null {
  const gain = getMasterGain();
  const context = getAudioContext();
  if (gain === null || context === null) {
    unrouted.add(element);
    element.muted = isMuted();
    return null;
  }
  try {
    const source = context.createMediaElementSource(element);
    source.connect(gain);
    return source;
  } catch {
    unrouted.add(element);
    element.muted = isMuted();
    return null;
  }
}

/** Disconnects an element that was routed (pass the node outeElement returned, or 
ull). Safe to call twice. */
export function releaseElement(element: HTMLMediaElement, source: MediaElementAudioSourceNode | null): void {
  unrouted.delete(element);
  try {
    source?.disconnect();
  } catch {
    // Already disconnected.
  }
}

/** Forgets the master gain and stops following the mute. For tests and for a context that was closed. */
export function resetAudioEngine(): void {
  unsubscribe?.();
  unsubscribe = null;
  master = null;
  unrouted.clear();
}
