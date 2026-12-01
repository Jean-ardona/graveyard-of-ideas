import { useEffect } from 'react';
import { requestPointer } from '../../interaction/pointerLock';
import { startAmbient } from '../audio/ambientEngine';
import { COPY } from '../copy';
import { Button } from '../kit';
import { fadeMs, isEnterKey, type EntrancePhase } from './entranceState';

interface EntranceScreenProps {
  phase: EntrancePhase;
  reducedMotion: boolean;
  onEnter: () => void;
  onGone: () => void;
}

/**
 * The title screen over the live scene. Click, Enter or Space takes the visitor in: the pointer is
 * requested and the audio context resumed inside that gesture, then the screen fades out.
 */
export default function EntranceScreen({ phase, reducedMotion, onEnter, onGone }: EntranceScreenProps) {
  const leaving = phase === 'leaving';

  const enter = (): void => {
    if (phase !== 'title') return;
    requestPointer();
    startAmbient();
    onEnter();
  };

  useEffect(() => {
    if (phase !== 'title') return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isEnterKey(event.key) || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      // A focused button already turns the key into a click.
      if (event.target instanceof HTMLElement && event.target.closest('button') !== null) return;
      event.preventDefault();
      requestPointer();
      startAmbient();
      onEnter();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, onEnter]);

  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(onGone, fadeMs(reducedMotion));
    return () => window.clearTimeout(timer);
  }, [leaving, reducedMotion, onGone]);

  if (phase === 'gone') return null;

  return (
    <div
      className="entrance"
      data-leaving={leaving ? 'true' : 'false'}
      data-still={reducedMotion ? 'true' : 'false'}
      style={{ transitionDuration: `${fadeMs(reducedMotion)}ms` }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="entrance-title"
      onClick={enter}
    >
      <div className="entrance-veil" aria-hidden="true" />
      <div className="entrance-fog entrance-fog-a" aria-hidden="true" />
      <div className="entrance-fog entrance-fog-b" aria-hidden="true" />
      <div className="entrance-scrim" aria-hidden="true" />
      <div className="entrance-vignette" aria-hidden="true" />
      <div className="entrance-content">
        <h1 id="entrance-title" className="entrance-title">
          {COPY.entrance.title}
        </h1>
        <p className="entrance-subtitle">{COPY.entrance.subtitle}</p>
        <Button className="entrance-enter" autoFocus>
          <span className="entrance-bracket entrance-bracket-open" aria-hidden="true">{COPY.entrance.bracketOpen}</span>
          {COPY.entrance.enter}
          <span className="entrance-bracket entrance-bracket-close" aria-hidden="true">{COPY.entrance.bracketClose}</span>
        </Button>
      </div>
      <p className="entrance-hint">{COPY.entrance.hint}</p>
    </div>
  );
}
