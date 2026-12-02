import { readingMachine } from '../../book/readingMachine';
import { isResurrectionRunning, subscribeResurrection } from '../../cinematics/resurrectionSession';
import type { SoundId } from './audioCatalog';

/**
 * Sounds that follow the game's own state: a page turning in an open book, and the magic of the book that
 * dissolves at a resurrection. It only watches (the reading machine and the resurrection session) and asks a
 * player to play or stop a sound; it changes nothing in the book or the cinematics. When the resurrection
 * ends (naturally, by a skip or a reload) its magic stops at once. The specter's own sound is a cue: it plays
 * out after a natural end and is cancelled by a skip (see `ResurrectionDriver`).
 */

export interface SoundPlayer {
  play(id: SoundId): void;
  stop(id: SoundId): void;
}

/** Starts watching. Returns the function that stops. */
export function attachGameSounds(player: SoundPlayer): () => void {
  let turning = readingMachine.pages.status === 'settling';
  const onBook = (): void => {
    const now = readingMachine.pages.status === 'settling';
    if (now && !turning) player.play('pageTurn');
    turning = now;
  };
  let resurrecting = isResurrectionRunning();
  const onResurrection = (): void => {
    const now = isResurrectionRunning();
    if (now && !resurrecting) player.play('magic');
    if (!now && resurrecting) player.stop('magic');
    resurrecting = now;
  };
  const stopBook = readingMachine.subscribe(onBook);
  const stopResurrection = subscribeResurrection(onResurrection);
  return () => {
    stopBook();
    stopResurrection();
  };
}
