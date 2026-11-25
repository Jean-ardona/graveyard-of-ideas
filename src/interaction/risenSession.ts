import { useSyncExternalStore } from 'react';
import { createRisenCover, coverAngle, pagesAllowed, tickRisenCover } from '../cinematics/risenCover';
import type { RisenCoverState } from '../cinematics/risenCover';
import { currentUiMode, wantsInstantSequence } from '../cinematics/resurrectionSession';
import { honorProject, restProjectData } from '../grimoire/risenData';
import type { RisenActionResult } from '../grimoire/risenData';
import { appStore } from '../store/appStore';
import type { GraveyardStore } from '../store/graveyardStore';
import { allowsMovement, getPointerMode, releasePointer, requestPointer, subscribePointerMode } from './pointerLock';
import { clearRevealPending, markRevealPending } from './revealPending';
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
 * Hands a project that rested again to the burial driver, in the step the cover closes, so input is never
 * unlocked in between. When the reveal is refused or the project no longer rests, its tomb book is shown again.
 */
function handOffReveal(machine: RisenMachine, store: GraveyardStore): void {
  const id = machine.takeReveal();
  if (id === null) return;
  const resting = store.getState().data.projects.some((project) => project.id === id && project.status === 'resting');
  if (resting) ritualMachine.send({ type: 'REVEAL', projectId: id });
  if (!resting || ritualMachine.state.projectId !== id) clearRevealPending(id);
}
/**
 * Wires the machine to the cover and the pointer: keeps the cover state in line with the phase
 * (so a skip or a reload lands on the right end), closes the cover at once in instant mode, and
 * closes the book when the pointer lock is lost while the cover opens. Returns a function that detaches it.
 */
export function attachRisenSession(
  machine: RisenMachine = risenMachine,
  cover: RisenCoverState = risenCover,
  store: GraveyardStore = appStore,
): () => void {
  let previous = machine.phase();
  const detachMachine = machine.subscribe(() => {
    const was = previous;
    const now = machine.phase();
    previous = now;
    if (was === now) return;
    if (now === 'open') tickRisenCover(cover, 'open', 0, true);
    if (now === 'closed') {
      tickRisenCover(cover, 'close', 0, true);
      handOffReveal(machine, store);
    }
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
/**
 * Moves a resurrected project back to a free tomb. Order: the data part (guard, optional new reason,
 * `restAgain`, reason), then hide the tomb's book until the reveal, then REST_SAVED.
 */
export function letProjectRest(
  id: string,
  reason: string,
  machine: RisenMachine = risenMachine,
  store: GraveyardStore = appStore,
): RisenActionResult {
  const outcome = restProjectData(id, reason, store);
  if (!outcome.ok) return outcome;
  markRevealPending(id);
  if (machine.send({ type: 'REST_SAVED', id }).kind === 'ignored') clearRevealPending(id);
  return outcome;
}

export { honorProject };
export type { RisenActionResult };
/** Removes the selected project after the confirmation page, and reports the outcome to the machine. */
export function deleteSelected(machine: RisenMachine = risenMachine, store: GraveyardStore = appStore): void {
  const effect = machine.send({ type: 'CONFIRM_DELETE' });
  if (effect.kind !== 'delete') return;
  const result = store.getState().remove(effect.id);
  machine.send(result.ok ? { type: 'DELETE_OK' } : { type: 'DELETE_FAILED', error: result.error });
}
