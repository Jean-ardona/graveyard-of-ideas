import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Project } from '../domain';
import RisenBook from '../grimoire/RisenBook';
import { createRisenMachine } from '../interaction/risenMachine';
import { appStore } from '../store/appStore';
import { COPY } from '../ui/copy';
import { makeProject } from './risenFixtures';

let saved: Project[];

function confirming() {
  act(() => {
    appStore.setState((state) => ({
      data: {
        ...state.data,
        prefs: { ...state.data.prefs, reducedMotion: true },
        projects: [makeProject('a', 'resurrected', 'Lantern')],
      },
    }));
  });
  const machine = createRisenMachine();
  machine.send({ type: 'OPEN' });
  render(<RisenBook machine={machine} />);
  act(() => {
    machine.send({ type: 'COVER_OPENED' });
  });
  fireEvent.click(screen.getByRole('button', { name: /Lantern/ }));
  fireEvent.click(screen.getByRole('button', { name: COPY.risen.deleteAction }));
  return machine;
}

beforeEach(() => {
  saved = appStore.getState().data.projects;
});
afterEach(() => {
  cleanup();
  act(() => {
    appStore.setState((state) => ({
      data: { ...state.data, prefs: { ...state.data.prefs, reducedMotion: false }, projects: saved },
    }));
  });
});

describe('risen confirmation page', () => {
  it('focuses "Keep it" and never deletes on a key', () => {
    const machine = confirming();
    expect(machine.state.view).toBe('confirm');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: COPY.risen.keep }));
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(appStore.getState().data.projects).toHaveLength(1);
  });

  it('"Keep it" and Escape return to the detail page without a change', () => {
    const machine = confirming();
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.keep }));
    expect(machine.state.view).toBe('detail');
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.deleteAction }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(machine.state.view).toBe('detail');
    expect(appStore.getState().data.projects).toHaveLength(1);
  });

  it('deletes only on a click on the Delete button and returns to the list', () => {
    const machine = confirming();
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.confirmDelete }));
    expect(appStore.getState().data.projects).toEqual([]);
    expect(machine.state.view).toBe('list');
  });
});