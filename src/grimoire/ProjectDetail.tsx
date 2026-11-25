import type { ReactNode } from 'react';
import type { Project } from '../domain';
import FieldEditor from '../book/FieldEditor';
import type { FieldSpec } from '../book/FieldEditor';
import { COPY, projectRow } from '../ui/copy';
import { Button } from '../ui/kit';
import { formatProjectDate, projectDate } from './projectDate';

const STATUS_LABEL = {
  resting: COPY.grimoire.resting,
  resurrected: COPY.grimoire.resurrected,
  accomplished: COPY.grimoire.accomplished,
} as const;

/** The editable pages of a project, in reading order. The title and the status line are read-only. */
export const DETAIL_FIELDS: readonly FieldSpec[] = [
  { field: 'description', label: COPY.book.idea, multiline: true },
  { field: 'nextAction', label: COPY.book.nextAction, multiline: false },
  { field: 'reducedVersion', label: COPY.book.smallerVersion, multiline: true },
  { field: 'goal', label: COPY.grimoire.detailGoal, multiline: false },
  { field: 'epitaph', label: COPY.risen.epitaph, multiline: false },
  { field: 'notes', label: COPY.grimoire.detailNotes, multiline: true },
];

interface ProjectDetailProps {
  project: Project;
  onBack: () => void;
  /** The editable fields, in order. The book of the risen uses DETAIL_FIELDS. */
  fields?: readonly FieldSpec[];
  /** The actions, shown below the fields. */
  children?: ReactNode;
}

/**
 * One project: the title and status line, its text fields (each saved as it changes), the final
 * result and link once it is accomplished, then the actions given by the caller.
 */
export default function ProjectDetail({ project, onBack, fields = DETAIL_FIELDS, children }: ProjectDetailProps) {
  const readOnly: readonly (readonly [string, string | undefined])[] = [
    [COPY.risen.result, project.result],
    [COPY.risen.resultLink, project.resultLink],
  ];
  return (
    <article className="grimoire-detail">
      <h3>{project.title}</h3>
      <p className="grimoire-detail-status">
        {projectRow(STATUS_LABEL[project.status], formatProjectDate(projectDate(project)))}
      </p>
      <dl>
        {readOnly
          .filter(([, value]) => value !== undefined && value.trim() !== '')
          .map(([label, value]) => (
            <div key={label} className="grimoire-detail-row">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {fields.map((spec) => (
        <FieldEditor
          key={project.id + spec.field}
          projectId={project.id}
          spec={spec}
          saved={project[spec.field] ?? ''}
        />
      ))}
      {children}
      <Button onClick={onBack}>{COPY.grimoire.back}</Button>
    </article>
  );
}