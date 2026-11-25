import { useEffect, useRef, useState } from 'react';
import { appStore } from '../../store/appStore';
import { COPY, errorMessage } from '../copy';
import { Button } from '../kit';

interface PlainConfirmProps {
  projectId: string;
  title: string;
  onDeleted: () => void;
  onKeep: () => void;
}

/**
 * The confirmation page before a delete. "Keep it" has the focus, so Enter alone never deletes;
 * Escape and "Keep it" return without a change. A second click while deleting does nothing.
 */
export default function PlainConfirm({ projectId, title, onDeleted, onKeep }: PlainConfirmProps) {
  const [line, setLine] = useState<string | null>(null);
  const deleting = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onKeep();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onKeep]);

  const remove = (): void => {
    if (deleting.current) return;
    deleting.current = true;
    const result = appStore.getState().remove(projectId);
    if (result.ok) {
      onDeleted();
      return;
    }
    deleting.current = false;
    setLine(errorMessage(result.error));
  };

  return (
    <section className="plain-confirm" data-testid="plain-confirm">
      <h3>{COPY.risen.confirmTitle}</h3>
      <p>{title}</p>
      <p>{COPY.risen.confirmBody}</p>
      {line !== null ? (
        <p role="alert" className="plain-error">
          {line}
        </p>
      ) : null}
      <div className="plain-row">
        <Button autoFocus onClick={onKeep}>
          {COPY.risen.keep}
        </Button>
        <Button className="risen-delete" onClick={remove}>
          {COPY.risen.confirmDelete}
        </Button>
      </div>
    </section>
  );
}
