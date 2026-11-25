import { useSyncExternalStore } from 'react';
import { currentUiMode } from '../cinematics/resurrectionSession';
import { appStore } from '../store/appStore';
import type { GraveyardStore } from '../store/graveyardStore';
import { menuMachine } from './menuMachine';
import type { MenuMachine } from './menuMachine';
import { releasePointer, requestPointer } from './pointerLock';
import { ritualMachine } from './ritualMachine';
import { canStartCinematic } from './uiMode';

/** Whether the menu is open, for components that lock input while it is out. */
export function useMenuOpen(machine: MenuMachine = menuMachine): boolean {
  return useSyncExternalStore(machine.subscribe, machine.isOpen, machine.isOpen);
}

/** The menu opens only while exploring and while no burial ritual runs. */
export function canOpenMenu(): boolean {
  return canStartCinematic(currentUiMode()) && ritualMachine.phase() === 'idle';
}

/** Opens the menu and frees the cursor. Refused, silently, in every other mode. */
export function openMenu(machine: MenuMachine = menuMachine): boolean {
  if (machine.isOpen() || !canOpenMenu()) return false;
  machine.open();
  releasePointer();
  return true;
}

/**
 * Closes the menu, drops an import that waited for confirmation and asks for the pointer again
 * (the click or key press is a user gesture); a refusal falls to "Click to resume".
 */
export function closeMenu(machine: MenuMachine = menuMachine, store: GraveyardStore = appStore): boolean {
  if (!machine.close()) return false;
  store.getState().cancelImport();
  requestPointer();
  return true;
}

/**
 * Closes the menu to show the plain pages. Like closeMenu but the pointer is not requested: the plain\n * pages need the cursor free, and the caller asks for the pointer when it returns to the scene.\n */
export function closeMenuForPlain(machine: MenuMachine = menuMachine, store: GraveyardStore = appStore): boolean {
  if (!machine.close()) return false;
  store.getState().cancelImport();
  return true;
}

/** Opens the menu when it is closed and closes it when it is open. */
export function toggleMenu(machine: MenuMachine = menuMachine): boolean {
  return machine.isOpen() ? closeMenu(machine) : openMenu(machine);
}
