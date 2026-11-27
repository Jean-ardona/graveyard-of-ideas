import { describe, expect, it } from 'vitest';
import { canOpenBook, canOpenRisen, canStartResurrection, canStartRitual, uiModeForRisenPhase } from '../interaction/uiMode';
import type { UiMode } from '../interaction/uiMode';

const MODES: UiMode[] = ['exploring', 'openingGrave', 'reading', 'closingGrave', 'burying', 'resurrecting', 'risen', 'intro', 'paused'];

describe('uiMode and the book of the risen', () => {
  it('shows risen for every phase but closed', () => {
    expect(uiModeForRisenPhase('closed')).toBe('exploring');
    for (const phase of ['opening', 'open', 'dissolving', 'covering'] as const) {
      expect(uiModeForRisenPhase(phase)).toBe('risen');
    }
  });

  it('accepts OPEN only while exploring and free to walk', () => {
    for (const mode of MODES) {
      expect(canOpenRisen({ mode, pointerAllowsMovement: true })).toBe(mode === 'exploring');
      expect(canOpenRisen({ mode, pointerAllowsMovement: false })).toBe(false);
    }
  });

  it('refuses a tomb book, the ritual and a resurrection while the risen book is open', () => {
    expect(canOpenBook({ mode: 'risen', pointerAllowsMovement: true, projectResting: true, playerInFront: true })).toBe(false);
    expect(canStartRitual({ mode: 'risen', pointerAllowsMovement: true, slotFree: true, bookOpen: false })).toBe(false);
    expect(canStartResurrection({ mode: 'risen', ritualPhase: 'idle', projectResting: true, resurrecting: false })).toBe(false);
  });
});
