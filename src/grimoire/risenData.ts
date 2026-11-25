import { maxLengthOf } from '../domain';
import { appStore } from '../store/appStore';
import type { GraveyardStore } from '../store/graveyardStore';
import { errorMessage } from '../ui/copy';
import { canRestAgain, restAgainNotice } from './risenGuards';

/** What an action of the book answers: done, or a calm line for the page. */
export type RisenActionResult = { ok: true } | { ok: false; message: string };

const DONE: RisenActionResult = { ok: true };

/**
 * The data part of "Let it rest": checks the guard and the optional new reason, saves `restAgain`,
 * then saves the reason when typed. Nothing is called when the guard is false; a full graveyard
 * answers with the calm line. Shows nothing and plays nothing: callers add any reveal.
 */
export function restProjectData(id: string, reason: string, store: GraveyardStore = appStore): RisenActionResult {
  const { projects } = store.getState().data;
  const project = projects.find((candidate) => candidate.id === id);
  if (project === undefined) return { ok: false, message: errorMessage('not_found') };
  if (!canRestAgain(project, projects)) {
    const notice = restAgainNotice(projects);
    return { ok: false, message: notice ?? errorMessage('invalid_transition') };
  }
  const newReason = reason.trim();
  if (newReason.length > maxLengthOf('abandonReason')) return { ok: false, message: errorMessage('too_long') };
  const rested = store.getState().restAgain(id);
  if (!rested.ok) return { ok: false, message: errorMessage(rested.error) };
  if (newReason !== '') store.getState().editProject(id, { abandonReason: newReason });
  return DONE;
}

/** Marks a resurrected project as accomplished; the optional result and link are kept when given. */
export function honorProject(
  id: string,
  input: { result: string; resultLink: string },
  store: GraveyardStore = appStore,
): RisenActionResult {
  const result = store.getState().honor(id, input);
  return result.ok ? DONE : { ok: false, message: errorMessage(result.error) };
}
