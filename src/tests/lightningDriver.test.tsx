/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { cueListenerCount, emitCue, subscribeCues } from '../world/atmosphere/cues';
import { LIGHT_BASE } from '../world/config';
import * as THREE from 'three';
import { writeLights, writeSky } from '../world/atmosphere/LightningDriver';
import { COLORS } from '../world/config';
import { MAX_BOOST } from '../world/atmosphere/lightning';
import { createLightning, stepLightning } from '../world/atmosphere/lightning';
import { mulberry32 } from '../world/atmosphere/rng';

const SOURCES = import.meta.glob<string>(
  ['../world/atmosphere/LightningDriver.tsx', '../world/atmosphere/lightning.ts', '../world/NightScene.tsx'],
  { query: '?raw', import: 'default', eager: true },
);
const driver = SOURCES['../world/atmosphere/LightningDriver.tsx'] as string;
const pure = SOURCES['../world/atmosphere/lightning.ts'] as string;
const scene = SOURCES['../world/NightScene.tsx'] as string;

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('lightning driver', () => {
  it('writes the exact resting intensities when the multiplier is 1, and restores them after every flash', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.array(fc.boolean(), { minLength: 1, maxLength: 600 }), (seed, allowedRuns) => {
        const ambient = { intensity: LIGHT_BASE.ambient };
        const moon = { intensity: LIGHT_BASE.moon };
        const state = createLightning(mulberry32(seed));
        let written = 1;
        for (const allowed of allowedRuns) {
          for (let i = 0; i < 40; i += 1) {
            stepLightning(state, 0.1, allowed);
            if (state.multiplier !== written) {
              written = state.multiplier;
              writeLights(ambient, moon, state.multiplier);
            }
            if (state.multiplier === 1) {
              expect(ambient.intensity).toBe(LIGHT_BASE.ambient);
              expect(moon.intensity).toBe(LIGHT_BASE.moon);
            }
          }
        }
      }),
      { numRuns: 30 },
    );
  });

  it('boosts both lights by the multiplier and skips a missing light', () => {
    const ambient = { intensity: 0 };
    writeLights(ambient, null, 1.6);
    expect(ambient.intensity).toBeCloseTo(LIGHT_BASE.ambient * 1.6, 12);
    writeLights(null, null, 1.2);
    writeLights(ambient, { intensity: 0 }, 1);
    expect(ambient.intensity).toBe(LIGHT_BASE.ambient);
  });

  it('tints the sky and fog toward pale blue at the peak and restores their exact colors at multiplier 1', () => {
    const sky = new THREE.Color(COLORS.sky);
    const fogColor = new THREE.Color(COLORS.fog);
    const scene = { background: new THREE.Color(COLORS.sky), fog: { color: new THREE.Color(COLORS.fog) } };
    writeSky(scene, sky, fogColor, 1 + MAX_BOOST);
    expect((scene.background as THREE.Color).b).toBeGreaterThan(sky.b);
    expect((scene.background as THREE.Color).r).toBeGreaterThan(sky.r + 0.1);
    expect(scene.fog.color.r).toBeGreaterThan(fogColor.r + 0.1);
    writeSky(scene, sky, fogColor, 1);
    expect((scene.background as THREE.Color).equals(sky)).toBe(true);
    expect(scene.fog.color.equals(fogColor)).toBe(true);
    writeSky({ background: null, fog: null }, sky, fogColor, 3);
  });

  it('restores the lights on unmount and keeps the cue listeners clean', () => {
    expect(driver).toMatch(/return \(\) => \{\s*writeLights\(ambientRef\.current, moonRef\.current, 1\);/);
    const heard = vi.fn();
    const stop = subscribeCues(heard);
    emitCue('thunder', 0.3);
    emitCue('whisper');
    expect(heard.mock.calls).toEqual([['thunder', 0.3], ['whisper']]);
    stop();
    expect(cueListenerCount()).toBe(0);
  });

  it('adds no light and no post-processing, and the scene lights keep their resting values from one place', () => {
    for (const source of [driver, pure]) {
      expect(withoutComments(source)).not.toMatch(/(Point|Spot|Directional|Ambient|Hemisphere)Light|EffectComposer|postprocessing|castShadow/);
    }
    expect(scene).toMatch(/intensity=\{LIGHT_BASE\.ambient\}/);
    expect(scene).toMatch(/intensity=\{LIGHT_BASE\.moon\}/);
  });

  it('allows flashes only while exploring and with flashes on, and its frame callbacks allocate nothing', () => {
    expect(driver).toMatch(/flashes && currentUiMode\(\) === 'exploring'/);
    const frame = withoutComments(driver);
    const body = frame.slice(frame.indexOf('useFrame('), frame.indexOf('useEffect('));
    expect(body).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\.|=> \{\s*\}|\{ \w+:/);
    const step = withoutComments(pure).slice(withoutComments(pure).indexOf('export function stepLightning'));
    expect(step).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
  });
});
