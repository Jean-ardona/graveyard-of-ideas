import { useRef } from 'react';
import { INTRO_LINES } from '../../cinematics/intro/introScript';
import { requestIntroSkip, useIntroLine, useIntroPhase } from '../../cinematics/introSession';
import { useAppStore } from '../../store/appStore';
import { setMuted, useMuted } from '../audio/audioEngine';
import { COPY } from '../copy';
import { Button, Panel } from '../kit';

/** Seconds the subtitle takes to fade in and out. Reduced animations and calm mode have no fade. */
const FADE_MS = 500;

/**
 * The subtitle of the line being spoken, and the Skip and Mute buttons, over the scene. With reduced
 * animations or calm mode there is no cinematic: one static message waits for Continue instead.
 */
export default function IntroOverlay() {
  const phase = useIntroPhase();
  const line = useIntroLine();
  const muted = useMuted();
  const still = useAppStore((state) => state.data.prefs.reducedMotion || state.data.prefs.calmMode);
  const lastText = useRef('');
  const entry = INTRO_LINES[line];
  if (entry !== undefined) lastText.current = entry.text;
  if (phase === 'idle') return null;
  if (phase === 'message') {
    return (
      <div className="intro-layer">
        <Panel className="intro-message" role="dialog" aria-modal="true" aria-label={COPY.intro.dialog}>
          <p>{COPY.intro.message}</p>
          <Button autoFocus onClick={requestIntroSkip}>
            {COPY.intro.continue}
          </Button>
        </Panel>
      </div>
    );
  }
  return (
    <>
      <div className="intro-controls">
        <Button
          aria-pressed={muted}
          aria-label={muted ? COPY.intro.unmuteLabel : COPY.intro.muteLabel}
          onClick={() => setMuted(!muted)}
        >
          {muted ? COPY.intro.unmute : COPY.intro.mute}
        </Button>
        <Button aria-label={COPY.intro.skipLabel} keyHint={COPY.keys.back} onClick={requestIntroSkip}>
          {COPY.intro.skip}
        </Button>
      </div>
      <p
        role="status"
        className="intro-subtitle"
        style={{ opacity: entry === undefined ? 0 : 1, transitionDuration: still ? '0ms' : `${FADE_MS}ms` }}
        aria-hidden={entry === undefined ? true : undefined}
      >
        {lastText.current}
      </p>
    </>
  );
}
