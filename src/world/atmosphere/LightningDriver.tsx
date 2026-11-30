import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { currentUiMode } from '../../cinematics/resurrectionSession';
import { useComfortFlags } from '../../store/useComfortFlags';
import { COLORS, LIGHT_BASE } from '../config';
import { emitCue } from './cues';
import { MAX_BOOST, createLightning, stepLightning } from './lightning';
import { mulberry32 } from './rng';
/** The part of a Three.js light that lightning touches. */
export interface LightTarget {
  intensity: number;
}
/** The part of the scene that lightning touches: the sky color and the fog color. */
export interface SkyTarget {
  background: unknown;
  fog: { color: THREE.Color } | null;
}
/** The pale blue-white of the sky at the peak of a flash, and how far the sky goes toward it (0 to 1). */
const FLASH_COLOR = new THREE.Color('#bcd4ff');
const SKY_STRENGTH = 0.55;
/** Sets both lights to their resting intensity times `multiplier`. A missing light is skipped. Allocates nothing. */
export function writeLights(ambient: LightTarget | null, moon: LightTarget | null, multiplier: number): void {
  if (ambient !== null) ambient.intensity = LIGHT_BASE.ambient * multiplier;
  if (moon !== null) moon.intensity = LIGHT_BASE.moon * multiplier;
}
/**
 * Lights the sky and the fog with the flash: their color goes toward `FLASH_COLOR` in proportion to the
 * multiplier, and is exactly the resting color at multiplier 1. Lights alone cannot do this, because the
 * sky is a flat color. Allocates nothing.
 */
export function writeSky(scene: SkyTarget, sky: THREE.Color, fog: THREE.Color, multiplier: number): void {
  const level = multiplier <= 1 ? 0 : Math.min(1, (multiplier - 1) / MAX_BOOST) * SKY_STRENGTH;
  if (scene.background instanceof THREE.Color) scene.background.copy(sky).lerp(FLASH_COLOR, level);
  if (scene.fog !== null) scene.fog.color.copy(fog).lerp(FLASH_COLOR, level);
}
interface LightningDriverProps {
  ambientRef: RefObject<LightTarget | null>;
  moonRef: RefObject<LightTarget | null>;
}
/**
 * The lightning (adapter: React and Three.js). It adds no light: it multiplies the intensity of the
 * existing ambient and moon lights for a moment, tints the sky and fog with the flash, and writes the exact
 * resting values back when the flash ends, when flashes stop being allowed and on unmount. Flashes happen
 * only while exploring, and never in calm mode or with reduced animations. A thunder cue follows each flash
 * after the sound's travel time.
 */
export default function LightningDriver({ ambientRef, moonRef }: LightningDriverProps) {
  const { flashes } = useComfortFlags();
  const scene = useThree((threeState) => threeState.scene);
  const state = useMemo(() => createLightning(mulberry32((Math.random() * 0x100000000) >>> 0)), []);
  const sky = useMemo(() => new THREE.Color(COLORS.sky), []);
  const fog = useMemo(() => new THREE.Color(COLORS.fog), []);
  const written = useRef(1);
  useFrame((_, delta) => {
    const thunder = stepLightning(state, delta, flashes && currentUiMode() === 'exploring');
    if (state.multiplier !== written.current) {
      written.current = state.multiplier;
      writeLights(ambientRef.current, moonRef.current, state.multiplier);
      writeSky(scene, sky, fog, state.multiplier);
    }
    if (thunder) emitCue('thunder', state.thunderGain);
  });
  useEffect(() => {
    return () => {
      writeLights(ambientRef.current, moonRef.current, 1);
      writeSky(scene, sky, fog, 1);
    };
  }, [ambientRef, moonRef, scene, sky, fog]);
  return null;
}
