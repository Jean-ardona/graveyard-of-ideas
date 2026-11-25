import { useSyncExternalStore } from 'react';
import { createRisenCover, coverAngle, pagesAllowed, tickRisenCover } from '../cinematics/risenCover';
import type { RisenCoverState } from '../cinematics/risenCover';
import { currentUiMode, wantsInstantSequence } from '../cinematics/resurrectionSession';
import { allowsMovement, getPointerMode, releasePointer, requestPointer, subscribePointerMode } from './pointerLock';
import { risenMachine } from './risenMachine';
import type { RisenMachine, RisenPhase } from './risenMachine';
import { ritualMachine } from './ritualMachine';
import { canOpenRisen } from './uiMode';

/** The one cover of the app, mutated in place by the frame loop and the session. */
export const risenCover: RisenCoverState = createRisenCover();

/** Phase of the book of the risen, for components that lock input while it is out. */
export function useRisenPhase(machine: RisenMachine = risenMachine): RisenPhase {
  return useSyncExternalStore(machine.subscribe, machine.phase, machine.phase);
}

/**
 * Opens the book of the risen from the stand. Refused, silently, in every mode but exploring, while
 * the pointer does not allow movement and while a burial ritual runs. On acceptance the pointer is
 * released; with reduced animations or calm mode the cover lands at once.
 */
export function openRisen(machine: RisenMachine = risenMachine, cover: RisenCoverState = risenCover): boolean {
  const allowed =
    canOpenRisen({ mode: currentUiMode(), pointerAllowsMovement: allowsMovement(getPointerMode()) }) &&
    ritualMachine.phase() === 'idle';
  if (!allowed) return false;
  if (machine.send({ type: 'OPEN' }).kind === 'ignored') return false;
  releasePointer();
  if (wantsInstantSequence()) {
    tickRisenCover(cover, 'open', 0, true);
    machine.send({ type: 'COVER_OPENED' });
  }
  return true;
}

/**
 * Closes the book: the pages dissolve, then the cover closes, then walking returns. The pointer is
 * requested as soon as the close is accepted (the key press is a user gesture); a refusal falls to "Click to resume".
 */
export function closeRisen(machine: RisenMachine = risenMachine): boolean {
  if (machine.send({ type: 'CLOSE' }).kind === 'ignored') return false;
  requestPointer();
  return true;
}

/**
 * Advances the cover by one frame while it moves, and reports its two ends to the machine.
 * Does nothing in any other phase.
 */
export function stepRisenCover(
  dt: number,
  machine: RisenMachine = risenMachine,
  cover: RisenCoverState = risenCover,
): void {
  const phase = machine.phase();
  if (phase === 'opening') {
    tickRisenCover(cover, 'open', dt, false);
    if (pagesAllowed(cover)) machine.send({ type: 'COVER_OPENED' });
  } else if (phase === 'covering') {
    tickRisenCover(cover, 'close', dt, false);
    if (cover.t === 0) machine.send({ type: 'COVER_CLOSED' });
  }
}

/** Open fraction of the cover for the phase, eased while it moves. */
export function visibleCoverFraction(machine: RisenMachine = risenMachine, cover: RisenCoverState = risenCover): number {
  switch (machine.phase()) {
    case 'closed':
      return 0;
    case 'open':
    case 'dissolving':
      return 1;
    case 'opening':
    case 'covering':
      return coverAngle(cover);
  }
}

/**
 * Wires the machine to the cover and the pointer: keeps the cover state in line with the phase
 * (so a skip or a reload lands on the right end), closes the cover at once in instant mode, and
 * closes the book when the pointer lock is lost while the cover opens. Returns a function that detaches it.
 */
export function attachRisenSession(
  machine: RisenMachine = risenMachine,
  cover: RisenCoverState = risenCover,
): () => void {
  let previous = machine.phase();
  const detachMachine = machine.subscribe(() => {
    const was = previous;
    const now = machine.phase();
    previous = now;
    if (was === now) return;
    if (now === 'open') tickRisenCover(cover, 'open', 0, true);
    if (now === 'closed') tickRisenCover(cover, 'close', 0, true);
    if (now === 'covering' && was !== 'opening') tickRisenCover(cover, 'open', 0, true);
    if (now === 'covering' && wantsInstantSequence()) {
      tickRisenCover(cover, 'close', 0, true);
      machine.send({ type: 'COVER_CLOSED' });
    }
  });
  const detachPointer = subscribePointerMode(() => {
    if (machine.phase() === 'opening' && getPointerMode() === 'lost') closeRisen(machine);
  });
  return () => {
    detachMachine();
    detachPointer();
  };
}
