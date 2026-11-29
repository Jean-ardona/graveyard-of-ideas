import { readingMachine } from '../../book/readingMachine';
import { isResurrectionRunning, subscribeResurrection } from '../../cinematics/resurrectionSession';
import type { SoundId } from './audioCatalog';

/**
 * Sounds that follow the game's own state: a page turning in an open book, and the embers of a
 * resurrection. It only watches (the reading machine and the resurrection session) and asks a player to
 * play or stop a sound; it changes nothing in the book or the cinematics. A skip or a reload that ends
 * the resurrection stops its crackle at once.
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
  let embers = isResurrectionRunning();
  const onResurrection = (): void => {
    const now = isResurrectionRunning();
    if (now && !embers) player.play('emberCrackle');
    if (!now && embers) player.stop('emberCrackle');
    embers = now;
  };
  const stopBook = readingMachine.subscribe(onBook);
  const stopResurrection = subscribeResurrection(onResurrection);
  return () => {
    stopBook();
    stopResurrection();
  };
}
