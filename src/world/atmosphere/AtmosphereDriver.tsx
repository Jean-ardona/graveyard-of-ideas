import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { clampFrameDelta } from '../../interaction/frameDelta';
import { useComfortFlags } from '../../store/useComfortFlags';
import { GRAVE_SLOTS } from '../config';
import { MODULE_ENABLED, atmosphereBudget } from './budget';
import { currentUiMode } from '../../cinematics/resurrectionSession';
import { emitCue, publishWind } from './cues';
import { createGhostAmbience, stepGhostAmbience } from './ghostAmbience';
import { mulberry32 } from './rng';
import LeafField, { writeLeafInstances } from './LeafField';
import { LEAF_BOUNDS, createLeafState, stepLeaves } from './leaves';
import SpectreDrift, { NO_SPECTRES, writeSpectres } from './SpectreDrift';
import { createSpectreState } from './spectres';
import { createWind, windAt } from './wind';
const LEAF_SEED = 0x1eaf;
const GHOSTS_SEED = 0x6057;
/** The one wind of the frame, shared by every step. */
const WIND = createWind();
/**
 * The one frame loop of the atmosphere effects. It runs the enabled steps in a fixed order (wind, distant
 * ghosts, leaves, spectres) and never blocks input. Calm mode and reduced animations slow the motion through
 * `motionScale`. The wind strength is published on the wind channel of `cues` for the leaves, and the distant
 * ghosts are a cue every few minutes, so the world never imports the audio code.
 */
export default function AtmosphereDriver({ quality }: { quality: QualityLevel }) {
  const { motionScale } = useComfortFlags();
  const budget = atmosphereBudget(quality);
  const leafCount = MODULE_ENABLED.leaves ? budget.leaves : 0;
  const spectreCount = MODULE_ENABLED.spectres ? budget.spectres : 0;
  const leaves = useMemo(() => createLeafState(leafCount, LEAF_BOUNDS, LEAF_SEED), [leafCount]);
  const spectres = useMemo(() => createSpectreState(spectreCount), [spectreCount]);
  const leafMesh = useRef<THREE.InstancedMesh | null>(null);
  const spectreSprites = useRef<readonly THREE.Sprite[]>(NO_SPECTRES);
  const ghosts = useMemo(() => createGhostAmbience(mulberry32(GHOSTS_SEED)), []);
  /** Seconds of spectre time: the scene clock, slowed by calm mode. */
  const spectreClock = useRef(0);
  useFrame(({ clock, camera }, delta) => {
    windAt(clock.elapsedTime, WIND);
    publishWind(WIND.strength);
    if (stepGhostAmbience(ghosts, delta, currentUiMode() === 'exploring')) emitCue('ghosts');
    if (leaves.count > 0) {
      stepLeaves(leaves, delta, WIND, motionScale, LEAF_BOUNDS);
      if (leafMesh.current !== null) writeLeafInstances(leafMesh.current, leaves);
    }
    if (spectres.count > 0) {
      spectreClock.current += clampFrameDelta(delta) * motionScale;
      writeSpectres(spectreSprites.current, spectres, GRAVE_SLOTS, spectreClock.current, clock.elapsedTime, camera.position);
    }
  });
  return (
    <>
      {leaves.count === 0 ? null : <LeafField state={leaves} meshRef={leafMesh} />}
      {spectres.count === 0 ? null : <SpectreDrift count={spectres.count} spritesRef={spectreSprites} />}
    </>
  );
}
