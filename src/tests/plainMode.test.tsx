/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { currentUiMode, isResurrecting } from '../cinematics/resurrectionSession';
import { exportData, MAX_SLOTS } from '../domain';
import type { Project } from '../domain';
import { isRevealPending, resetRevealPending } from '../interaction/revealPending';
import { menuMachine } from '../interaction/menuMachine';
import { closeMenuForPlain } from '../interaction/menuSession';
import { risenMachine } from '../interaction/risenMachine';
import { ritualMachine } from '../interaction/ritualMachine';
import { appStore } from '../store/appStore';
import { createGraveyardStore } from '../store/graveyardStore';
import { STORAGE_KEY } from '../store/persistence';
import type { StorageLike } from '../store/persistence';
import { COPY, errorMessage, risenRibbonLabel } from '../ui/copy';
import GameMenu from '../ui/menu/GameMenu';
import PlainMode from '../ui/plain/PlainMode';
import { makeProject } from './risenFixtures';

const before = appStore.getState().data;
const pointerRequest = vi.fn();

function setProjects(projects: Project[]): void {
  act(() => {
    appStore.setState((state) => ({ data: { ...state.data, projects } }));
  });
}

const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
const radio = (name: string): HTMLElement => screen.getByRole('radio', { name });
const projects = (): Project[] => appStore.getState().data.projects;
const byId = (id: string): Project | undefined => projects().find((project) => project.id === id);

beforeEach(() => {
  Element.prototype.requestPointerLock = pointerRequest;
  setProjects([
    makeProject('a', 'resting', 'Lantern map', 0),
    makeProject('b', 'resurrected', 'Moth clock'),
    makeProject('c', 'accomplished', 'Salt garden'),
  ]);
});

afterEach(() => {
  cleanup();
  resetRevealPending();
  menuMachine.close();
  pointerRequest.mockClear();
  act(() => {
    appStore.setState({ data: before, pendingImport: null });
  });
  vi.restoreAllMocks();
});

describe('plain mode list', () => {
  it('lists each status in its own section with the counts on the ribbon', () => {
    render(<PlainMode />);
    expect(radio(risenRibbonLabel(COPY.plain.resting, 1))).toBeTruthy();
    expect(radio(risenRibbonLabel(COPY.plain.resurrected, 1))).toBeTruthy();
    expect(radio(risenRibbonLabel(COPY.plain.accomplished, 1))).toBeTruthy();
    expect(within(screen.getByTestId('plain-rows')).getByText(/Lantern map/)).toBeTruthy();
    fireEvent.click(radio(risenRibbonLabel(COPY.plain.resurrected, 1)));
    expect(within(screen.getByTestId('plain-rows')).getByText(/Moth clock/)).toBeTruthy();
    fireEvent.click(radio(risenRibbonLabel(COPY.plain.accomplished, 1)));
    expect(within(screen.getByTestId('plain-rows')).getByText(/Salt garden/)).toBeTruthy();
  });

  it('shows a calm line for an empty section', () => {
    setProjects([]);
    render(<PlainMode />);
    expect(screen.getByTestId('plain-empty').textContent).toBe(COPY.plain.emptyResting);
  });

  it('shows the way back only when the scene works, and the notice when given', () => {
    const onBack = vi.fn();
    const { unmount } = render(<PlainMode onBack={onBack} />);
    fireEvent.click(button(COPY.plain.back));
    expect(onBack).toHaveBeenCalledTimes(1);
    unmount();
    render(<PlainMode notice={[COPY.screens.noWebgl]} />);
    expect(screen.queryByRole('button', { name: COPY.plain.back })).toBeNull();
    expect(screen.getByText(COPY.screens.noWebgl)).toBeTruthy();
  });

  it('offers export and import', () => {
    render(<PlainMode />);
    expect(button(COPY.menu.export)).toBeTruthy();
    expect(screen.getByText(COPY.menu.import)).toBeTruthy();
  });
});

describe('plain mode create', () => {
  const open = (): void => {
    render(<PlainMode />);
    fireEvent.click(button(COPY.plain.create));
  };
  const type = (label: string, value: string): void => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  };

  it('refuses an empty title or description with an inline error and saves nothing', () => {
    open();
    fireEvent.click(button(COPY.ritual.seal));
    const alerts = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(alerts).toContain(errorMessage('invalid_title'));
    expect(alerts).toContain(errorMessage('invalid_description'));
    expect(projects()).toHaveLength(3);
  });

  it('saves a valid project through commitBurial and lists it once', () => {
    const commit = vi.fn(appStore.getState().commitBurial);
    act(() => appStore.setState({ commitBurial: commit }));
    open();
    type(COPY.ritual.steps.title.label, 'Owl radio');
    type(COPY.ritual.steps.description.label, 'A radio that only hears owls');
    fireEvent.click(button(COPY.ritual.seal));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(projects().filter((project) => project.title === 'Owl radio')).toHaveLength(1);
    expect(screen.getByTestId('plain-line').textContent).toBe(COPY.plain.created);
    expect(within(screen.getByTestId('plain-rows')).getAllByText(/Owl radio/)).toHaveLength(1);
  });

  it('answers a full graveyard with the calm line and writes nothing', () => {
    const full = Array.from({ length: MAX_SLOTS }, (_, i) => makeProject(`r${i}`, 'resting', `Rest ${i}`, i));
    setProjects(full);
    open();
    type(COPY.ritual.steps.title.label, 'One more');
    type(COPY.ritual.steps.description.label, 'No room');
    fireEvent.click(button(COPY.ritual.seal));
    expect(screen.getByTestId('plain-create-line').textContent).toBe(errorMessage('graveyard_full'));
    expect(projects()).toBe(full);
  });
});

describe('plain mode read and edit', () => {
  it('edits any field, saves it, and a fresh store from the saved payload has it', () => {
    render(<PlainMode />);
    fireEvent.click(button(/Lantern map/));
    fireEvent.change(screen.getByLabelText(COPY.plain.whyItRests), { target: { value: 'The map got heavy' } });
    fireEvent.change(screen.getByLabelText(COPY.grimoire.detailGoal), { target: { value: 'Draw one street' } });
    expect(byId('a')?.abandonReason).toBe('The map got heavy');
    const items = new Map<string, string>([[STORAGE_KEY, exportData(appStore.getState().data)]]);
    const storage: StorageLike = {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
    };
    const fresh = createGraveyardStore(storage).getState().data.projects.find((project) => project.id === 'a');
    expect(fresh?.abandonReason).toBe('The map got heavy');
    expect(fresh?.goal).toBe('Draw one street');
  });

  it('keeps the last saved idea and shows the inline error when it is emptied', () => {
    render(<PlainMode />);
    fireEvent.click(button(/Lantern map/));
    fireEvent.change(screen.getByLabelText(COPY.book.idea), { target: { value: '' } });
    expect(screen.getByRole('alert').textContent).toBe(COPY.book.descriptionEmpty);
    expect(byId('a')?.description).toBe('An idea');
  });
});

describe('plain mode actions', () => {
  it('requires a next action to resurrect, then wakes the project without any sequence', () => {
    render(<PlainMode />);
    fireEvent.click(button(/Lantern map/));
    fireEvent.click(button(COPY.book.resurrect));
    fireEvent.click(button(COPY.resurrection.confirm));
    expect(screen.getByTestId('plain-resurrect-line').textContent).toBe(errorMessage('invalid_next_action'));
    expect(byId('a')?.status).toBe('resting');
    fireEvent.change(screen.getByLabelText(COPY.resurrection.nextActionLabel), { target: { value: 'Draw one street' } });
    fireEvent.click(button(COPY.resurrection.confirm));
    expect(byId('a')).toMatchObject({ status: 'resurrected', nextAction: 'Draw one street' });
    expect(screen.getByTestId('plain-line').textContent).toBe(COPY.plain.resurrectedLine);
    expect(isResurrecting()).toBe(false);
    expect(currentUiMode()).toBe('exploring');
  });

  it('lets a resurrected project rest again with data only: no reveal, no ritual', () => {
    render(<PlainMode />);
    fireEvent.click(radio(risenRibbonLabel(COPY.plain.resurrected, 1)));
    fireEvent.click(button(/Moth clock/));
    fireEvent.change(screen.getByLabelText(COPY.risen.restReason), { target: { value: 'Needs a quieter year' } });
    fireEvent.click(button(COPY.risen.rest));
    expect(byId('b')).toMatchObject({ status: 'resting', abandonReason: 'Needs a quieter year' });
    expect(screen.getByTestId('plain-detail-line').textContent).toBe(COPY.plain.restedLine);
    expect(isRevealPending('b')).toBe(false);
    expect(ritualMachine.phase()).toBe('idle');
  });

  it('changes nothing and shows the calm message when the graveyard is full', () => {
    const full = Array.from({ length: MAX_SLOTS }, (_, i) => makeProject(`r${i}`, 'resting', `Rest ${i}`, i));
    const list = [...full, makeProject('b', 'resurrected', 'Moth clock')];
    setProjects(list);
    render(<PlainMode />);
    fireEvent.click(radio(risenRibbonLabel(COPY.plain.resurrected, 1)));
    fireEvent.click(button(/Moth clock/));
    expect(screen.getByTestId('risen-rest-notice').textContent).toBe(errorMessage('graveyard_full'));
    expect(projects()).toBe(list);
  });

  it('honors a resurrected project and lists it as finished', () => {
    render(<PlainMode />);
    fireEvent.click(radio(risenRibbonLabel(COPY.plain.resurrected, 1)));
    fireEvent.click(button(/Moth clock/));
    fireEvent.change(screen.getByLabelText(COPY.risen.result), { target: { value: 'A clock that keeps moth time' } });
    fireEvent.click(button(COPY.risen.honor));
    expect(byId('b')).toMatchObject({ status: 'accomplished', result: 'A clock that keeps moth time' });
  });

  it('deletes only through the confirmation page, with Keep it focused', () => {
    render(<PlainMode />);
    fireEvent.click(button(/Lantern map/));
    fireEvent.click(button(COPY.risen.deleteAction));
    expect(screen.getByTestId('plain-confirm')).toBeTruthy();
    expect(document.activeElement).toBe(button(COPY.risen.keep));
    expect(projects()).toHaveLength(3);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('plain-confirm')).toBeNull();
    expect(projects()).toHaveLength(3);
    fireEvent.click(button(COPY.risen.deleteAction));
    fireEvent.click(button(COPY.risen.keep));
    expect(projects()).toHaveLength(3);
    fireEvent.click(button(COPY.risen.deleteAction));
    fireEvent.click(button(COPY.risen.confirmDelete));
    expect(byId('a')).toBeUndefined();
    expect(screen.getByTestId('plain-line').textContent).toBe(COPY.plain.deletedLine);
  });
});

describe('plain mode and the scene', () => {
  it('asks for no pointer and locks no input', () => {
    render(<PlainMode onBack={() => undefined} />);
    fireEvent.click(button(/Lantern map/));
    fireEvent.click(button(COPY.risen.deleteAction));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(pointerRequest).not.toHaveBeenCalled();
    expect(risenMachine.inputLocked()).toBe(false);
  });

  it('opens from the menu entry, which closes the menu without asking for the pointer', () => {
    const onPlain = vi.fn(() => closeMenuForPlain());
    menuMachine.open();
    render(<GameMenu available onPlain={onPlain} />);
    fireEvent.click(button(COPY.plain.menuEntry));
    expect(onPlain).toHaveBeenCalledTimes(1);
    expect(menuMachine.isOpen()).toBe(false);
    expect(pointerRequest).not.toHaveBeenCalled();
  });

  it('has no menu entry unless the app gives one', () => {
    menuMachine.open();
    render(<GameMenu available />);
    expect(screen.queryByRole('button', { name: COPY.plain.menuEntry })).toBeNull();
  });
});
