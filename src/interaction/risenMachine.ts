import { uiModeForRisenPhase } from './uiMode';
import type { UiMode } from './uiMode';

export type RisenPhase = 'closed' | 'opening' | 'open' | 'dissolving' | 'covering';
export type RisenView = 'list' | 'detail' | 'confirm';
export type RisenSection = 'resurrected' | 'accomplished';
/** Why a delete failed, for the calm line on the detail page. */
export type RisenError = 'not_found' | 'quota_exceeded' | 'unavailable';

export interface RisenState {
  phase: RisenPhase;
  view: RisenView;
  section: RisenSection;
  selectedId: string | null;
  /** The project that rested again, until the cover is closed. Handed out once by `takeReveal`. */
  revealId: string | null;
  error: RisenError | null;
  deleting: boolean;
}

export type RisenEvent =
  | { type: 'SET_SECTION'; section: RisenSection }
  | { type: 'SELECT' | 'REST_SAVED'; id: string }
  | { type: 'DELETE_FAILED'; error: RisenError }
  | {
      type:
        | 'OPEN'
        | 'COVER_OPENED'
        | 'BACK'
        | 'ASK_DELETE'
        | 'CANCEL_DELETE'
        | 'CONFIRM_DELETE'
        | 'DELETE_OK'
        | 'CLOSE'
        | 'PAGES_GONE'
        | 'COVER_CLOSED'
        | 'SKIP';
    };

/**
 * What the caller must do after an event. `ignored` changes nothing; `delete` asks for the real
 * removal and is produced only by CONFIRM_DELETE on the confirmation page.
 */
export type RisenEffect = { kind: 'ignored' } | { kind: 'applied' } | { kind: 'delete'; id: string };

export interface RisenMachine {
  /** Mutable record, created once. Read it; never replace it. */
  readonly state: RisenState;
  send(event: RisenEvent): RisenEffect;
  phase(): RisenPhase;
  uiMode(): UiMode;
  inputLocked(): boolean;
  pointerReleased(): boolean;
  /** The project to reveal after the cover closed, exactly once; null when there is none. */
  takeReveal(): string | null;
  /** Calls `listener` after every discrete change. */
  subscribe(listener: () => void): () => void;
  /** Grows with every discrete change; a snapshot for `useSyncExternalStore`. */
  version(): number;
}

const IGNORED: RisenEffect = { kind: 'ignored' };
const APPLIED: RisenEffect = { kind: 'applied' };

function isSection(value: unknown): value is RisenSection {
  return value === 'resurrected' || value === 'accomplished';
}

export function createRisenMachine(): RisenMachine {
  const state: RisenState = {
    phase: 'closed',
    view: 'list',
    section: 'resurrected',
    selectedId: null,
    revealId: null,
    error: null,
    deleting: false,
  };
  /** The reveal of a book that has just closed; `state.revealId` is null once the phase is `closed`. */
  let revealOut: string | null = null;
  const listeners = new Set<() => void>();
  let version = 0;

  function resetView(): void {
    state.view = 'list';
    state.selectedId = null;
    state.deleting = false;
    state.error = null;
  }

  function land(): void {
    if (state.revealId !== null) revealOut = state.revealId;
    state.phase = 'closed';
    state.revealId = null;
    resetView();
  }

  function apply(event: RisenEvent): RisenEffect {
    const { phase, view } = state;
    const inList = phase === 'open' && view === 'list';
    const inDetail = phase === 'open' && view === 'detail';
    switch (event.type) {
      case 'OPEN':
        if (phase !== 'closed') return IGNORED;
        state.phase = 'opening';
        state.section = 'resurrected';
        state.revealId = null;
        revealOut = null;
        resetView();
        return APPLIED;
      case 'COVER_OPENED':
        if (phase !== 'opening') return IGNORED;
        state.phase = 'open';
        return APPLIED;
      case 'SET_SECTION':
        if (!inList || !isSection(event.section)) return IGNORED;
        state.section = event.section;
        return APPLIED;
      case 'SELECT':
        if (!inList || typeof event.id !== 'string' || event.id === '') return IGNORED;
        state.view = 'detail';
        state.selectedId = event.id;
        state.error = null;
        return APPLIED;
      case 'BACK':
        if (!inDetail) return IGNORED;
        state.view = 'list';
        state.selectedId = null;
        state.error = null;
        return APPLIED;
      case 'ASK_DELETE':
        if (!inDetail) return IGNORED;
        state.view = 'confirm';
        state.error = null;
        return APPLIED;
      case 'CANCEL_DELETE':
        if (phase !== 'open' || view !== 'confirm' || state.deleting) return IGNORED;
        state.view = 'detail';
        return APPLIED;
      case 'CONFIRM_DELETE':
        if (phase !== 'open' || view !== 'confirm' || state.deleting || state.selectedId === null) return IGNORED;
        state.deleting = true;
        return { kind: 'delete', id: state.selectedId };
      case 'DELETE_OK':
        if (phase !== 'open' || !state.deleting) return IGNORED;
        state.deleting = false;
        state.view = 'list';
        state.selectedId = null;
        state.error = null;
        return APPLIED;
      case 'DELETE_FAILED':
        if (phase !== 'open' || !state.deleting) return IGNORED;
        state.deleting = false;
        state.view = 'detail';
        state.error = event.error;
        return APPLIED;
      case 'REST_SAVED':
        if (!inDetail || typeof event.id !== 'string' || event.id === '' || state.selectedId !== event.id) return IGNORED;
        state.phase = 'dissolving';
        state.revealId = event.id;
        return APPLIED;
      case 'CLOSE':
        if (phase === 'open') {
          state.phase = 'dissolving';
          state.deleting = false;
          return APPLIED;
        }
        if (phase === 'opening') {
          state.phase = 'covering';
          return APPLIED;
        }
        return IGNORED;
      case 'PAGES_GONE':
        if (phase !== 'dissolving') return IGNORED;
        state.phase = 'covering';
        return APPLIED;
      case 'COVER_CLOSED':
        if (phase !== 'covering') return IGNORED;
        land();
        return APPLIED;
      case 'SKIP':
        if (phase === 'opening') {
          state.phase = 'open';
          return APPLIED;
        }
        if (phase === 'dissolving' || phase === 'covering') {
          land();
          return APPLIED;
        }
        return IGNORED;
    }
  }

  return {
    state,
    send(event) {
      const effect = apply(event);
      if (effect.kind !== 'ignored') {
        version += 1;
        listeners.forEach((listener) => listener());
      }
      return effect;
    },
    phase: () => state.phase,
    uiMode: () => uiModeForRisenPhase(state.phase),
    inputLocked: () => state.phase !== 'closed',
    pointerReleased: () => state.phase === 'opening' || state.phase === 'open',
    takeReveal() {
      const id = state.revealId ?? revealOut;
      state.revealId = null;
      revealOut = null;
      return id;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,
  };
}

/** The one machine of the app. */
export const risenMachine = createRisenMachine();

export type RisenKeyEvent = 'LAND' | 'CANCEL_DELETE' | 'BACK' | 'CLOSE' | 'SKIP';

/**
 * Maps a key press to an event of the book of the risen, or null when it means nothing here.
 * While a page is on screen (`open`) and has not landed, Escape, Enter and Space only land it.
 * After landing, Escape steps back one level: the confirmation page, the detail page, the list,
 * then closing; during the cover movement it skips. No key ever confirms a delete: only the click
 * on the "Delete" button does.
 */
export function routeRisenKey(key: string, phase: RisenPhase, view: RisenView, landed: boolean): RisenKeyEvent | null {
  if (phase === 'open' && !landed && (key === 'Escape' || key === 'Enter' || key === ' ')) return 'LAND';
  if (key !== 'Escape') return null;
  switch (phase) {
    case 'opening':
      return 'CLOSE';
    case 'open':
      if (view === 'confirm') return 'CANCEL_DELETE';
      return view === 'detail' ? 'BACK' : 'CLOSE';
    case 'dissolving':
    case 'covering':
      return 'SKIP';
    case 'closed':
      return null;
  }
}
