import type { Project } from '../domain';
import type { RisenSection } from '../interaction/risenMachine';
import { COPY, projectRow, risenRibbonLabel } from '../ui/copy';
import { Button, Choice } from '../ui/kit';
import { formatProjectDate, projectDate } from './projectDate';
import type { RisenSections } from './risenGroups';

interface RisenListProps {
  sections: RisenSections;
  section: RisenSection;
  onSection: (section: RisenSection) => void;
  onSelect: (id: string) => void;
}

/**
 * The list page of the book of the risen: a ribbon to switch between the two sections, then one row
 * per project with its title and date. A row only selects; nothing is edited on this page.
 */
export default function RisenList({ sections, section, onSection, onSelect }: RisenListProps) {
  const projects: readonly Project[] = sections[section];
  const options = [
    { value: 'resurrected', label: risenRibbonLabel(COPY.risen.resurrected, sections.resurrected.length) },
    { value: 'accomplished', label: risenRibbonLabel(COPY.risen.accomplished, sections.accomplished.length) },
  ] as const;
  return (
    <>
      <Choice<RisenSection> value={section} options={options} onChange={onSection} label={COPY.risen.ribbon} />
      {projects.length === 0 ? (
        <p className="risen-empty" data-testid="risen-empty">
          {section === 'resurrected' ? COPY.risen.emptyResurrected : COPY.risen.emptyAccomplished}
        </p>
      ) : (
        <ul className="risen-rows" data-testid="risen-rows">
          {projects.map((project) => (
            <li key={project.id}>
              <Button className="risen-row" onClick={() => onSelect(project.id)}>
                {projectRow(project.title, formatProjectDate(projectDate(project)))}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
