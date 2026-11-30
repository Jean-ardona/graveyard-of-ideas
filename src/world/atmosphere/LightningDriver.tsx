import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { currentUiMode } from '../../cinematics/resurrectionSession';
import { useComfortFlags } from '../../store/useComfortFlags';
import { LIGHT_BASE } from '../config';
import { emitCue } from './cues';
import { createLightning, stepLightning } from './lightning';
import { mulberry32 } from './rng';
/** The part of a Three.js light that lightning touches. */
export interface LightTarget {
  intensity: number;
}
/** Sets both lights to their resting intensity times `multiplier`. A missing light is skipped. Allocates nothing. */
export function writeLights(ambient: LightTarget | null, moon: LightTarget | null, multiplier: number): void {
  if (ambient !== null) ambient.intensity = LIGHT_BASE.ambient * multiplier;
  if (moon !== null) moon.intensity = LIGHT_BASE.moon * multiplier;
}
interface LightningDriverProps {
  ambientRef: RefObject<LightTarget | null>;
  moonRef: RefObject<LightTarget | null>;
}
/**
 * The lightning (adapter: React and Three.js). It adds no light: it multiplies the intensity of the
 * existing ambient and moon lights for a moment, and writes their exact resting value back when the flash
 * ends, when flashes stop being allowed and on unmount. Flashes happen only while exploring, and never in
 * calm mode or with reduced animations. A thunder cue follows each flash after the sound's travel time.
 */
export default function LightningDriver({ ambientRef, moonRef }: LightningDriverProps) {
  const { flashes } = useComfortFlags();
  const state = useMemo(() => createLightning(mulberry32((Math.random() * 0x100000000) >>> 0)), []);
  const written = useRef(1);
  useFrame((_, delta) => {
    const thunder = stepLightning(state, delta, flashes && currentUiMode() === 'exploring');
    if (state.multiplier !== written.current) {
      written.current = state.multiplier;
      writeLights(ambientRef.current, moonRef.current, state.multiplier);
    }
    if (thunder) emitCue('thunder', state.thunderGain);
  });
  useEffect(() => {
    return () => {
      writeLights(ambientRef.current, moonRef.current, 1);
    };
  }, [ambientRef, moonRef]);
  return null;
}
