import fc from 'fast-check';
import { MAX_SLOTS } from '../domain';
import type { Project, Status } from '../domain';

const NOW = '2026-01-01T00:00:00.000Z';

/** Titles that include empty, whitespace-only and non-Latin text. */
export const titleArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 20 }),
  fc.constantFrom('', '   ', '墓地のアイデア', 'Покой с миром', 'a\nb'),
);

export function makeProject(id: string, status: Status, title: string, slot?: number): Project {
  return {
    id,
    title,
    description: 'An idea',
    notes: '',
    links: [],
    status,
    ...(status === 'resting' && slot !== undefined ? { slot } : {}),
    ...(status === 'resurrected' ? { nextAction: 'One small step' } : {}),
    history: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const STATUSES: readonly Status[] = ['resting', 'resurrected', 'accomplished'];

/**
 * Project lists with unique ids and random statuses. Resting projects own distinct slots, and the
 * graveyard is full (twelve resting projects) in about a third of the lists.
 */
export const projectListArb: fc.Arbitrary<Project[]> = fc
  .record({
    statuses: fc.array(fc.constantFrom(...STATUSES), { maxLength: 18 }),
    full: fc.boolean(),
    titles: fc.array(titleArb, { minLength: 40, maxLength: 40 }),
  })
  .map(({ statuses, full, titles }) => {
    const all: Status[] = full ? [...Array<Status>(MAX_SLOTS).fill('resting'), ...statuses] : statuses;
    let nextSlot = 0;
    return all.map((status, index) => {
      const restingFits = status === 'resting' && nextSlot < MAX_SLOTS;
      const slot = restingFits ? nextSlot++ : undefined;
      const effective: Status = status === 'resting' && !restingFits ? 'resurrected' : status;
      return makeProject(`p${index}`, effective, titles[index % titles.length] ?? '', slot);
    });
  });
