import type { Project } from '../domain';

export interface RisenSections {
  resurrected: Project[];
  accomplished: Project[];
}

/**
 * Splits the projects into the two sections of the book of the risen. The input order is kept
 * and resting projects are in neither: their tombs show them.
 */
export function risenSections(projects: readonly Project[]): RisenSections {
  const sections: RisenSections = { resurrected: [], accomplished: [] };
  for (const project of projects) {
    if (project.status === 'resurrected') sections.resurrected.push(project);
    else if (project.status === 'accomplished') sections.accomplished.push(project);
  }
  return sections;
}
