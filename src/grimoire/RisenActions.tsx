import { useState } from 'react';
import { maxLengthOf } from '../domain';
import type { Project } from '../domain';
import { risenMachine } from '../interaction/risenMachine';
import type { RisenMachine } from '../interaction/risenMachine';
import { letProjectRest } from '../interaction/risenSession';
import { COPY } from '../ui/copy';
import { honorProject } from './risenData';
import type { RisenActionResult } from './risenData';
import { Button, Field } from '../ui/kit';
import { canDelete, canHonor, canRestAgain, restAgainNotice } from './risenGuards';

interface RisenActionsProps {
  project: Project;
  /** Every project, to tell whether a tomb is free. */
  projects: Project[];
  machine?: RisenMachine;
  /** Replaces the book's rest-again step; the plain pages pass a data-only one. */
  onRest?: (reason: string) => RisenActionResult;
  /** Replaces the book's request for the confirmation page. */
  onAskDelete?: () => void;
}

/**
 * The three actions of the detail page. Honor and Let it rest appear only when the guards allow them
 * and each saves before anything is shown; Delete only opens the confirmation page.
 */
export default function RisenActions({ project, projects, machine = risenMachine, onRest, onAskDelete }: RisenActionsProps) {
  const [result, setResult] = useState('');
  const [link, setLink] = useState('');
  const [reason, setReason] = useState('');
  const [line, setLine] = useState<string | null>(null);
  const restNotice = project.status === 'resurrected' && !canRestAgain(project, projects) ? restAgainNotice(projects) : null;
  const honor = (): void => {
    const outcome = honorProject(project.id, { result, resultLink: link });
    setLine(outcome.ok ? COPY.risen.honored : outcome.message);
  };
  const rest = (): void => {
    const outcome = onRest !== undefined ? onRest(reason) : letProjectRest(project.id, reason, machine);
    if (!outcome.ok) setLine(outcome.message);
  };
  return (
    <section className="risen-actions" data-testid="risen-actions">
      {canHonor(project) ? (
        <div className="risen-action">
          <h4>{COPY.risen.honorTitle}</h4>
          <p className="risen-hint">{COPY.risen.honorHint}</p>
          <label htmlFor="risen-result">{COPY.risen.result}</label>
          <Field id="risen-result" value={result} maxLength={maxLengthOf('goal')} onValueChange={setResult} />
          <label htmlFor="risen-link">{COPY.risen.resultLink}</label>
          <Field id="risen-link" value={link} maxLength={maxLengthOf('goal')} onValueChange={setLink} />
          <Button tone="ink" onClick={honor}>{COPY.risen.honor}</Button>
        </div>
      ) : null}
      {project.status === 'resurrected' ? (
        <div className="risen-action">
          <h4>{COPY.risen.restTitle}</h4>
          {restNotice === null ? (
            <>
              <label htmlFor="risen-reason">{COPY.risen.restReason}</label>
              <Field
                id="risen-reason"
                value={reason}
                multiline
                rows={2}
                maxLength={maxLengthOf('abandonReason')}
                onValueChange={setReason}
              />
              <Button tone="ink" onClick={rest}>{COPY.risen.rest}</Button>
            </>
          ) : (
            <p className="risen-hint" data-testid="risen-rest-notice">
              {restNotice}
            </p>
          )}
        </div>
      ) : null}
      {line !== null ? (
        <p role="status" className="risen-line" data-testid="risen-line">
          {line}
        </p>
      ) : null}
      {canDelete(project) ? (
        <Button tone="ink" className="risen-delete" onClick={onAskDelete ?? (() => machine.send({ type: 'ASK_DELETE' }))}>
          {COPY.risen.deleteAction}
        </Button>
      ) : null}
    </section>
  );
}