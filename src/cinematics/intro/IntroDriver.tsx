import { useCallback, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { getPointerMode, releasePointer, requestPointer, subscribePointerMode } from '../../interaction/pointerLock';
import { markStartTurn, isStartTurn } from '../../interaction/startKeyGuard';
import { isTypingTarget } from '../../interaction/typingTarget';
import { appStore } from '../../store/appStore';
import { consumeIntroSkip, endIntro, getIntroPhase, setIntroLine, showIntroMessage, subscribeIntro } from '../introSession';
import { wantsInstantSequence } from '../resurrectionSession';
import { isIntroSkipKey } from './introScript';
import { createIntroRun } from './introRun';
import type { IntroRun } from './introRun';

/**
 * Plays the guardian intro in the 3D scene. It starts when the intro session is requested and never
 * writes project data. The run claims the camera with the player's pose captured once; in `useFrame` it
 * ticks the timeline, which writes the camera and the guardian in place. At the end, on skip (Escape,
 * Enter, Space or the Skip button) and on unmount the run releases the camera, which shows the player's
 * own pose again; the driver then disposes the guardian, ends the session and asks for the pointer. The
 * cursor is freed for the whole intro so the Skip button can be clicked. With reduced animations or calm
 * mode no run is created: the session shows one static message instead. A reload never replays: nothing
 * here is persisted and the session starts idle.
 */
export default function IntroDriver() {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const runRef = useRef<IntroRun | null>(null);

  /** The final state at once, then the same cleanup as the natural end. Safe to call in any phase. */
  const dismiss = useCallback(() => {
    const run = runRef.current;
    if (run !== null) {
      runRef.current = null;
      run.skip();
      run.dispose();
    }
    if (getIntroPhase() === 'idle') return;
    endIntro();
    requestPointer();
  }, []);

  useEffect(() => {
    const begin = (): void => {
      if (getIntroPhase() !== 'playing' || runRef.current !== null) return;
      releasePointer();
      // The key press that started the intro must not skip it.
      markStartTurn();
      if (wantsInstantSequence()) {
        showIntroMessage();
        return;
      }
      runRef.current = createIntroRun({ scene, camera, quality: appStore.getState().data.prefs.quality });
    };
    const onSession = (): void => {
      begin();
      if (consumeIntroSkip()) dismiss();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (getIntroPhase() === 'idle' || event.repeat || isStartTurn() || isTypingTarget(event.target)) return;
      if (!isIntroSkipKey(event.key)) return;
      // Enter and Space on a focused button press that button (Mute, Skip, Continue); Escape always skips.
      if (event.key !== 'Escape' && event.target instanceof HTMLElement && event.target.closest('button') !== null) return;
      event.preventDefault();
      dismiss();
    };
    // A lock that was requested before the intro started can land after it: free the cursor again.
    const onPointer = (): void => {
      if (getIntroPhase() !== 'idle' && getPointerMode() === 'locked') releasePointer();
    };
    begin();
    const unsubscribeSession = subscribeIntro(onSession);
    const unsubscribePointer = subscribePointerMode(onPointer);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unsubscribePointer();
      unsubscribeSession();
      // Torn down mid-run (for example the canvas is recreated): land on the final state, never replay.
      if (runRef.current !== null) dismiss();
    };
  }, [scene, camera, dismiss]);

  useFrame((_, delta) => {
    const run = runRef.current;
    if (run === null) return;
    if (run.tick(delta)) {
      dismiss();
      return;
    }
    setIntroLine(run.timeline.progress.line);
  });

  return null;
}
