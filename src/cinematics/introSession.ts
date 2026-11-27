import { useSyncExternalStore } from 'react';

/**
 * UI-only state of the guardian intro (never persisted, never part of the store). A leaf module: it
 * imports nothing from the app, so the UI mode lookup can read it without a cycle.
 * - idle: no intro.
 * - playing: the locked cinematic runs (or is about to start).
 * - message: reduced motion or calm mode: one static message waits for Continue.
 */
export type IntroPhase = 'idle' | 'playing' | 'message';

let phase: IntroPhase = 'idle';
/** Index of the line being spoken, or -1 between lines. */
let line = -1;
let skipRequested = false;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeIntro(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getIntroPhase(): IntroPhase {
  return phase;
}

export function getIntroLine(): number {
  return line;
}

/** True from the request until the intro has ended or was skipped. */
export function isIntroActive(): boolean {
  return phase !== 'idle';
}

/** Starts an intro. Refused while another one is active. */
export function requestIntro(): boolean {
  if (phase !== 'idle') return false;
  phase = 'playing';
  line = -1;
  skipRequested = false;
  notify();
  return true;
}

/** Switches a playing intro to the static message. Does nothing in any other phase. */
export function showIntroMessage(): void {
  if (phase !== 'playing') return;
  phase = 'message';
  notify();
}

/** Ends the intro, whatever its phase. Safe to call twice. */
export function endIntro(): void {
  if (phase === 'idle') return;
  phase = 'idle';
  line = -1;
  skipRequested = false;
  notify();
}

/** The driver publishes the spoken line. Only a change notifies. */
export function setIntroLine(next: number): void {
  if (next === line) return;
  line = next;
  notify();
}

/** The Skip button and the keys ask the driver to skip. A request outside a playing intro is dropped. */
export function requestIntroSkip(): void {
  if (phase === 'idle') return;
  skipRequested = true;
  notify();
}

/** True once per skip request. */
export function consumeIntroSkip(): boolean {
  const requested = skipRequested;
  skipRequested = false;
  return requested;
}

export function useIntroPhase(): IntroPhase {
  return useSyncExternalStore(subscribeIntro, getIntroPhase, getIntroPhase);
}

export function useIntroLine(): number {
  return useSyncExternalStore(subscribeIntro, getIntroLine, getIntroLine);
}
