import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { MAX_FRAME_DELTA } from '../cinematics/burialTimeline';
import { RISEN_COVER, createRisenCover } from '../cinematics/risenCover';
import { currentUiMode } from '../cinematics/resurrectionSession';
import { attachPointerTarget, getPointerMode, releasePointer, requestPointer } from '../interaction/pointerLock';
import { createRisenMachine, risenMachine } from '../interaction/risenMachine';
import type { RisenMachine } from '../interaction/risenMachine';
import {
  attachRisenSession,
  closeRisen,
  openRisen,
  risenCover,
  stepRisenCover,
  visibleCoverFraction,
} from '../interaction/risenSession';
import { ritualMachine } from '../interaction/ritualMachine';
import { startRitual } from '../interaction/ritualSession';
import { appStore } from '../store/appStore';

const FRAMES_TO_OPEN = Math.ceil(RISEN_COVER.seconds / MAX_FRAME_DELTA);

interface PointerRig {
  canvas: HTMLElement;
  /** Whether the next lock request is refused by the browser. */
  refuse: boolean;
  detach: () => void;
}

/**
 * A canvas that takes the pointer lock unless `refuse` is set, with the browser's lock events faked.
 * The pointer mode is module state, so every rig starts by taking the lock: the mode is `locked`.
 */
function pointerRig(): PointerRig {
  const canvas = document.createElement('canvas');
  const rig: PointerRig = { canvas, refuse: false, detach: () => undefined };
  let element: Element | null = null;
  const changed = (next: Element | null): void => {
    element = next;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => element });
  document.exitPointerLock = () => changed(null);
  canvas.requestPointerLock = vi.fn(() => {
    if (rig.refuse) return Promise.reject(new Error('refused'));
    changed(canvas);
    return Promise.resolve();
  }) as never;
  rig.detach = attachPointerTarget(canvas);
  requestPointer();
  return rig;
}

function setMotion(flags: { reducedMotion?: boolean; calmMode?: boolean }): void {
  appStore.setState((state) => ({ data: { ...state.data, prefs: { ...state.data.prefs, ...flags } } }));
}

function run(frames: number, machine: RisenMachine, cover = risenCover): void {
  for (let i = 0; i < frames; i++) stepRisenCover(MAX_FRAME_DELTA, machine, cover);
}

/** Brings the app's machine back to closed, whatever its phase. */
function closeAppMachine(): void {
  risenMachine.send({ type: 'CLOSE' });
  risenMachine.send({ type: 'SKIP' });
  risenMachine.takeReveal();
}

let pointer: PointerRig;
const detachers: (() => void)[] = [];

beforeEach(() => {
  pointer = pointerRig();
  expect(getPointerMode()).toBe('locked');
});

afterEach(() => {
  detachers.splice(0).forEach((detach) => detach());
  closeAppMachine();
  risenCover.t = 0;
  pointer.detach();
  setMotion({ reducedMotion: false, calmMode: false });
  vi.restoreAllMocks();
});

function session(): { machine: RisenMachine; cover: ReturnType<typeof createRisenCover> } {
  const machine = createRisenMachine();
  const cover = createRisenCover();
  detachers.push(attachRisenSession(machine, cover));
  return { machine, cover };
}

describe('opening and closing order', () => {
  it('moves the cover over 0.8 s, opens the pages only at the end, then closes in order', () => {
    const { machine, cover } = session();
    expect(openRisen(machine, cover)).toBe(true);
    expect(machine.phase()).toBe('opening');
    run(FRAMES_TO_OPEN - 1, machine, cover);
    expect(machine.phase()).toBe('opening');
    expect(visibleCoverFraction(machine, cover)).toBeGreaterThan(0);
    expect(visibleCoverFraction(machine, cover)).toBeLessThan(1);
    run(1, machine, cover);
    expect(machine.phase()).toBe('open');
    expect(cover.t).toBe(1);

    expect(closeRisen(machine)).toBe(true);
    expect(machine.phase()).toBe('dissolving');
    run(FRAMES_TO_OPEN, machine, cover);
    // The cover waits for the pages: nothing moves until PAGES_GONE.
    expect(cover.t).toBe(1);
    machine.send({ type: 'PAGES_GONE' });
    expect(machine.phase()).toBe('covering');
    run(FRAMES_TO_OPEN - 1, machine, cover);
    expect(machine.phase()).toBe('covering');
    run(1, machine, cover);
    expect(machine.phase()).toBe('closed');
    expect(cover.t).toBe(0);
  });

  it('reverses the cover with no page when closed while it opens', () => {
    const { machine, cover } = session();
    openRisen(machine, cover);
    run(3, machine, cover);
    const reached = cover.t;
    closeRisen(machine);
    expect(machine.phase()).toBe('covering');
    expect(cover.t).toBe(reached);
    run(3, machine, cover);
    expect(machine.phase()).toBe('closed');
  });

  it('skips to the right end and lands the cover there', () => {
    const { machine, cover } = session();
    openRisen(machine, cover);
    run(2, machine, cover);
    machine.send({ type: 'SKIP' });
    expect(machine.phase()).toBe('open');
    expect(cover.t).toBe(1);
    closeRisen(machine);
    machine.send({ type: 'SKIP' });
    expect(machine.phase()).toBe('closed');
    expect(cover.t).toBe(0);
  });

  it('does nothing in the closed, open and dissolving phases', () => {
    const { machine, cover } = session();
    run(5, machine, cover);
    expect(cover.t).toBe(0);
    openRisen(machine, cover);
    machine.send({ type: 'SKIP' });
    run(5, machine, cover);
    expect(machine.phase()).toBe('open');
    closeRisen(machine);
    run(5, machine, cover);
    expect(machine.phase()).toBe('dissolving');
    expect(cover.t).toBe(1);
  });
});

describe.each([{ reducedMotion: true }, { calmMode: true }])('instant motion %o', (flags) => {
  it('opens to the list and closes without any animation frame', () => {
    setMotion(flags);
    const { machine, cover } = session();
    openRisen(machine, cover);
    expect(machine.phase()).toBe('open');
    expect(cover.t).toBe(1);
    closeRisen(machine);
    machine.send({ type: 'PAGES_GONE' });
    expect(machine.phase()).toBe('closed');
    expect(cover.t).toBe(0);
  });
});

describe('pointer rule', () => {
  it('releases the pointer on OPEN and asks for it as soon as CLOSE is accepted', () => {
    const { machine, cover } = session();
    openRisen(machine, cover);
    expect(getPointerMode()).toBe('released');
    expect(machine.inputLocked()).toBe(true);
    const requests = vi.mocked(pointer.canvas.requestPointerLock).mock.calls.length;
    closeRisen(machine);
    expect(vi.mocked(pointer.canvas.requestPointerLock).mock.calls.length).toBe(requests + 1);
    // Still locked until the cover is closed.
    expect(machine.inputLocked()).toBe(true);
    machine.send({ type: 'SKIP' });
    expect(machine.inputLocked()).toBe(false);
  });

  it('falls to "Click to resume" when the browser refuses the lock', async () => {
    const { machine, cover } = session();
    openRisen(machine, cover);
    pointer.refuse = true;
    closeRisen(machine);
    await act(async () => {
      await Promise.resolve();
    });
    expect(getPointerMode()).toBe('lost');
  });

  it('closes the book when the lock is lost while the cover opens', () => {
    const { machine, cover } = session();
    openRisen(machine, cover);
    // A lost lock reaches the session as the `lost` mode (refused request, or focus loss).
    pointer.refuse = true;
    pointer.detach();
    pointer.detach = attachPointerTarget(pointer.canvas);
    expect(getPointerMode()).toBe('lost');
    expect(machine.phase()).toBe('covering');
  });
});

describe('guards', () => {
  it('refuses OPEN while the pointer does not allow movement', () => {
    const { machine, cover } = session();
    releasePointer();
    expect(openRisen(machine, cover)).toBe(false);
    expect(machine.phase()).toBe('closed');
  });

  it('refuses OPEN while the burial ritual runs', () => {
    const { machine, cover } = session();
    vi.spyOn(ritualMachine, 'phase').mockReturnValue('writing');
    expect(openRisen(machine, cover)).toBe(false);
    expect(machine.phase()).toBe('closed');
  });

  it('refuses a second OPEN and makes the other guards see the risen mode', () => {
    detachers.push(attachRisenSession());
    expect(openRisen()).toBe(true);
    expect(currentUiMode()).toBe('risen');
    expect(openRisen()).toBe(false);
    expect(startRitual()).toBe(false);
    expect(ritualMachine.phase()).toBe('idle');
    closeAppMachine();
    expect(currentUiMode()).toBe('exploring');
  });
});
