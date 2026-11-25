import { useState } from 'react';
import { canSeal, draftToInput, emptyDraft, RITUAL_STEPS, validateStep } from '../../domain';
import type { RitualDraft, RitualStepId } from '../../domain';
import { appStore } from '../../store/appStore';
import { COPY, errorMessage } from '../copy';
import { Button, Field } from '../kit';

interface PlainCreateProps {
  /** Called with the id of the new project once it is saved. */
  onCreated: (id: string) => void;
  onCancel: () => void;
}

/**
 * One page with every field of the burial ritual. The same validators as the ritual decide, and the
 * project is saved through `commitBurial` before the list is shown again.
 */
export default function PlainCreate({ onCreated, onCancel }: PlainCreateProps) {
  const [draft, setDraft] = useState<RitualDraft>(emptyDraft);
  const [attempted, setAttempted] = useState(false);
  const [line, setLine] = useState<string | null>(null);

  const change = (id: RitualStepId, value: string): void => setDraft((current) => ({ ...current, [id]: value }));

  const seal = (): void => {
    setAttempted(true);
    if (!canSeal(draft)) return;
    const result = appStore.getState().commitBurial(draftToInput(draft));
    if (!result.ok) {
      setLine(errorMessage(result.error));
      return;
    }
    onCreated(result.project.id);
  };

  return (
    <section className="plain-create" data-testid="plain-create">
      <h3>{COPY.plain.create}</h3>
      <p className="plain-hint">{COPY.plain.createHint}</p>
      {RITUAL_STEPS.map((step) => {
        const copy = COPY.ritual.steps[step.id];
        const code = attempted ? validateStep(step.id, draft[step.id]) : null;
        const id = `plain-create-${step.id}`;
        return (
          <div key={step.id} className="plain-field">
            <label htmlFor={id}>{copy.label}</label>
            <p className="plain-hint">{copy.hint}</p>
            <Field
              id={id}
              value={draft[step.id]}
              multiline={step.kind === 'multiline'}
              rows={step.kind === 'multiline' ? 3 : undefined}
              onValueChange={(value) => change(step.id, value)}
            />
            {code !== null ? (
              <p role="alert" className="plain-error">
                {errorMessage(code)}
              </p>
            ) : null}
          </div>
        );
      })}
      {line !== null ? (
        <p role="status" className="plain-line" data-testid="plain-create-line">
          {line}
        </p>
      ) : null}
      <div className="plain-row">
        <Button onClick={seal}>{COPY.ritual.seal}</Button>
        <Button onClick={onCancel}>{COPY.ritual.cancel}</Button>
      </div>
    </section>
  );
}
