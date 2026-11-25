import { useState } from 'react';
import { appStore } from '../../store/appStore';
import { COPY, errorMessage } from '../copy';
import { Button, Field } from '../kit';

interface PlainResurrectProps {
  projectId: string;
  title: string;
  onDone: () => void;
  onCancel: () => void;
}

/**
 * The page that wakes a resting project: a next action is required, a smaller version is optional.
 * It uses the store's save-first `resurrect`, the action of the 3D book, and plays no sequence.
 */
export default function PlainResurrect({ projectId, title, onDone, onCancel }: PlainResurrectProps) {
  const [nextAction, setNextAction] = useState('');
  const [reduced, setReduced] = useState('');
  const [line, setLine] = useState<string | null>(null);

  const confirm = (): void => {
    const smaller = reduced.trim();
    const result = appStore.getState().resurrect(projectId, {
      nextAction: nextAction.trim(),
      ...(smaller === '' ? {} : { reducedVersion: smaller }),
    });
    if (result.ok) onDone();
    else setLine(errorMessage(result.error));
  };

  return (
    <section className="plain-resurrect" data-testid="plain-resurrect">
      <h3>{title}</h3>
      <p className="plain-hint">{COPY.resurrection.intro}</p>
      <label htmlFor="plain-next-action">{COPY.resurrection.nextActionLabel}</label>
      <Field id="plain-next-action" value={nextAction} onValueChange={setNextAction} />
      <label htmlFor="plain-reduced">{COPY.resurrection.reducedLabel}</label>
      <p className="plain-hint">{COPY.resurrection.reducedEncouragement}</p>
      <Field id="plain-reduced" value={reduced} multiline rows={3} onValueChange={setReduced} />
      {line !== null ? (
        <p role="alert" className="plain-error" data-testid="plain-resurrect-line">
          {line}
        </p>
      ) : null}
      <div className="plain-row">
        <Button onClick={confirm}>{COPY.resurrection.confirm}</Button>
        <Button onClick={onCancel}>{COPY.resurrection.back}</Button>
      </div>
    </section>
  );
}
