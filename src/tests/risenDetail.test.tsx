import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Project } from '../domain';
import RisenBook from '../grimoire/RisenBook';
import { createRisenMachine } from '../interaction/risenMachine';
import { appStore } from '../store/appStore';
import { COPY } from '../ui/copy';
import { makeProject } from './risenFixtures';

let saved: Project[];

function open(project: Project) {
  act(() => {
    appStore.setState((state) => ({
      data: { ...state.data, prefs: { ...state.data.prefs, reducedMotion: true }, projects: [project] },
    }));
  });
  const machine = createRisenMachine();
  machine.send({ type: 'OPEN' });
  render(<RisenBook machine={machine} />);
  act(() => {
    machine.send({ type: 'COVER_OPENED' });
    if (project.status === 'accomplished') machine.send({ type: 'SET_SECTION', section: 'accomplished' });
  });
  fireEvent.click(screen.getByRole('button', { name: new RegExp(project.title) }));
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

describe('risen detail page', () => {
  it('shows the title and status read-only and six editable fields', () => {
    open(makeProject('a', 'resurrected', 'Lantern'));
    expect(screen.getByRole('heading', { name: 'Lantern' })).toBeTruthy();
    expect(screen.getAllByRole('textbox').filter((box) => box.id.startsWith('book-a-'))).toHaveLength(6);
    expect(document.querySelector('input[value="Lantern"]')).toBeNull();
  });

  it('saves each edit through editProject', () => {
    open(makeProject('a', 'resurrected', 'Lantern'));
    fireEvent.change(screen.getByLabelText(COPY.grimoire.detailNotes), { target: { value: 'Remember the map' } });
    fireEvent.change(screen.getByLabelText(COPY.book.nextAction), { target: { value: 'Draw one room' } });
    fireEvent.change(screen.getByLabelText(COPY.risen.epitaph), { target: { value: 'It glowed' } });
    expect(appStore.getState().data.projects[0]).toMatchObject({
      notes: 'Remember the map',
      nextAction: 'Draw one room',
      epitaph: 'It glowed',
    });
  });

  it('keeps the last saved description when it is emptied', () => {
    open(makeProject('a', 'resurrected', 'Lantern'));
    fireEvent.change(screen.getByLabelText(COPY.book.idea), { target: { value: '' } });
    expect(appStore.getState().data.projects[0]?.description).toBe('An idea');
    expect(screen.getByRole('alert').textContent).toBe(COPY.book.descriptionEmpty);
  });

  it('shows the result and link of an accomplished project', () => {
    open({ ...makeProject('a', 'accomplished', 'Lantern'), result: 'It shipped', resultLink: 'https://example.com' });
    expect(screen.getByText(/It shipped/)).toBeTruthy();
    expect(screen.getByText(/https:\/\/example.com/)).toBeTruthy();
  });

  it('goes back to the list with the short swap', () => {
    const machine = open(makeProject('a', 'resurrected', 'Lantern'));
    fireEvent.click(screen.getByRole('button', { name: COPY.grimoire.back }));
    expect(machine.state.view).toBe('list');
  });
});