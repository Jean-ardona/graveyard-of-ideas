/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { currentUiMode } from '../cinematics/resurrectionSession';
import { exportData } from '../domain';
import { createMenuMachine } from '../interaction/menuMachine';
import { closeMenu, openMenu, toggleMenu } from '../interaction/menuSession';
import { menuMachine } from '../interaction/menuMachine';
import { appStore } from '../store/appStore';
import { emptyData } from '../store/persistence';
import { COPY, errorMessage, importQuestion } from '../ui/copy';
import ExportImport from '../ui/menu/ExportImport';
import GameMenu from '../ui/menu/GameMenu';
import { nextIndex } from '../ui/menu/ledgerNav';
import { useMenuKeys } from '../ui/menu/useMenuKeys';
import { makeProject } from './risenFixtures';

function KeyHost() {
  useMenuKeys();
  return null;
}

const before = appStore.getState().data;

beforeEach(() => {
  appStore.setState({ data: { ...before, projects: [makeProject('a', 'resting', 'Lantern map', 0)] }, pendingImport: null });
});

afterEach(() => {
  cleanup();
  menuMachine.close();
  appStore.setState({ data: before, pendingImport: null });
  vi.restoreAllMocks();
});

describe('menu machine', () => {
  it('opens and closes once and tells listeners only about real changes', () => {
    const machine = createMenuMachine();
    const listener = vi.fn();
    machine.subscribe(listener);
    expect(machine.open()).toBe(true);
    expect(machine.open()).toBe(false);
    expect(machine.close()).toBe(true);
    expect(machine.close()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('menu session', () => {
  it('reads paused while open and exploring again once closed', () => {
    expect(currentUiMode()).toBe('exploring');
    expect(openMenu()).toBe(true);
    expect(currentUiMode()).toBe('paused');
    expect(openMenu()).toBe(false);
    expect(closeMenu()).toBe(true);
    expect(currentUiMode()).toBe('exploring');
    expect(toggleMenu()).toBe(true);
    expect(toggleMenu()).toBe(true);
    expect(currentUiMode()).toBe('exploring');
  });

  it('drops an import that waited for confirmation when it closes', () => {
    openMenu();
    expect(appStore.getState().prepareImport(exportData(emptyData())).ok).toBe(true);
    closeMenu();
    expect(appStore.getState().pendingImport).toBeNull();
  });
});

describe('GameMenu', () => {
  it('shows a menu button that opens the dialog, and the close button closes it', () => {
    render(<GameMenu available />);
    fireEvent.click(screen.getByRole('button', { name: COPY.menu.open }));
    expect(screen.getByRole('dialog', { name: COPY.menu.dialog })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: COPY.menu.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows no button while a book or a sequence is out', () => {
    render(<GameMenu available={false} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is titled the keeper\'s ledger and opens on the comfort section', () => {
    openMenu();
    render(<GameMenu available />);
    expect(screen.getByRole('heading', { name: COPY.menu.title })).toBeTruthy();
    expect(COPY.menu.title).toBe("The Keeper's Ledger");
    expect(screen.getByRole('tab', { name: COPY.menu.comfortTitle }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: COPY.menu.comfortTitle })).toBeTruthy();
  });

  it('lists the controls help in the controls section', () => {
    openMenu();
    render(<GameMenu available />);
    fireEvent.click(screen.getByRole('tab', { name: COPY.menu.controlsTitle }));
    for (const line of [...COPY.hints.controls, ...COPY.menu.controlsMore]) expect(screen.getByText(line)).toBeTruthy();
  });

  it('moves between the entries with the arrow keys, W and S, and selects a section on focus', () => {
    openMenu();
    render(<GameMenu available onPlain={() => undefined} />);
    const comfort = screen.getByRole('tab', { name: COPY.menu.comfortTitle });
    expect(document.activeElement).toBe(comfort);
    fireEvent.keyDown(comfort, { key: 'ArrowDown' });
    const controls = screen.getByRole('tab', { name: COPY.menu.controlsTitle });
    expect(document.activeElement).toBe(controls);
    expect(controls.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(controls, { key: 's' });
    expect(screen.getByRole('tab', { name: COPY.menu.dataTitle }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: COPY.menu.export })).toBeTruthy();
    fireEvent.keyDown(document.activeElement as Element, { key: 'w' });
    expect(document.activeElement).toBe(controls);
    // Up from the first entry wraps to the last one, the replay action.
    fireEvent.keyDown(controls, { key: 'ArrowUp' });
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: COPY.menu.replayIntro }));
  });

  it('shows the keys as key caps that stay out of the button names', () => {
    const { container } = render(<GameMenu available />);
    const open = screen.getByRole('button', { name: COPY.menu.open });
    expect(open.querySelector('.kit-key')?.textContent).toBe(COPY.keys.menu);
    fireEvent.click(open);
    const close = screen.getByRole('button', { name: COPY.menu.close });
    expect(close.querySelector('.kit-key')?.textContent).toBe(COPY.keys.back);
    expect(container.querySelectorAll('.ledger-foot .kit-key')).toHaveLength(3);
  });

  it('saves quality, reduced animations and calm mode', () => {
    openMenu();
    render(<GameMenu available />);
    fireEvent.click(screen.getByRole('radio', { name: COPY.menu.qualityLevels.medium }));
    expect(appStore.getState().data.prefs.quality).toBe('medium');
    fireEvent.click(screen.getByRole('switch', { name: COPY.menu.reducedAnimations }));
    expect(appStore.getState().data.prefs.reducedMotion).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: COPY.menu.calmMode }));
    expect(appStore.getState().data.prefs.calmMode).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: COPY.menu.calmMode }));
    expect(appStore.getState().data.prefs.calmMode).toBe(false);
    appStore.getState().setQuality(before.prefs.quality);
    appStore.getState().setReducedMotion(before.prefs.reducedMotion);
  });
});

describe('ledger navigation keys', () => {
  it('moves up with ArrowUp, W and Z, down with ArrowDown and S, and ignores other keys', () => {
    for (const key of ['ArrowUp', 'w', 'W', 'z', 'Z']) expect(nextIndex(key)).toBe(-1);
    for (const key of ['ArrowDown', 's', 'S']) expect(nextIndex(key)).toBe(1);
    for (const key of ['Enter', 'Escape', 'm', 'a', 'd', ' ']) expect(nextIndex(key)).toBe(0);
  });
});

describe('menu keys', () => {
  it('M toggles the menu, Escape closes it and typing in a field is left alone', () => {
    render(<KeyHost />);
    fireEvent.keyDown(window, { key: 'm' });
    expect(menuMachine.isOpen()).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuMachine.isOpen()).toBe(false);
    fireEvent.keyDown(window, { key: 'M' });
    fireEvent.keyDown(window, { key: 'm', repeat: true });
    expect(menuMachine.isOpen()).toBe(true);
    fireEvent.keyDown(window, { key: 'm' });
    expect(menuMachine.isOpen()).toBe(false);

    const field = document.createElement('textarea');
    document.body.appendChild(field);
    fireEvent.keyDown(field, { key: 'm' });
    expect(menuMachine.isOpen()).toBe(false);
    field.remove();
  });
});

describe('ExportImport', () => {
  it('exports the saved data through the save function', () => {
    const save = vi.fn();
    render(<ExportImport save={save} />);
    fireEvent.click(screen.getByRole('button', { name: COPY.menu.export }));
    expect(save).toHaveBeenCalledTimes(1);
    const [filename, text] = save.mock.calls[0] as [string, string];
    expect(filename.endsWith('.json')).toBe(true);
    expect((JSON.parse(text) as { projects: unknown }).projects).toEqual(appStore.getState().data.projects);
    expect(screen.getByText(COPY.menu.exported)).toBeTruthy();
  });

  function chooseFile(content: string): void {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([content], 'graveyard.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
    fireEvent.change(input, { target: { files: [file] } });
  }

  it('asks before replacing, and replaces only after the confirmation', async () => {
    const incoming = { ...emptyData(), seeded: true, projects: [makeProject('x', 'resurrected', 'Moss radio')] };
    render(<ExportImport save={vi.fn()} />);
    chooseFile(exportData(incoming));
    await waitFor(() => expect(screen.getByText(importQuestion(1))).toBeTruthy());
    expect(appStore.getState().data.projects.map((project) => project.id)).toEqual(['a']);

    fireEvent.click(screen.getByRole('button', { name: COPY.menu.importReplace }));
    expect(appStore.getState().data.projects.map((project) => project.id)).toEqual(['x']);
    expect(screen.getByText(COPY.menu.imported)).toBeTruthy();
    expect(appStore.getState().pendingImport).toBeNull();
  });

  it('keeps the data when the user keeps what is here', async () => {
    render(<ExportImport save={vi.fn()} />);
    chooseFile(exportData(emptyData()));
    await waitFor(() => expect(screen.getByRole('alertdialog')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: COPY.menu.importKeep }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(appStore.getState().data.projects.map((project) => project.id)).toEqual(['a']);
  });

  it('refuses an invalid file with a calm line and changes nothing', async () => {
    render(<ExportImport save={vi.fn()} />);
    chooseFile('not json');
    await waitFor(() => expect(screen.getByText(errorMessage('invalid_json'))).toBeTruthy());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(appStore.getState().data.projects.map((project) => project.id)).toEqual(['a']);
  });
});
