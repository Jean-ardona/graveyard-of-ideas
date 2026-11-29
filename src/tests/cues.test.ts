/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import { cueListenerCount, emitCue, subscribeCues } from '../world/atmosphere/cues';

const WORLD = import.meta.glob<string>(['../world/**/*.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });

describe('cue queue', () => {
  it('drops a cue nobody listens to', () => {
    expect(cueListenerCount()).toBe(0);
    expect(() => emitCue('thunder')).not.toThrow();
  });

  it('hands each cue to every listener, until it stops listening', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribeCues(first);
    const stopSecond = subscribeCues(second);
    emitCue('thunder');
    emitCue('whisper');
    expect(first.mock.calls).toEqual([['thunder'], ['whisper']]);
    expect(second.mock.calls).toEqual([['thunder'], ['whisper']]);
    stopFirst();
    stopFirst();
    emitCue('thunder');
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(3);
    stopSecond();
    expect(cueListenerCount()).toBe(0);
  });

  it('keeps the world from importing the audio code: no module under src/world mentions it', () => {
    const files = Object.entries(WORLD);
    expect(files.length).toBeGreaterThan(20);
    expect(files.some(([file]) => file.endsWith('/world/atmosphere/cues.ts'))).toBe(true);
    for (const [file, source] of files) expect(source, file).not.toMatch(/ui\/audio/);
  });
});
