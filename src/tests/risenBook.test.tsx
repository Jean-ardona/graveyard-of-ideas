/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Project } from '../domain';
import RisenBook from '../grimoire/RisenBook';
import { createRisenMachine } from '../interaction/risenMachine';
import type { RisenMachine } from '../interaction/risenMachine';
import { appStore } from '../store/appStore';
import { BANNED_PATTERNS, COPY, risenRibbonLabel } from '../ui/copy';
import { summonController } from '../ui/summon';
import { makeProject } from './risenFixtures';
import { SUMMON_MS, installFrameClock } from './summonHarness';
import type { FrameClock } from './summonHarness';

let clock: FrameClock;
let saved: Project[];

function setMotion(flags: { reducedMotion?: boolean; calmMode?: boolean }): void {
  act(() => {
    appStore.setState((state) => ({ data: { ...state.data, prefs: { ...state.data.prefs, ...flags } } }));
  });
}

function setProjects(projects: Project[]): void {
  act(() => {
    appStore.setState((state) => ({ data: { ...state.data, projects } }));
  });
}

function opened(): RisenMachine {
  const machine = createRisenMachine();
  machine.send({ type: 'OPEN' });
  return machine;
}

function coverOpened(machine: RisenMachine): void {
  act(() => {
    machine.send({ type: 'COVER_OPENED' });
  });
}

const rows = (): string[] => screen.queryAllByRole('button').filter((b) => b.classList.contains('risen-row')).map((b) => b.textContent ?? '');
const radio = (label: string): HTMLElement => screen.getByRole('radio', { name: label });
const live = (): HTMLElement | null => document.querySelector('.summon-stage > .summon-page');

const PROJECTS = [
  makeProject('a', 'resurrected', 'Lantern map'),
  makeProject('b', 'resting', 'Still asleep', 0),
  makeProject('c', 'accomplished', 'Bell tower'),
  makeProject('d', 'resurrected', 'Moss radio'),
];

beforeEach(() => {
  clock = installFrameClock();
  saved = appStore.getState().data.projects;
  setProjects(PROJECTS);
});

afterEach(() => {
  cleanup();
  setProjects(saved);
  setMotion({ reducedMotion: false, calmMode: false });
  clock.restore();
  vi.restoreAllMocks();
});

describe('RisenBook', () => {
  it('summons no page while the cover opens, then one page in full once it is open', () => {
    const start = vi.spyOn(summonController, 'start');
    const machine = opened();
    render(<RisenBook machine={machine} />);
    expect(screen.queryByTestId('risen-page')).toBeNull();
    expect(start).not.toHaveBeenCalled();
    coverOpened(machine);
    expect(screen.getByTestId('risen-page')).toBeTruthy();
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]?.slice(1, 3)).toEqual(['full', 'summon']);
  });

  it('lists the resurrected projects in stable order with both counts on the ribbon', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(radio(risenRibbonLabel(COPY.risen.resurrected, 2)).getAttribute('aria-checked')).toBe('true');
    expect(radio(risenRibbonLabel(COPY.risen.accomplished, 1)).getAttribute('aria-checked')).toBe('false');
    expect(rows().map((row) => row.split(',')[0])).toEqual(['Lantern map', 'Moss radio']);
    fireEvent.click(radio(risenRibbonLabel(COPY.risen.accomplished, 1)));
    expect(machine.state.section).toBe('accomplished');
    clock.advance(SUMMON_MS.afterSwap('short'));
    expect(rows().map((row) => row.split(',')[0])).toEqual(['Bell tower']);
    expect(screen.queryByText('Still asleep', { exact: false })).toBeNull();
  });

  it('updates after a store change and shows the calm empty line of each section', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    clock.advance(SUMMON_MS.afterIn('full'));
    setProjects([makeProject('b', 'resting', 'Still asleep', 0)]);
    expect(screen.getByTestId('risen-empty').textContent).toBe(COPY.risen.emptyResurrected);
    fireEvent.click(radio(risenRibbonLabel(COPY.risen.accomplished, 0)));
    expect(screen.getByTestId('risen-empty').textContent).toBe(COPY.risen.emptyAccomplished);
  });

  it('selects a row into the placeholder detail, which goes back to the list', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    clock.advance(SUMMON_MS.afterIn('full'));
    const row = screen.getAllByRole('button').find((b) => b.classList.contains('risen-row'));
    fireEvent.click(row as HTMLElement);
    expect(machine.state.view).toBe('detail');
    expect(machine.state.selectedId).toBe('a');
    clock.advance(SUMMON_MS.afterSwap('short'));
    fireEvent.click(screen.getByRole('button', { name: COPY.risen.back }));
    expect(machine.state.view).toBe('list');
  });

  it('writes nothing to the store', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    clock.advance(SUMMON_MS.afterIn('full'));
    const before = appStore.getState().data;
    fireEvent.click(radio(risenRibbonLabel(COPY.risen.accomplished, 1)));
    clock.advance(SUMMON_MS.afterSwap('short'));
    fireEvent.click(radio(risenRibbonLabel(COPY.risen.resurrected, 2)));
    expect(appStore.getState().data).toBe(before);
  });

  it('lets Escape land a rising page first, then close from the list', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    expect(live()?.dataset.landed).toBe('false');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(live()?.dataset.landed).toBe('true');
    expect(machine.phase()).toBe('open');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(machine.phase()).toBe('dissolving');
  });

  it('dissolves the page before PAGES_GONE when closed', () => {
    const start = vi.spyOn(summonController, 'start');
    const machine = opened();
    render(<RisenBook machine={machine} />);
    coverOpened(machine);
    clock.advance(SUMMON_MS.afterIn('full'));
    act(() => {
      machine.send({ type: 'CLOSE' });
    });
    expect(machine.phase()).toBe('dissolving');
    expect(start.mock.calls.at(-1)?.slice(1, 3)).toEqual(['full', 'dismiss']);
    clock.advance(SUMMON_MS.afterOut('full'));
    expect(machine.phase()).toBe('covering');
    expect(screen.queryByTestId('risen-page')).toBeNull();
  });

  it('maps Escape during the cover movement to close and skip', () => {
    const machine = opened();
    render(<RisenBook machine={machine} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(machine.phase()).toBe('covering');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(machine.phase()).toBe('closed');
  });

  describe.each([{ reducedMotion: true }, { calmMode: true }])('instant motion %o', (flags) => {
    it('lands the page from its first frame, creates no summon canvas and leaves at once', () => {
      setMotion(flags);
      const start = vi.spyOn(summonController, 'start');
      const requests = clock.requests();
      const machine = opened();
      render(<RisenBook machine={machine} />);
      coverOpened(machine);
      expect(live()?.dataset.landed).toBe('true');
      expect(start).not.toHaveBeenCalled();
      expect(document.querySelector('canvas')).toBeNull();
      expect(clock.requests()).toBe(requests);
      act(() => {
        machine.send({ type: 'CLOSE' });
      });
      expect(machine.phase()).toBe('covering');
      expect(screen.queryByTestId('risen-page')).toBeNull();
    });
  });
});

describe('copy of the book of the risen', () => {
  it('speaks calmly: no exclamation and no banned pattern', () => {
    for (const text of Object.values(COPY.risen)) {
      expect(text).not.toMatch(/!/);
      for (const pattern of BANNED_PATTERNS) expect(text, text).not.toMatch(pattern);
    }
    expect(risenRibbonLabel(COPY.risen.resurrected, 3)).not.toMatch(/!/);
  });
});
