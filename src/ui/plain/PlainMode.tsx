import { useMemo, useState } from 'react';
import type { Project } from '../../domain';
import { formatProjectDate, projectDate } from '../../grimoire/projectDate';
import { risenSections } from '../../grimoire/risenGroups';
import { useAppStore } from '../../store/appStore';
import { COPY, errorMessage, projectRow, risenRibbonLabel } from '../copy';
import { Button, Choice, Panel } from '../kit';
import ExportImport from '../menu/ExportImport';
import PlainConfirm from './PlainConfirm';
import PlainCreate from './PlainCreate';
import PlainDetail from './PlainDetail';
import PlainResurrect from './PlainResurrect';

type PlainSection = 'resting' | 'resurrected' | 'accomplished';

type PlainView =
  | { name: 'list' }
  | { name: 'create' }
  | { name: 'detail'; id: string }
  | { name: 'resurrect'; id: string }
  | { name: 'confirm'; id: string };

const LIST: PlainView = { name: 'list' };

const EMPTY_LINE: Record<PlainSection, string> = {
  resting: COPY.plain.emptyResting,
  resurrected: COPY.plain.emptyResurrected,
  accomplished: COPY.plain.emptyAccomplished,
};

interface PlainModeProps {
  /** Present when the 3D scene works: the way back to the night. */
  onBack?: () => void;
  /** Lines shown above the pages, for example why the scene is not shown. */
  notice?: readonly string[];
}

/**
 * The whole graveyard in plain pages, with no 3D: list by status, create, read and edit, resurrect,
 * rest again, honor, delete with confirmation, export and import. It reads and writes the one store
 * through the same pure rules as the scene and never touches the pointer or the input lock.
 */
export default function PlainMode({ onBack, notice = [] }: PlainModeProps) {
  const projects = useAppStore((state) => state.data.projects);
  const [view, setView] = useState<PlainView>(LIST);
  const [section, setSection] = useState<PlainSection>('resting');
  const [line, setLine] = useState<string | null>(null);

  const groups = useMemo(() => {
    const { resurrected, accomplished } = risenSections(projects);
    return { resting: projects.filter((project) => project.status === 'resting'), resurrected, accomplished };
  }, [projects]);

  const show = (next: PlainView, message: string | null = null): void => {
    setView(next);
    setLine(message);
  };
  const showList = (next: PlainSection, message: string | null): void => {
    setSection(next);
    show(LIST, message);
  };

  const selected = view.name === 'list' || view.name === 'create' ? undefined : projects.find((project) => project.id === view.id);
  const visible: readonly Project[] = groups[section];
  const options = [
    { value: 'resting', label: risenRibbonLabel(COPY.plain.resting, groups.resting.length) },
    { value: 'resurrected', label: risenRibbonLabel(COPY.plain.resurrected, groups.resurrected.length) },
    { value: 'accomplished', label: risenRibbonLabel(COPY.plain.accomplished, groups.accomplished.length) },
  ] as const;

  return (
    <div className="plain-layer">
      <Panel className="plain-page" role="dialog" aria-label={COPY.plain.dialog} data-testid="plain-page" data-view={view.name}>
        <h2>{COPY.plain.title}</h2>
        {notice.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {view.name === 'list' ? (
          <>
            <p className="plain-hint">{COPY.plain.intro}</p>
            <Choice<PlainSection> value={section} options={options} onChange={setSection} label={COPY.plain.ribbon} />
            {visible.length === 0 ? (
              <p className="risen-empty" data-testid="plain-empty">
                {EMPTY_LINE[section]}
              </p>
            ) : (
              <ul className="risen-rows" data-testid="plain-rows">
                {visible.map((project) => (
                  <li key={project.id}>
                    <Button className="risen-row" onClick={() => show({ name: 'detail', id: project.id })}>
                      {projectRow(project.title, formatProjectDate(projectDate(project)))}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {line !== null ? (
              <p role="status" className="plain-line" data-testid="plain-line">
                {line}
              </p>
            ) : null}
            <div className="plain-row">
              <Button onClick={() => show({ name: 'create' })}>{COPY.plain.create}</Button>
              {onBack !== undefined ? <Button onClick={onBack}>{COPY.plain.back}</Button> : null}
            </div>
            <h3>{COPY.plain.dataTitle}</h3>
            <ExportImport />
          </>
        ) : view.name === 'create' ? (
          <PlainCreate onCreated={() => showList('resting', COPY.plain.created)} onCancel={() => show(LIST)} />
        ) : selected === undefined ? (
          <>
            <p>{errorMessage('not_found')}</p>
            <Button onClick={() => show(LIST)}>{COPY.risen.back}</Button>
          </>
        ) : view.name === 'resurrect' ? (
          <PlainResurrect
            projectId={selected.id}
            title={selected.title}
            onDone={() => showList('resurrected', COPY.plain.resurrectedLine)}
            onCancel={() => show({ name: 'detail', id: selected.id })}
          />
        ) : view.name === 'confirm' ? (
          <PlainConfirm
            projectId={selected.id}
            title={selected.title}
            onDeleted={() => showList(section, COPY.plain.deletedLine)}
            onKeep={() => show({ name: 'detail', id: selected.id })}
          />
        ) : (
          <PlainDetail
            project={selected}
            projects={projects}
            onBack={() => show(LIST)}
            onResurrect={() => show({ name: 'resurrect', id: selected.id })}
            onAskDelete={() => show({ name: 'confirm', id: selected.id })}
          />
        )}
      </Panel>
    </div>
  );
}
