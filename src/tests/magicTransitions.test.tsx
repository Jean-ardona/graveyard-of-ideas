/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import ResurrectConfirm from '../book/ResurrectConfirm';
import RisenBook from '../grimoire/RisenBook';
import { createRisenMachine } from '../interaction/risenMachine';
import { appStore } from '../store/appStore';
import { summonController, SummonLayer } from '../ui/summon';
import { createSummonController } from '../ui/summon/summonController';
import type { SummonController } from '../ui/summon/summonController';
import SummonedPage from '../ui/summon/SummonedPage';
import { makeProject } from './risenFixtures';
import { SUMMON_MS, installFrameClock } from './summonHarness';
import type { FrameClock } from './summonHarness';

let clock: FrameClock;

function setMotion(flags: { reducedMotion?: boolean; calmMode?: boolean }): void {
  act(() => {
    appStore.setState((state) => ({ data: { ...state.data, prefs: { ...state.data.prefs, ...flags } } }));
  });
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

/** Advances in small steps through `ms` and returns the number of `drawImage` calls made. */
function drawsDuring(ms: number): number {
  clock.context.drawImage.mockClear();
  const steps = 12;
  for (let i = 0; i < steps; i++) clock.advance(ms / steps);
  return clock.context.drawImage.mock.calls.length;
}

describe('every page transition has the magic effect', () => {
  let controller: SummonController;
  const page = (key: string, open = true) => (
    <SummonedPage pageKey={key} open={open} instant={false} quality="low" controller={controller}>
      <input aria-label="field" />
    </SummonedPage>
  );

  beforeEach(() => {
    controller = createSummonController();
    controller.attachLayer(document.createElement('canvas'));
  });

  it('draws for the first summon, for each part of a swap and for the final dismissal, and then goes idle', () => {
    const start = vi.spyOn(controller, 'start');
    const view = render(page('a'));
    expect(drawsDuring(SUMMON_MS.in('full'))).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterIn('full'));

    view.rerender(page('b'));
    const outgoing = drawsDuring(SUMMON_MS.out('short'));
    expect(outgoing).toBeGreaterThan(0);
    const incoming = drawsDuring(SUMMON_MS.in('short') + 100);
    expect(incoming).toBeGreaterThan(0);
    expect(start.mock.calls.map((call) => `${call[1]}:${call[2]}`)).toEqual(['full:summon', 'short:dismiss', 'short:summon']);

    clock.advance(SUMMON_MS.afterIn('short'));
    view.rerender(page('b', false));
    expect(drawsDuring(SUMMON_MS.out('full'))).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterOut('full'));
    expect(controller.isAnimating()).toBe(false);
    clock.context.drawImage.mockClear();
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(clock.context.drawImage).not.toHaveBeenCalled();
    expect(clock.pending()).toBe(0);
  });

  it('draws nothing and starts no controller with reduced animations or calm mode', () => {
    const start = vi.spyOn(controller, 'start');
    const created = vi.spyOn(document, 'createElement');
    for (const flags of [{ reducedMotion: true }, { calmMode: true }]) {
      setMotion(flags);
      const view = render(
        <SummonedPage pageKey="a" instant quality="low" controller={controller}>
          <input aria-label="field" />
        </SummonedPage>,
      );
      view.rerender(
        <SummonedPage pageKey="b" instant quality="low" controller={controller}>
          <input aria-label="field" />
        </SummonedPage>,
      );
      view.rerender(
        <SummonedPage pageKey="b" open={false} instant quality="low" controller={controller}>
          <input aria-label="field" />
        </SummonedPage>,
      );
      clock.advance(SUMMON_MS.afterSwap('full'));
      cleanup();
    }
    expect(start).not.toHaveBeenCalled();
    expect(clock.context.drawImage).not.toHaveBeenCalled();
    expect(created.mock.calls.filter(([tag]) => tag === 'canvas')).toHaveLength(0);
    expect(clock.requests()).toBe(0);
  });
});

describe('the app pages use the one layer', () => {
  it('draws for the resurrection dialog', () => {
    const start = vi.spyOn(summonController, 'start');
    render(
      <>
        <SummonLayer />
        <ResurrectConfirm
          request={{ ok: true, input: { nextAction: 'Draw' }, encourageReduced: true }}
          open
          onBack={vi.fn()}
          onConfirm={vi.fn()}
          onDismissed={vi.fn()}
        />
      </>,
    );
    expect(start.mock.calls[0]?.slice(1, 3)).toEqual(['full', 'summon']);
    expect(drawsDuring(SUMMON_MS.in('full'))).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterIn('full'));
  });

  it('draws for the pages of the book of the risen: the list, then the detail', () => {
    const saved = appStore.getState().data.projects;
    act(() => {
      appStore.setState((state) => ({ data: { ...state.data, projects: [makeProject('a', 'resurrected', 'Lantern map')] } }));
    });
    const machine = createRisenMachine();
    machine.send({ type: 'OPEN' });
    const view = render(
      <>
        <SummonLayer />
        <RisenBook machine={machine} />
      </>,
    );
    act(() => {
      machine.send({ type: 'COVER_OPENED' });
    });
    expect(drawsDuring(SUMMON_MS.in('full'))).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterIn('full'));
    const row = view.container.querySelector<HTMLElement>('.risen-row');
    expect(row).not.toBeNull();
    fireEvent.click(row as HTMLElement);
    expect(drawsDuring(SUMMON_MS.afterSwap('short'))).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterSwap('full'));
    view.unmount();
    act(() => {
      appStore.setState((state) => ({ data: { ...state.data, projects: saved } }));
    });
  });

  it('renders no canvas and draws nothing for the layer with reduced animations', () => {
    setMotion({ reducedMotion: true });
    const view = render(<SummonLayer />);
    expect(view.container.querySelector('canvas')).toBeNull();
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(clock.context.drawImage).not.toHaveBeenCalled();
  });
});
