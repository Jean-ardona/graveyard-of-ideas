import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { risenMachine, routeRisenKey } from '../interaction/risenMachine';
import type { RisenMachine, RisenView } from '../interaction/risenMachine';
import { closeRisen } from '../interaction/risenSession';
import { useAppStore } from '../store/appStore';
import { COPY, errorMessage } from '../ui/copy';
import { Button, PageSurface } from '../ui/kit';
import { SummonedPage } from '../ui/summon';
import ProjectDetail from './ProjectDetail';
import RisenActions from './RisenActions';
import RisenConfirm from './RisenConfirm';
import RisenList from './RisenList';
import { risenSections } from './risenGroups';

/** Each view takes its own torn edge, so a swap between views changes the paper a little. */
const VIEW_VARIANTS: Record<RisenView, number> = { list: 0, detail: 2, confirm: 3 };
interface RisenBookProps {
  /** The machine to read and drive. It is the app's one machine unless a test passes another. */
  machine?: RisenMachine;
}

/**
 * The pages of the book of the risen, in front of the player. It shows the machine's state and sends
 * only machine events. The page is mounted when the cover is open, summoned in full and swapped in short
 * between views; closing dissolves it and only then reports PAGES_GONE. Before the page has landed,
 * Escape, Enter and Space only land it. Nothing here writes to the store.
 */
export default function RisenBook({ machine = risenMachine }: RisenBookProps) {
  useSyncExternalStore(machine.subscribe, machine.version);
  const reducedMotion = useAppStore((state) => state.data.prefs.reducedMotion);
  const calmMode = useAppStore((state) => state.data.prefs.calmMode);
  const quality = useAppStore((state) => state.data.prefs.quality);
  const projects = useAppStore((state) => state.data.projects);
  const sections = useMemo(() => risenSections(projects), [projects]);
  const { phase, view, section, selectedId } = machine.state;
  const selected = projects.find((project) => project.id === selectedId);
  const landedRef = useRef(true);
  const page = useRef<SummonedPage>(null);

  const active = phase !== 'closed';

  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing) return;
      const action = routeRisenKey(event.key, machine.phase(), machine.state.view, landedRef.current);
      if (action === null) return;
      event.preventDefault();
      if (action === 'LAND') page.current?.land();
      else if (action === 'CLOSE') closeRisen(machine);
      else machine.send({ type: action });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, machine]);

  // The page exists once the cover is open and until it has dissolved.
  if (phase !== 'open' && phase !== 'dissolving') return null;
  return (
    <div className="risen-layer">
      <SummonedPage
        ref={page}
        pageKey={view}
        open={phase === 'open'}
        instant={reducedMotion || calmMode}
        quality={quality}
        onLandedChange={(landed) => {
          landedRef.current = landed;
        }}
        onDismissed={() => machine.send({ type: 'PAGES_GONE' })}
      >
        <PageSurface
          kind="risen"
          variant={VIEW_VARIANTS[view]}
          title={COPY.risen.title}
          className="risen-page"
          role="dialog"
          aria-label={COPY.risen.dialog}
          data-testid="risen-page"
          data-view={view}
        >
          {view === 'list' ? (
            <RisenList
              sections={sections}
              section={section}
              onSection={(next) => machine.send({ type: 'SET_SECTION', section: next })}
              onSelect={(id) => machine.send({ type: 'SELECT', id })}
            />
          ) : selected === undefined ? (
            <>
              <p>{errorMessage('not_found')}</p>
              <Button tone="quiet" onClick={() => machine.send({ type: view === 'confirm' ? 'CANCEL_DELETE' : 'BACK' })}>
                {COPY.risen.back}
              </Button>
            </>
          ) : view === 'confirm' ? (
            <RisenConfirm project={selected} machine={machine} />
          ) : (
            <>
              <ProjectDetail project={selected} onBack={() => machine.send({ type: 'BACK' })}>
                <RisenActions project={selected} projects={projects} machine={machine} />
              </ProjectDetail>
              {machine.state.error !== null ? (
                <p role="status" data-testid="risen-error">
                  {errorMessage(machine.state.error)}
                </p>
              ) : null}
            </>
          )}
          {view === 'list' ? (
            <Button tone="quiet" onClick={() => closeRisen(machine)}>
              {COPY.risen.close}
            </Button>
          ) : null}
        </PageSurface>
      </SummonedPage>
    </div>
  );
}
