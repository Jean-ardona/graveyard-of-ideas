/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { allocateSlot, honor, restAgain, remove } from '../domain';
import type { Project } from '../domain';
import { canDelete, canHonor, canRestAgain, restAgainNotice } from '../grimoire/risenGuards';
import { createGraveyardStore } from '../store';
import { errorMessage } from '../ui/copy';
import { makeProject, projectListArb } from './risenFixtures';

const RUNS = { numRuns: 200 };
const SOURCE = import.meta.glob<string>('../grimoire/risenGuards.ts', { query: '?raw', import: 'default', eager: true });

/** A store holding exactly these projects; no storage, so nothing is saved. */
function storeWith(projects: Project[]) {
  const store = createGraveyardStore(null);
  store.setState({ data: { ...store.getState().data, projects } });
  return store;
}

describe('risen guards', () => {
  it('Feature: graveyard-core, Property 99: Action guards agree with the domain', () => {
    fc.assert(
      fc.property(projectListArb, (projects) => {
        for (const project of projects) {
          expect(canHonor(project)).toBe(honor(project.id, {}, projects).ok);
          expect(canRestAgain(project, projects)).toBe(restAgain(project.id, projects).ok);
          expect(canDelete(project)).toBe(remove(project.id, projects).ok);
        }
        const full = allocateSlot(projects) === null;
        expect(restAgainNotice(projects)).toBe(full ? errorMessage('graveyard_full') : null);
        if (full) {
          for (const project of projects) expect(canRestAgain(project, projects)).toBe(false);
        }
      }),
      RUNS,
    );
  });

  it('Feature: graveyard-core, Property 99: A store action whose guard is false leaves the projects list identical', () => {
    fc.assert(
      fc.property(projectListArb, (projects) => {
        const store = storeWith(projects);
        for (const project of projects) {
          if (!canHonor(project)) {
            store.getState().honor(project.id, {});
            expect(store.getState().data.projects).toBe(projects);
          }
          if (!canRestAgain(project, projects)) {
            store.getState().restAgain(project.id);
            expect(store.getState().data.projects).toBe(projects);
          }
        }
        store.getState().remove('missing');
        expect(store.getState().data.projects).toBe(projects);
      }),
      RUNS,
    );
  });

  it('refuses honor on resting and accomplished projects and Let it rest on a full graveyard', () => {
    const resting = Array.from({ length: 12 }, (_, i) => makeProject(`r${i}`, 'resting', 'R', i));
    const risen = makeProject('x', 'resurrected', 'X');
    const done = makeProject('y', 'accomplished', 'Y');
    const projects = [...resting, risen, done];
    expect(canHonor(resting[0] as Project)).toBe(false);
    expect(canHonor(done)).toBe(false);
    expect(canHonor(risen)).toBe(true);
    expect(canRestAgain(risen, projects)).toBe(false);
    expect(canRestAgain(risen, projects.slice(1))).toBe(true);
    expect(canRestAgain(done, projects.slice(1))).toBe(false);
    expect(restAgainNotice(projects)).toBe('The graveyard has no free tomb right now.');
  });

  it('is pure: no React, Three.js, DOM, store, timers or randomness', () => {
    const source = Object.values(SOURCE)[0] ?? '';
    expect(source).not.toMatch(/from 'react|from 'three|@react-three|from '..\/store|setTimeout|requestAnimationFrame|Math\.random|\bdocument\b|\bwindow\b/);
  });
});
