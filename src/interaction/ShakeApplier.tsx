import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { readingMachine } from '../book/readingMachine';
import { currentUiMode } from '../cinematics/resurrectionSession';
import { useComfortFlags } from '../store/useComfortFlags';
import { emitCue } from '../world/atmosphere/cues';
import { mulberry32 } from '../world/atmosphere/rng';
import { playerSession } from './playerSession';
import { ritualMachine } from './ritualMachine';
import { createScareState, stepScare } from './scareDirector';
import type { ScareInput } from './scareDirector';
import { shakeOffset } from './shakeOffset';
/** Scratch input for the frame loop: written in place, never allocated per frame. */
const INPUT: ScareInput = { exploring: false, bookClosed: false, sequenceRunning: false, shakesEnabled: false, walking: false };
/**
 * Runs the scare director every frame and publishes its offset (adapter: React). It does not touch the
 * camera: `PlayerController` adds the offset after it writes the look. The offset is zeroed on unmount.
 */
export default function ShakeApplier() {
  const { shakes } = useComfortFlags();
  const state = useMemo(() => createScareState(mulberry32((Math.random() * 0x100000000) >>> 0)), []);
  useFrame((_, delta) => {
    INPUT.exploring = currentUiMode() === 'exploring';
    INPUT.bookClosed = readingMachine.phase() === 'closed';
    INPUT.sequenceRunning = ritualMachine.phase() !== 'idle';
    INPUT.shakesEnabled = shakes;
    INPUT.walking = playerSession.walking;
    if (stepScare(state, delta, INPUT)) emitCue('whisper');
    shakeOffset.pitch = state.pitch;
    shakeOffset.roll = state.roll;
  });
  useEffect(() => {
    return () => {
      shakeOffset.pitch = 0;
      shakeOffset.roll = 0;
    };
  }, []);
  return null;
}
