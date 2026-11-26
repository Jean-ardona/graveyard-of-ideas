/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import ResurrectConfirm from '../book/ResurrectConfirm';
import { RITUAL_STEPS } from '../domain';
import RisenBook from '../grimoire/RisenBook';
import { createRisenMachine } from '../interaction/risenMachine';
import { createRitualMachine } from '../interaction/ritualMachine';
import type { RitualMachine } from '../interaction/ritualMachine';
import { appStore } from '../store/appStore';
import { COPY, pageCaptionText } from '../ui/copy';
import { toRoman } from '../ui/page/roman';
import RitualOverlay from '../ui/ritual/RitualOverlay';
import { makeProject } from './risenFixtures';
import { SUMMON_MS, installFrameClock } from './summonHarness';
import type { FrameClock } from './summonHarness';
const GUARD = { mode: 'exploring', pointerAllowsMovement: true, slotFree: true, bookOpen: false } as const;
let clock: FrameClock;
const field = (): HTMLInputElement => document.getElementById('ritual-field') as HTMLInputElement;
const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement;
const setMotion = (flags: { reducedMotion?: boolean; calmMode?: boolean }): void => {
  act(() => {
    appStore.setState((state) => ({ data: { ...state.data, prefs: { ...state.data.prefs, ...flags } } }));
  });
};
/** A machine on the page at `step`, with title and description filled so the tomb can be sealed. */
function machineAt(step: number): RitualMachine {
  const machine = createRitualMachine();
  machine.send({ type: 'START', guard: GUARD });
  machine.send({ type: 'EDIT', text: 'Name' });
  machine.send({ type: 'NEXT' });
  machine.send({ type: 'EDIT', text: 'Words' });
  if (step === 0) machine.send({ type: 'BACK' });
  for (let guard = 0; machine.state.step < step && guard < 20; guard += 1) {
    machine.send({ type: machine.state.step === 1 ? 'NEXT' : 'SKIP_STEP' });
  }
  return machine;
}
beforeEach(() => {
  clock = installFrameClock();
});
afterEach(() => {
  cleanup();
  setMotion({ reducedMotion: false, calmMode: false });
  clock.restore();
  vi.restoreAllMocks();
});
describe('ritual page identity', () => {
  it('shows the Roman numeral of the step in the margin, aria-hidden, for each of the seven steps', () => {
    expect(RITUAL_STEPS).toHaveLength(7);
    for (let step = 0; step < RITUAL_STEPS.length; step += 1) {
      const machine = machineAt(step);
      expect(machine.state.step).toBe(step);
      const { container } = render(<RitualOverlay machine={machine} />);
      const numeral = container.querySelector('.page-numeral');
      expect(numeral?.textContent).toBe(toRoman(step + 1));
      expect(numeral?.getAttribute('aria-hidden')).toBe('true');
      cleanup();
    }
    expect([1, 2, 3, 4, 5, 6, 7].map(toRoman)).toEqual(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']);
  });
  it('keeps the old caption text in the DOM, visually hidden, at the old position before the controls', () => {
    for (let step = 0; step < RITUAL_STEPS.length; step += 1) {
      render(<RitualOverlay machine={machineAt(step)} />);
      const caption = screen.getByText(pageCaptionText(step + 1, 7));
      expect(caption.className).toContain('page-hidden');
      expect(caption.nextElementSibling?.className).toBe('ritual-controls');
      expect(caption.closest('.page-surface')).not.toBeNull();
      cleanup();
    }
  });
  it('keeps one heading with the step title and a margin hint from the copy module', () => {
    const { container } = render(<RitualOverlay machine={machineAt(0)} />);
    expect(screen.getByRole('heading').textContent).toBe(COPY.ritual.steps.title.title);
    expect(container.querySelector('.page-margin-hint')?.textContent).toBe(COPY.page.marginHint.ritual);
  });
  it('gives Back, Skip and Cancel the quiet tone, Next the ink tone and the seal the wax tone', () => {
    render(<RitualOverlay machine={machineAt(2)} />);
    for (const name of [COPY.ritual.back, COPY.ritual.skip, COPY.ritual.cancel]) {
      expect(button(name).className).toContain('kit-tone-quiet');
    }
    expect(button(COPY.ritual.next).className).toContain('kit-tone-ink');
    expect(button(COPY.ritual.seal).className).toContain('kit-tone-seal');
    expect(button(COPY.ritual.seal).querySelector('.kit-seal-disc')?.getAttribute('aria-hidden')).toBe('true');
  });
  it('presses the seal before the SEAL event is sent, and clears the press on animationend', () => {
    const machine = machineAt(1);
    render(<RitualOverlay machine={machine} />);
    clock.advance(SUMMON_MS.afterIn('full'));
    const seal = button(COPY.ritual.seal);
    expect(seal.disabled).toBe(false);
    const send = machine.send.bind(machine);
    let pressedAtSend: string | undefined = 'unset';
    vi.spyOn(machine, 'send').mockImplementation((action) => {
      if (action.type === 'SEAL') pressedAtSend = seal.dataset.pressed;
      return send(action);
    });
    fireEvent.click(seal);
    expect(pressedAtSend).toBe('true');
    expect(machine.phase()).not.toBe('writing');
    fireEvent.animationEnd(seal);
    expect(seal.dataset.pressed).toBeUndefined();
  });
  it('keeps the same disabled rule for the seal', () => {
    const machine = createRitualMachine();
    machine.send({ type: 'START', guard: GUARD });
    render(<RitualOverlay machine={machine} />);
    expect(button(COPY.ritual.seal).disabled).toBe(true);
    clock.advance(SUMMON_MS.afterIn('full'));
    fireEvent.click(button(COPY.ritual.seal));
    expect(button(COPY.ritual.seal).dataset.pressed).toBeUndefined();
    expect(machine.phase()).toBe('writing');
  });
  it('never presses the seal and never animates the ink with reduced animations or calm mode', () => {
    for (const flags of [{ reducedMotion: true }, { calmMode: true }]) {
      setMotion(flags);
      const machine = machineAt(1);
      render(<RitualOverlay machine={machine} />);
      expect(document.querySelector('.ink-in')).toBeNull();
      fireEvent.change(field(), { target: { value: 'Another' } });
      expect(document.querySelector('.ink-in')).toBeNull();
      expect(document.querySelector('.page-surface')).not.toBeNull();
      const seal = button(COPY.ritual.seal);
      fireEvent.click(seal);
      expect(seal.dataset.pressed).toBeUndefined();
      cleanup();
      setMotion({ reducedMotion: false, calmMode: false });
    }
  });
  it('lets fresh ink dry over the shared duration without a timer', () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const machine = machineAt(0);
    render(<RitualOverlay machine={machine} />);
    const before = timers.mock.calls.length;
    fireEvent.change(field(), { target: { value: 'Names' } });
    expect(document.querySelectorAll('.ink-in').length).toBeGreaterThan(0);
    expect(document.querySelector<HTMLElement>('.ink-field')?.style.getPropertyValue('--ink-dry')).toBe('1.6s');
    expect(timers.mock.calls.length).toBe(before);
  });
});
describe('resurrection dialog and risen pages', () => {
  const request = { ok: true, input: { nextAction: 'Draw' }, encourageReduced: true } as const;
  it('shows the resurrection dialog on paper with no counter and its own margin hint', () => {
    const { container } = render(
      <ResurrectConfirm request={request} open onBack={vi.fn()} onConfirm={vi.fn()} onDismissed={vi.fn()} />,
    );
    const dialog = screen.getByTestId('resurrect-confirm');
    expect(dialog.className).toContain('page-surface');
    expect(container.querySelector('.page-numeral')).toBeNull();
    expect(container.querySelector('.page-margin-hint')?.textContent).toBe(COPY.page.marginHint.resurrection);
    expect(screen.getByRole('heading').textContent).toBe(COPY.resurrection.dialog);
    expect(button(COPY.resurrection.back).className).toContain('kit-tone-quiet');
    expect(button(COPY.resurrection.confirm).className).toContain('kit-tone-ink');
    expect(screen.queryByText(/Page \d of/)).toBeNull();
  });
  it('shows the risen pages on paper with no counter and its own margin hint', () => {
    const saved = appStore.getState().data.projects;
    act(() => {
      appStore.setState((state) => ({ data: { ...state.data, projects: [makeProject('a', 'resurrected', 'Lantern map')] } }));
    });
    const machine = createRisenMachine();
    machine.send({ type: 'OPEN' });
    machine.send({ type: 'COVER_OPENED' });
    const { container } = render(<RisenBook machine={machine} />);
    expect(screen.getByTestId('risen-page').className).toContain('page-surface');
    expect(container.querySelector('.page-numeral')).toBeNull();
    expect(container.querySelector('.page-margin-hint')?.textContent).toBe(COPY.page.marginHint.risen);
    expect(screen.getByRole('button', { name: COPY.risen.close }).className).toContain('kit-tone-quiet');
    expect(screen.queryByText(/Page \d of/)).toBeNull();
    act(() => {
      appStore.setState((state) => ({ data: { ...state.data, projects: saved } }));
    });
  });
});
