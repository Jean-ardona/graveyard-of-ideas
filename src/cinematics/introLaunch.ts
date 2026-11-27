import { canStartCinematic } from '../interaction/uiMode';
import { ritualMachine } from '../interaction/ritualMachine';
import { appStore } from '../store/appStore';
import type { GraveyardStore } from '../store/graveyardStore';
import { requestIntro } from './introSession';
import { currentUiMode } from './resurrectionSession';

/**
 * Starts the guardian intro. Refused, silently, unless the player is exploring and no burial ritual runs.
 * On acceptance the seen flag is saved at once, so a reload in the middle of the intro never replays it.
 */
export function launchIntro(store: GraveyardStore = appStore): boolean {
  if (!canStartCinematic(currentUiMode()) || ritualMachine.phase() !== 'idle') return false;
  if (!requestIntro()) return false;
  store.getState().setIntroSeen(true);
  return true;
}
