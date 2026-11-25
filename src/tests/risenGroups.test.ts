/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { risenSections } from '../grimoire/risenGroups';
import { makeProject, projectListArb } from './risenFixtures';

const RUNS = { numRuns: 200 };
const SOURCE = import.meta.glob<string>('../grimoire/risenGroups.ts', { query: '?raw', import: 'default', eager: true });

describe('risenSections', () => {
  it('Feature: graveyard-core, Property 96: Every project is in exactly one section', () => {
    fc.assert(
      fc.property(projectListArb, (projects) => {
        const { resurrected, accomplished } = risenSections(projects);
        expect(resurrected.every((p) => p.status === 'resurrected')).toBe(true);
        expect(accomplished.every((p) => p.status === 'accomplished')).toBe(true);
        for (const project of projects) {
          const hits = [...resurrected, ...accomplished].filter((p) => p === project).length;
          expect(hits).toBe(project.status === 'resting' ? 0 : 1);
        }
        const ids = (list: typeof projects) => list.map((p) => p.id);
        expect(ids(resurrected)).toEqual(ids(projects.filter((p) => p.status === 'resurrected')));
        expect(ids(accomplished)).toEqual(ids(projects.filter((p) => p.status === 'accomplished')));
        expect(resurrected.length + accomplished.length).toBe(projects.filter((p) => p.status !== 'resting').length);
      }),
      RUNS,
    );
  });

  it('returns two empty sections for no projects and does not change its input', () => {
    expect(risenSections([])).toEqual({ resurrected: [], accomplished: [] });
    const projects = [makeProject('a', 'resurrected', 'A'), makeProject('b', 'resting', 'B', 0)];
    const copy = structuredClone(projects);
    risenSections(projects);
    expect(projects).toEqual(copy);
  });

  it('is pure: no React, Three.js, DOM, store, timers or randomness', () => {
    const source = Object.values(SOURCE)[0] ?? '';
    expect(source).not.toMatch(/from 'react|from 'three|@react-three|from '..\/store|setTimeout|requestAnimationFrame|Math\.random|\bdocument\b|\bwindow\b/);
  });
});
