import { useState } from 'react';
import type { Project } from '../../domain';
import ProjectDetail, { DETAIL_FIELDS } from '../../grimoire/ProjectDetail';
import RisenActions from '../../grimoire/RisenActions';
import { restProjectData } from '../../grimoire/risenData';
import type { FieldSpec } from '../../book/FieldEditor';
import { COPY } from '../copy';
import { Button } from '../kit';

/** Every editable text of a project: the book's fields, with the reason it rests after the idea. */
const PLAIN_FIELDS: readonly FieldSpec[] = [
  ...DETAIL_FIELDS.slice(0, 1),
  { field: 'abandonReason', label: COPY.plain.whyItRests, multiline: true },
  ...DETAIL_FIELDS.slice(1),
];

interface PlainDetailProps {
  project: Project;
  projects: Project[];
  onBack: () => void;
  onResurrect: () => void;
  onAskDelete: () => void;
}

/**
 * One project in plain pages: the book's detail page and actions, plus Resurrect for a resting
 * project. Let it rest here is data only: no reveal is handed to the scene.
 */
export default function PlainDetail({ project, projects, onBack, onResurrect, onAskDelete }: PlainDetailProps) {
  const [line, setLine] = useState<string | null>(null);

  return (
    <ProjectDetail project={project} onBack={onBack} fields={PLAIN_FIELDS}>
      {project.status === 'resting' ? (
        <div className="risen-action">
          <Button onClick={onResurrect}>{COPY.book.resurrect}</Button>
        </div>
      ) : null}
      <RisenActions
        project={project}
        projects={projects}
        onAskDelete={onAskDelete}
        onRest={(reason) => {
          const outcome = restProjectData(project.id, reason);
          if (outcome.ok) setLine(COPY.plain.restedLine);
          return outcome;
        }}
      />
      {line !== null ? (
        <p role="status" className="plain-line" data-testid="plain-detail-line">
          {line}
        </p>
      ) : null}
    </ProjectDetail>
  );
}
