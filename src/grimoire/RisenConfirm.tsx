import { useEffect, useRef } from 'react';
import type { Project } from '../domain';
import { risenMachine } from '../interaction/risenMachine';
import type { RisenMachine } from '../interaction/risenMachine';
import { deleteSelected } from '../interaction/risenSession';
import { COPY } from '../ui/copy';
import { Button } from '../ui/kit';

interface RisenConfirmProps {
  project: Project;
  machine?: RisenMachine;
}

/**
 * The confirmation page before a delete. "Keep it" has the focus, so Enter alone never deletes;
 * only a click on "Delete it" does. "Keep it" and Escape return to the detail page unchanged.
 */
export default function RisenConfirm({ project, machine = risenMachine }: RisenConfirmProps) {
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    page.current?.querySelector('button')?.focus();
  }, []);
  return (
    <section ref={page} className="risen-confirm" data-testid="risen-confirm">
      <h3>{COPY.risen.confirmTitle}</h3>
      <p>{project.title}</p>
      <p>{COPY.risen.confirmBody}</p>
      <Button tone="quiet" onClick={() => machine.send({ type: 'CANCEL_DELETE' })}>
        {COPY.risen.keep}
      </Button>
      <Button tone="ink" className="risen-delete" onClick={() => deleteSelected(machine)}>
        {COPY.risen.confirmDelete}
      </Button>
    </section>
  );
}