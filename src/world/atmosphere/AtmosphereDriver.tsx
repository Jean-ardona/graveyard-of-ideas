import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { QualityLevel } from '../../domain/types';
import { clampFrameDelta } from '../../interaction/sceneFreeze';
import { useComfortFlags } from '../../store/useComfortFlags';
import { GRAVE_SLOTS } from '../config';
import { MODULE_ENABLED, atmosphereBudget } from './budget';
import { publishWind } from './cues';
import LeafField, { writeLeafInstances } from './LeafField';
import { LEAF_BOUNDS, createLeafState, stepLeaves } from './leaves';
import SpectreDrift, { NO_SPECTRES, writeSpectres } from './SpectreDrift';
import { createSpectreState } from './spectres';
import { createWind, windAt } from './wind';
const LEAF_SEED = 0x1eaf;
/** The one wind of the frame, shared by every step. */
const WIND = createWind();
/**
 * The one frame loop of the atmosphere effects. It runs the enabled steps in a fixed order (wind, leaves,
 * spectres; the lightning and scares of 11.8 to 11.10 join here) and never blocks input. The scene clock
 * is held while the scene is paused, so the steps stand still then too. Calm mode and reduced animations
 * slow the motion through `motionScale`. The wind strength is passed to the audio through the wind channel
 * of `cues`, which the world can use without importing the audio code.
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
  /** Seconds of spectre time: the scene clock, slowed by calm mode. */
  const spectreClock = useRef(0);
  useFrame(({ clock, camera }, delta) => {
    windAt(clock.elapsedTime, WIND);
    publishWind(WIND.strength);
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
