/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { exportData } from '../domain';
import { createRisenMachine, routeRisenKey } from '../interaction/risenMachine';
import type { RisenEvent, RisenMachine, RisenPhase, RisenView } from '../interaction/risenMachine';
import { isRevealPending, resetRevealPending, revealPendingCount } from '../interaction/revealPending';
import { createGraveyardStore } from '../store';

const RUNS = { numRuns: 200 };
const SOURCE = import.meta.glob<string>('../interaction/risenMachine.ts', { query: '?raw', import: 'default', eager: true });

const PHASES: RisenPhase[] = ['closed', 'opening', 'open', 'dissolving', 'covering'];
const VIEWS: RisenView[] = ['list', 'detail', 'confirm'];
const IDS = ['a', 'b', 'c', ''];

const eventArb: fc.Arbitrary<RisenEvent> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom<RisenEvent>({ type: 'OPEN' }, { type: 'COVER_OPENED' }) },
  { weight: 4, arbitrary: fc.constantFrom(...IDS).map((id): RisenEvent => ({ type: 'SELECT', id })) },
  { weight: 2, arbitrary: fc.constantFrom(...IDS).map((id): RisenEvent => ({ type: 'REST_SAVED', id })) },
  {
    weight: 2,
    arbitrary: fc
      .constantFrom<string>('resurrected', 'accomplished', 'resting', '')
      .map((section): RisenEvent => ({ type: 'SET_SECTION', section: section as 'resurrected' })),
  },
  { weight: 1, arbitrary: fc.constantFrom<RisenEvent>({ type: 'DELETE_FAILED', error: 'not_found' }, { type: 'DELETE_FAILED', error: 'unavailable' }) },
  {
    weight: 8,
    arbitrary: fc.constantFrom<RisenEvent>(
      { type: 'BACK' },
      { type: 'ASK_DELETE' },
      { type: 'CANCEL_DELETE' },
      { type: 'CONFIRM_DELETE' },
      { type: 'DELETE_OK' },
      { type: 'CLOSE' },
      { type: 'PAGES_GONE' },
      { type: 'COVER_CLOSED' },
      { type: 'SKIP' },
    ),
  },
);
const sequenceArb = fc.array(eventArb, { maxLength: 60 });

/** A machine in `open` with the list on screen. */
function openMachine(): RisenMachine {
  const machine = createRisenMachine();
  machine.send({ type: 'OPEN' });
  machine.send({ type: 'COVER_OPENED' });
  return machine;
}

/** The export without its timestamp, which changes with every call. */
function exported(data: Parameters<typeof exportData>[0]): string {
  return exportData(data).replace(/"exportedAt":"[^"]*"/, '"exportedAt":0');
}

function snapshot(machine: RisenMachine): string {
  return JSON.stringify(machine.state);
}

function expectInvariants(machine: RisenMachine): void {
  const { phase, view, selectedId, deleting, error, revealId } = machine.state;
  if (phase === 'closed') {
    expect(view).toBe('list');
    expect(selectedId).toBeNull();
    expect(deleting).toBe(false);
    expect(error).toBeNull();
  }
  if (view === 'detail' || view === 'confirm') expect(selectedId).not.toBeNull();
  if (view === 'list') expect(selectedId).toBeNull();
  if (deleting) expect(view).toBe('confirm');
  if (revealId !== null) expect(['dissolving', 'covering']).toContain(phase);
}

const VIEW_EVENTS = new Set(['SET_SECTION', 'SELECT', 'BACK', 'ASK_DELETE', 'CANCEL_DELETE', 'CONFIRM_DELETE', 'DELETE_OK', 'DELETE_FAILED', 'REST_SAVED']);

describe('risenMachine', () => {
  it('Feature: graveyard-core, Property 97: The view machine stays consistent', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        const machine = createRisenMachine();
        expectInvariants(machine);
        for (const event of events) {
          const phaseBefore = machine.phase();
          const before = snapshot(machine);
          const effect = machine.send(event);
          if (VIEW_EVENTS.has(event.type) && effect.kind !== 'ignored') expect(phaseBefore).toBe('open');
          if (effect.kind === 'ignored') expect(snapshot(machine)).toBe(before);
          expectInvariants(machine);
          expect(machine.uiMode() === 'risen').toBe(machine.phase() !== 'closed');
          expect(machine.inputLocked()).toBe(machine.phase() !== 'closed');
          expect(machine.pointerReleased()).toBe(machine.phase() === 'opening' || machine.phase() === 'open');
        }
      }),
      RUNS,
    );
  });

  it('Feature: graveyard-core, Property 97: Escape steps back one level at a time once landed', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        const machine = createRisenMachine();
        for (const event of events) machine.send(event);
        if (machine.phase() !== 'open' || machine.state.deleting) return;
        const levels: RisenView[] = [];
        for (let guard = 0; guard < 6 && machine.phase() === 'open'; guard += 1) {
          levels.push(machine.state.view);
          const key = routeRisenKey('Escape', machine.phase(), machine.state.view, true);
          expect(key).not.toBeNull();
          if (key === 'LAND') throw new Error('landed pages never route LAND');
          machine.send({ type: key as 'BACK' });
        }
        const order: RisenView[] = ['confirm', 'detail', 'list'];
        expect(levels).toEqual(order.slice(order.indexOf(levels[0] as RisenView)));
        expect(machine.phase()).toBe('dissolving');
      }),
      RUNS,
    );
  });

  it('Feature: graveyard-core, Property 98: Delete never happens without a confirmation', () => {
    fc.assert(
      fc.property(sequenceArb, (events) => {
        const machine = createRisenMachine();
        let deletesThisEntry = 0;
        for (const event of events) {
          const { phase, view, deleting } = machine.state;
          const effect = machine.send(event);
          if (machine.state.view === 'confirm' && view !== 'confirm') deletesThisEntry = 0;
          if (effect.kind === 'delete') {
            expect(event.type).toBe('CONFIRM_DELETE');
            expect([phase, view, deleting]).toEqual(['open', 'confirm', false]);
            expect(effect.id).toBe(machine.state.selectedId);
            deletesThisEntry += 1;
            expect(deletesThisEntry).toBe(1);
          }
          if (['CANCEL_DELETE', 'BACK', 'CLOSE', 'SKIP'].includes(event.type) && effect.kind !== 'ignored') {
            expect(machine.state.deleting).toBe(false);
          }
        }
      }),
      RUNS,
    );
    for (const key of ['Enter', ' ', 'Escape', 'Delete', 'x']) {
      for (const phase of PHASES) {
        for (const view of VIEWS) {
          for (const landed of [true, false]) {
            expect(routeRisenKey(key, phase, view, landed) as string | null).not.toBe('CONFIRM_DELETE');
            expect(routeRisenKey(key, phase, view, landed) as string | null).not.toBe('ASK_DELETE');
          }
        }
      }
    }
  });

  it('Feature: graveyard-core, Property 100: The UI state is never persisted', () => {
    resetRevealPending();
    fc.assert(
      fc.property(sequenceArb, (events) => {
        const store = createGraveyardStore(null);
        const before = exported(store.getState().data);
        const machine = createRisenMachine();
        for (const event of events) machine.send(event);
        const after = exported(store.getState().data);
        expect(after).toBe(before);
        expect(after).not.toMatch(/"(phase|view|section|selectedId|revealId|deleting)"/);
        expect(Object.keys(store.getState())).not.toEqual(expect.arrayContaining(['phase', 'selectedId', 'revealId']));
        expect(revealPendingCount()).toBe(0);
        const fresh = createRisenMachine();
        expect(fresh.state).toEqual({
          phase: 'closed',
          view: 'list',
          section: 'resurrected',
          selectedId: null,
          revealId: null,
          error: null,
          deleting: false,
        });
        expect(fresh.takeReveal()).toBeNull();
        expect(IDS.some((id) => isRevealPending(id))).toBe(false);
      }),
      RUNS,
    );
  });

  describe('events', () => {
    it('accepts OPEN only from closed', () => {
      const machine = createRisenMachine();
      expect(machine.send({ type: 'OPEN' }).kind).toBe('applied');
      expect(machine.phase()).toBe('opening');
      expect(machine.send({ type: 'OPEN' }).kind).toBe('ignored');
      machine.send({ type: 'COVER_OPENED' });
      expect(machine.send({ type: 'OPEN' }).kind).toBe('ignored');
    });

    it('lands in the list view with the resurrected section when the cover opens', () => {
      const machine = openMachine();
      expect(machine.state).toMatchObject({ phase: 'open', view: 'list', section: 'resurrected', selectedId: null });
    });

    it('switches the section only on the list', () => {
      const machine = openMachine();
      machine.send({ type: 'SET_SECTION', section: 'accomplished' });
      expect(machine.state.section).toBe('accomplished');
      machine.send({ type: 'SELECT', id: 'a' });
      machine.send({ type: 'SET_SECTION', section: 'resurrected' });
      expect(machine.state.section).toBe('accomplished');
    });

    it('ignores SELECT with an empty id', () => {
      const machine = openMachine();
      expect(machine.send({ type: 'SELECT', id: '' }).kind).toBe('ignored');
      expect(machine.state.view).toBe('list');
    });

    it('needs ASK_DELETE before the confirmation page, and confirms nothing from the detail page', () => {
      const machine = openMachine();
      machine.send({ type: 'SELECT', id: 'a' });
      expect(machine.send({ type: 'CONFIRM_DELETE' }).kind).toBe('ignored');
      expect(machine.state.deleting).toBe(false);
      machine.send({ type: 'ASK_DELETE' });
      expect(machine.state.view).toBe('confirm');
      expect(machine.send({ type: 'CONFIRM_DELETE' })).toEqual({ kind: 'delete', id: 'a' });
    });

    it('ignores a second CONFIRM_DELETE while deleting', () => {
      const machine = openMachine();
      machine.send({ type: 'SELECT', id: 'a' });
      machine.send({ type: 'ASK_DELETE' });
      machine.send({ type: 'CONFIRM_DELETE' });
      expect(machine.send({ type: 'CONFIRM_DELETE' }).kind).toBe('ignored');
      expect(machine.send({ type: 'CANCEL_DELETE' }).kind).toBe('ignored');
      expect(machine.state.deleting).toBe(true);
    });

    it('returns to the list after DELETE_OK and to the detail page with the error after DELETE_FAILED', () => {
      const ok = openMachine();
      ok.send({ type: 'SELECT', id: 'a' });
      ok.send({ type: 'ASK_DELETE' });
      ok.send({ type: 'CONFIRM_DELETE' });
      ok.send({ type: 'DELETE_OK' });
      expect(ok.state).toMatchObject({ view: 'list', selectedId: null, deleting: false, error: null });

      const failed = openMachine();
      failed.send({ type: 'SELECT', id: 'a' });
      failed.send({ type: 'ASK_DELETE' });
      failed.send({ type: 'CONFIRM_DELETE' });
      failed.send({ type: 'DELETE_FAILED', error: 'not_found' });
      expect(failed.state).toMatchObject({ view: 'detail', selectedId: 'a', deleting: false, error: 'not_found' });
      expect(failed.send({ type: 'DELETE_OK' }).kind).toBe('ignored');
    });

    it('ignores REST_SAVED for another id and dissolves for the selected one, keeping the reveal for once', () => {
      const machine = openMachine();
      machine.send({ type: 'SELECT', id: 'a' });
      expect(machine.send({ type: 'REST_SAVED', id: 'b' }).kind).toBe('ignored');
      expect(machine.phase()).toBe('open');
      machine.send({ type: 'REST_SAVED', id: 'a' });
      expect(machine.state).toMatchObject({ phase: 'dissolving', revealId: 'a' });
      machine.send({ type: 'PAGES_GONE' });
      machine.send({ type: 'COVER_CLOSED' });
      expect(machine.phase()).toBe('closed');
      expect(machine.state.revealId).toBeNull();
      expect(machine.takeReveal()).toBe('a');
      expect(machine.takeReveal()).toBeNull();
    });

    it('keeps the reveal when the close is skipped, and drops it on the next OPEN', () => {
      const machine = openMachine();
      machine.send({ type: 'SELECT', id: 'a' });
      machine.send({ type: 'REST_SAVED', id: 'a' });
      machine.send({ type: 'SKIP' });
      expect(machine.phase()).toBe('closed');
      expect(machine.takeReveal()).toBe('a');

      machine.send({ type: 'OPEN' });
      expect(machine.takeReveal()).toBeNull();
    });

    it('goes straight to covering when CLOSE arrives while the cover opens', () => {
      const machine = createRisenMachine();
      machine.send({ type: 'OPEN' });
      machine.send({ type: 'CLOSE' });
      expect(machine.phase()).toBe('covering');
      machine.send({ type: 'COVER_CLOSED' });
      expect(machine.phase()).toBe('closed');
    });

    it('lands SKIP from opening in open, and from dissolving and covering in closed', () => {
      const opening = createRisenMachine();
      opening.send({ type: 'OPEN' });
      opening.send({ type: 'SKIP' });
      expect(opening.state).toMatchObject({ phase: 'open', view: 'list' });

      const dissolving = openMachine();
      dissolving.send({ type: 'CLOSE' });
      expect(dissolving.phase()).toBe('dissolving');
      dissolving.send({ type: 'SKIP' });
      expect(dissolving.phase()).toBe('closed');

      const covering = openMachine();
      covering.send({ type: 'CLOSE' });
      covering.send({ type: 'PAGES_GONE' });
      expect(covering.phase()).toBe('covering');
      covering.send({ type: 'SKIP' });
      expect(covering.phase()).toBe('closed');
      expect(covering.send({ type: 'SKIP' }).kind).toBe('ignored');
    });

    it('resets the view when it closes and notifies subscribers only for accepted events', () => {
      const machine = openMachine();
      let calls = 0;
      const stop = machine.subscribe(() => (calls += 1));
      const version = machine.version();
      machine.send({ type: 'PAGES_GONE' });
      expect(calls).toBe(0);
      expect(machine.version()).toBe(version);
      machine.send({ type: 'SELECT', id: 'a' });
      expect(calls).toBe(1);
      machine.send({ type: 'CLOSE' });
      machine.send({ type: 'PAGES_GONE' });
      machine.send({ type: 'COVER_CLOSED' });
      expect(machine.state).toMatchObject({ phase: 'closed', view: 'list', selectedId: null, deleting: false, error: null });
      stop();
      machine.send({ type: 'OPEN' });
      expect(calls).toBe(4);
    });
  });

  describe('routeRisenKey', () => {
    it('lands the page first with Escape, Enter or Space', () => {
      for (const key of ['Escape', 'Enter', ' ']) {
        for (const view of VIEWS) expect(routeRisenKey(key, 'open', view, false)).toBe('LAND');
      }
      expect(routeRisenKey('a', 'open', 'list', false)).toBeNull();
    });

    it('maps Escape to one step back per view once landed', () => {
      expect(routeRisenKey('Escape', 'open', 'confirm', true)).toBe('CANCEL_DELETE');
      expect(routeRisenKey('Escape', 'open', 'detail', true)).toBe('BACK');
      expect(routeRisenKey('Escape', 'open', 'list', true)).toBe('CLOSE');
      expect(routeRisenKey('Escape', 'opening', 'list', true)).toBe('CLOSE');
      expect(routeRisenKey('Escape', 'dissolving', 'list', true)).toBe('SKIP');
      expect(routeRisenKey('Escape', 'covering', 'list', true)).toBe('SKIP');
      expect(routeRisenKey('Escape', 'closed', 'list', true)).toBeNull();
    });

    it('gives nothing for Enter or Space after landing, so Enter never deletes', () => {
      for (const view of VIEWS) {
        expect(routeRisenKey('Enter', 'open', view, true)).toBeNull();
        expect(routeRisenKey(' ', 'open', view, true)).toBeNull();
      }
    });
  });

  it('is pure: no React, Three.js, DOM, store, timers or randomness', () => {
    const source = Object.values(SOURCE)[0] ?? '';
    expect(source).not.toMatch(/from 'react|from 'three|@react-three|from '..\/store|setTimeout|requestAnimationFrame|Math\.random|\bdocument\b|\bwindow\b/);
  });
});
