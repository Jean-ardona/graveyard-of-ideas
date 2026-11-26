import { useSyncExternalStore } from 'react';
import { useReadingPhase } from '../book';
import { useResurrecting } from '../cinematics/resurrectionSession';
import { getPageOpen, subscribePageOpen } from '../ui/summon/pageOpenSignal';
import { useMenuOpen } from './menuSession';
import { sceneFrozen } from './sceneFreeze';
import { useRitualPhase } from './ritualSession';
import { uiModeForPhase } from './uiMode';

/**
 * Whether the 3D scene is paused: a summoned page is open, no cinematic runs and the menu is closed.
 * The three cinematic sources are the grave opening and closing (the book machine), the burial cinematic
 * (the ritual machine) and the resurrection.
 */
export function useSceneFrozen(): boolean {
  const pageOpen = useSyncExternalStore(subscribePageOpen, getPageOpen, getPageOpen);
  const bookMode = uiModeForPhase(useReadingPhase());
  const ritualPhase = useRitualPhase();
  const resurrecting = useResurrecting();
  const paused = useMenuOpen();
  const cinematicActive =
    bookMode === 'openingGrave' || bookMode === 'closingGrave' || ritualPhase === 'cinematic' || resurrecting;
  return sceneFrozen({ pageOpen, cinematicActive, paused });
}
