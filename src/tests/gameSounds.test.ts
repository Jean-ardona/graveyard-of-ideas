import { afterEach, describe, expect, it, vi } from 'vitest';

const rig = vi.hoisted(() => ({
  running: false,
  listeners: new Set<() => void>(),
}));

vi.mock('../cinematics/resurrectionSession', () => ({
  isResurrectionRunning: () => rig.running,
  subscribeResurrection: (listener: () => void) => {
    rig.listeners.add(listener);
    return () => {
      rig.listeners.delete(listener);
    };
  },
}));

import { endReading } from '../book/readingBook';
import { readingMachine } from '../book/readingMachine';
import { attachGameSounds } from '../ui/audio/gameSounds';
import type { SoundPlayer } from '../ui/audio/gameSounds';

function fakePlayer(): SoundPlayer & { play: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> } {
  return { play: vi.fn(), stop: vi.fn() };
}

function setRunning(value: boolean): void {
  rig.running = value;
  rig.listeners.forEach((listener) => listener());
}

/** Opens the book at once, as a skip would. */
function openBook(): void {
  const accepted = readingMachine.open({ mode: 'exploring', pointerAllowsMovement: true, projectResting: true, playerInFront: true });
  expect(accepted).toBe(true);
  readingMachine.skip();
  expect(readingMachine.phase()).toBe('open');
}

afterEach(() => {
  rig.running = false;
  rig.listeners.clear();
  // Finishes a page turn left in progress, then closes the book, so the next test can open it.
  endReading();
  expect(readingMachine.phase()).toBe('closed');
});

describe('sounds that follow the game', () => {
  it('turns a page with a sound each time a turn starts, and not while it only settles or rests', () => {
    openBook();
    const player = fakePlayer();
    const detach = attachGameSounds(player);
    expect(player.play).not.toHaveBeenCalled();
    readingMachine.turnPage('next');
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledWith('pageTurn');
    readingMachine.finishTurn();
    expect(player.play).toHaveBeenCalledTimes(1);
    readingMachine.turnPage('prev');
    expect(player.play).toHaveBeenCalledTimes(2);
    readingMachine.finishTurn();
    detach();
    readingMachine.turnPage('next');
    expect(player.play).toHaveBeenCalledTimes(2);
  });

  it('sounds a page that is dragged and let go, but not the drag itself', () => {
    openBook();
    const player = fakePlayer();
    const detach = attachGameSounds(player);
    readingMachine.beginDrag('right');
    readingMachine.dragTo(-60, 400);
    expect(player.play).not.toHaveBeenCalled();
    readingMachine.dragTo(-300, 400);
    readingMachine.endDrag();
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledWith('pageTurn');
    detach();
  });

  it('crackles while the resurrection runs and stops the crackle when it ends or is skipped', () => {
    const player = fakePlayer();
    const detach = attachGameSounds(player);
    setRunning(true);
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.play).toHaveBeenCalledWith('emberCrackle');
    setRunning(true);
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.stop).not.toHaveBeenCalled();
    setRunning(false);
    expect(player.stop).toHaveBeenCalledTimes(1);
    expect(player.stop).toHaveBeenCalledWith('emberCrackle');
    setRunning(false);
    expect(player.stop).toHaveBeenCalledTimes(1);
    detach();
    setRunning(true);
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it('stops the crackle at once when it is attached to a resurrection that is already over', () => {
    rig.running = true;
    const player = fakePlayer();
    const detach = attachGameSounds(player);
    expect(player.play).not.toHaveBeenCalled();
    setRunning(false);
    expect(player.stop).toHaveBeenCalledWith('emberCrackle');
    detach();
  });
});
