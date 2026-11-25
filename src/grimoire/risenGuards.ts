import { allocateSlot } from '../domain';
import type { Project } from '../domain';
import { errorMessage } from '../ui/copy';

/**
 * Guards for the actions of the book of the risen. They mirror the domain rules so a button
 * can be hidden or replaced by a calm line; the domain stays the authority and still refuses.
 */

/** Honor applies to a resurrected project only. */
export function canHonor(project: Project): boolean {
  return project.status === 'resurrected';
}

/** Let it rest needs a resurrected project and a free tomb. */
export function canRestAgain(project: Project, projects: Project[]): boolean {
  return project.status === 'resurrected' && allocateSlot(projects) !== null;
}

/** Any project in the book can be deleted, after its confirmation page. */
export function canDelete(_project: Project): boolean {
  return true;
}

/** The calm line shown instead of Let it rest when no tomb is free, or null. */
export function restAgainNotice(projects: Project[]): string | null {
  return allocateSlot(projects) === null ? errorMessage('graveyard_full') : null;
}
