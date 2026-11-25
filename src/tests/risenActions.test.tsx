/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Project } from '../domain';
import RisenBook from '../grimoire/RisenBook';
import { clearRevealPending, isRevealPending, resetRevealPending } from '../interaction/revealPending';
import { createRisenMachine } from '../interaction/risenMachine';
import type { RisenMachine } from '../interaction/risenMachine';
import { attachRisenSession, deleteSelected, honorProject, letProjectRest } from '../interaction/risenSession';
import { createRisenCover } from '../cinematics/risenCover';
import { createRitualMachine, ritualMachine } from '../interaction/ritualMachine';
import { createGraveyardStore } from '../store/graveyardStore';
import { STORAGE_KEY } from '../store/persistence';
import type { StorageLike } from '../store/persistence';
import { appStore } from '../store/appStore';
import { COPY, errorMessage } from '../ui/copy';
import { MAX_SLOTS } from '../domain';
import { makeProject } from './risenFixtures';

function fakeStorage(): StorageLike & { writes: () => number } {
  const items = new Map<string, string>();
  let writes = 0;
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      writes += 1;
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
    writes: () => writes,
  };
}

/** A store holding exactly `projects`, saved through a fake adapter that counts its writes. */
function storeWith(projects: Project[]) {
  const storage = fakeStorage();
  const store = createGraveyardStore(storage);
  store.setState((state) => ({ data: { ...state.data, projects, seeded: true } }));
  return { store, storage };
}

const full = (): Project[] => Array.from({ length: MAX_SLOTS }, (_, i) => makeProject(`r${i}`, 'resting', `Rest ${i}`, i));

function readyMachine(): RisenMachine {
  const machine = createRisenMachine();
  machine.send({ type: 'OPEN' });
  machine.send({ type: 'COVER_OPENED' });
  machine.send({ type: 'SELECT', id: 'a' });
  return machine;
}

afterEach(() => {
  cleanup();
  resetRevealPending();
  ritualMachine.send({ type: 'DONE' });
});

describe('letProjectRest', () => {
  it('saves before the flag, the reason and the machine change, and keeps identity', () => {
    const { store, storage } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = readyMachine();
    const before = storage.writes();
    let writesAtSaved = -1;
    machine.subscribe(() => {
      writesAtSaved = storage.writes();
    });
    const result = letProjectRest('a', '  Lost the thread  ', machine, store);
    expect(result).toEqual({ ok: true });
    expect(writesAtSaved).toBeGreaterThan(before);
    const rested = store.getState().data.projects[0];
    expect(rested).toMatchObject({ id: 'a', status: 'resting', title: 'Lantern', abandonReason: 'Lost the thread' });
    expect(rested?.slot).toBeDefined();
    expect(isRevealPending('a')).toBe(true);
    expect(machine.state).toMatchObject({ phase: 'dissolving', revealId: 'a' });
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}').projects[0].status).toBe('resting');
  });

  it('does not require a reason', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    expect(letProjectRest('a', '', readyMachine(), store)).toEqual({ ok: true });
    expect(store.getState().data.projects[0]?.abandonReason).toBeUndefined();
  });

  it('changes nothing and shows the calm line when the graveyard is full', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern'), ...full()]);
    const machine = readyMachine();
    const projects = store.getState().data.projects;
    expect(letProjectRest('a', 'x', machine, store)).toEqual({ ok: false, message: errorMessage('graveyard_full') });
    expect(store.getState().data.projects).toBe(projects);
    expect(isRevealPending('a')).toBe(false);
    expect(machine.phase()).toBe('open');
  });

  it('stops before restAgain on an over-long reason and on an unknown or wrong-status project', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern'), makeProject('b', 'accomplished', 'Done')]);
    const projects = store.getState().data.projects;
    expect(letProjectRest('a', 'x'.repeat(5000), readyMachine(), store)).toEqual({ ok: false, message: errorMessage('too_long') });
    expect(letProjectRest('b', '', readyMachine(), store).ok).toBe(false);
    expect(letProjectRest('zz', '', readyMachine(), store)).toEqual({ ok: false, message: errorMessage('not_found') });
    expect(store.getState().data.projects).toBe(projects);
  });
});

describe('reveal hand-off', () => {
  function closeBook(machine: RisenMachine): void {
    machine.send({ type: 'PAGES_GONE' });
    machine.send({ type: 'COVER_CLOSED' });
  }

  it('sends REVEAL exactly once, in the step the cover closes', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = readyMachine();
    const detach = attachRisenSession(machine, createRisenCover(), store);
    letProjectRest('a', '', machine, store);
    expect(ritualMachine.phase()).toBe('idle');
    closeBook(machine);
    expect(ritualMachine.state).toMatchObject({ phase: 'cinematic', committed: true, projectId: 'a' });
    expect(isRevealPending('a')).toBe(true);
    expect(machine.takeReveal()).toBeNull();
    detach();
  });

  it('shows the book again when the reveal is refused', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = readyMachine();
    const detach = attachRisenSession(machine, createRisenCover(), store);
    letProjectRest('a', '', machine, store);
    const other = createRitualMachine();
    expect(other.phase()).toBe('idle');
    ritualMachine.send({ type: 'REVEAL', projectId: 'busy' });
    closeBook(machine);
    expect(ritualMachine.state.projectId).toBe('busy');
    expect(isRevealPending('a')).toBe(false);
    detach();
  });

  it('lands on the reveal when the close is skipped', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = readyMachine();
    const detach = attachRisenSession(machine, createRisenCover(), store);
    letProjectRest('a', '', machine, store);
    machine.send({ type: 'SKIP' });
    expect(machine.phase()).toBe('closed');
    expect(ritualMachine.state.projectId).toBe('a');
    detach();
  });
});

describe('honorProject', () => {
  it('saves first and keeps the optional result and link', () => {
    const { store, storage } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const before = storage.writes();
    expect(honorProject('a', { result: 'It shipped', resultLink: 'https://example.com' }, store)).toEqual({ ok: true });
    expect(storage.writes()).toBeGreaterThan(before);
    expect(store.getState().data.projects[0]).toMatchObject({
      status: 'accomplished',
      result: 'It shipped',
      resultLink: 'https://example.com',
    });
  });

  it('refuses an unsafe link inline and a project that is not resurrected', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern'), makeProject('b', 'accomplished', 'Done')]);
    const projects = store.getState().data.projects;
    expect(honorProject('a', { result: '', resultLink: 'javascript:alert(1)' }, store)).toEqual({
      ok: false,
      message: errorMessage('invalid_link'),
    });
    expect(honorProject('b', { result: '', resultLink: '' }, store).ok).toBe(false);
    expect(store.getState().data.projects).toBe(projects);
  });
});

describe('deleteSelected', () => {
  function confirming(store: ReturnType<typeof storeWith>['store']): RisenMachine {
    const machine = readyMachine();
    machine.send({ type: 'ASK_DELETE' });
    expect(store.getState().data.projects.length).toBeGreaterThan(0);
    return machine;
  }

  it('removes after the flush and returns to the list', () => {
    const { store, storage } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = confirming(store);
    const before = storage.writes();
    deleteSelected(machine, store);
    expect(storage.writes()).toBeGreaterThan(before);
    expect(store.getState().data.projects).toEqual([]);
    expect(machine.state).toMatchObject({ view: 'list', selectedId: null, deleting: false });
  });

  it('does nothing outside the confirmation page', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = readyMachine();
    deleteSelected(machine, store);
    expect(store.getState().data.projects).toHaveLength(1);
  });

  it('returns to the detail page with the error when the project is already gone', () => {
    const { store } = storeWith([makeProject('a', 'resurrected', 'Lantern')]);
    const machine = confirming(store);
    store.setState((state) => ({ data: { ...state.data, projects: [] } }));
    deleteSelected(machine, store);
    expect(machine.state).toMatchObject({ view: 'detail', error: 'not_found', deleting: false });
  });
});

describe('RisenActions in the page', () => {
  let saved: Project[];
  beforeEach(() => {
    saved = appStore.getState().data.projects;
    act(() => {
      appStore.setState((state) => ({
        data: {
          ...state.data,
          prefs: { ...state.data.prefs, reducedMotion: true },
          projects: [makeProject('a', 'resurrected', 'Lantern'), makeProject('c', 'accomplished', 'Bell')],
        },
      }));
    });
  });
  afterEach(() => {
    act(() => {
      appStore.setState((state) => ({
        data: { ...state.data, prefs: { ...state.data.prefs, reducedMotion: false }, projects: saved },
      }));
    });
    clearRevealPending('a');
  });

  function openDetail(): RisenMachine {
    const machine = createRisenMachine();
    machine.send({ type: 'OPEN' });
    render(<RisenBook machine={machine} />);
    act(() => {
      machine.send({ type: 'COVER_OPENED' });
    });
    fireEvent.click(screen.getByRole('button', { name: /Lantern/ }));
    return machine;
  }

  it('shows Honor and Let it rest on a resurrected project and only Delete on an accomplished one', () => {
    openDetail();
    expect(screen.getByRole('button', { name: COPY.risen.honor })).toBeTruthy();
    expect(screen.getByRole('button', { name: COPY.risen.rest })).toBeTruthy();
    expect(screen.getByRole('button', { name: COPY.risen.deleteAction })).toBeTruthy();
    cleanup();
    const machine = createRisenMachine();
    machine.send({ type: 'OPEN' });
    render(<RisenBook machine={machine} />);
    act(() => {
      machine.send({ type: 'COVER_OPENED' });
      machine.send({ type: 'SET_SECTION', section: 'accomplished' });
    });
    fireEvent.click(screen.getByRole('button', { name: /Bell/ }));
    expect(screen.queryByRole('button', { name: COPY.risen.honor })).toBeNull();
    expect(screen.queryByRole('button', { name: COPY.risen.rest })).toBeNull();
    expect(screen.getByRole('button', { name: COPY.risen.deleteAction })).toBeTruthy();
  });

  it('honors in place: the page stays on the project with its new status', () => {
    openDetail();
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.honor }));
    expect(appStore.getState().data.projects[0]?.status).toBe('accomplished');
    expect(screen.getByTestId('risen-line').textContent).toBe(COPY.risen.honored);
    expect(screen.queryByRole('button', { name: COPY.risen.honor })).toBeNull();
  });

  it('replaces Let it rest with the calm line when no tomb is free', () => {
    act(() => {
      appStore.setState((state) => ({
        data: { ...state.data, projects: [makeProject('a', 'resurrected', 'Lantern'), ...full()] },
      }));
    });
    openDetail();
    expect(screen.queryByRole('button', { name: COPY.risen.rest })).toBeNull();
    expect(screen.getByTestId('risen-rest-notice').textContent).toBe(errorMessage('graveyard_full'));
  });

  it('lets it rest from the page: the book dissolves and the project rests', () => {
    const machine = openDetail();
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.rest }));
    expect(appStore.getState().data.projects[0]?.status).toBe('resting');
    expect(machine.phase()).not.toBe('open');
    expect(machine.state.revealId ?? 'a').toBe('a');
  });
});