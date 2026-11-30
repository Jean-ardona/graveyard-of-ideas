/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GRAVE_SLOTS } from '../world/config';
import { cueListenerCount, subscribeCues } from '../world/atmosphere/cues';
import { createSpectreSprites, writeSpectres } from '../world/atmosphere/SpectreDrift';
import { SPECTRE_MAX_OPACITY, createSpectreState, spectrePath } from '../world/atmosphere/spectres';
const SOURCES = import.meta.glob<string>(['../world/atmosphere/AtmosphereDriver.tsx', '../world/atmosphere/SpectreDrift.tsx'], { query: '?raw', import: 'default', eager: true });
const driver = SOURCES['../world/atmosphere/AtmosphereDriver.tsx'] as string;
const drift = SOURCES['../world/atmosphere/SpectreDrift.tsx'] as string;
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}
function texture(): THREE.DataTexture {
  return new THREE.DataTexture(new Uint8Array(4 * 4 * 4), 4, 4);
}
describe('spectre drift', () => {
  it('makes one sprite per spectre with one shared texture, depth write off, translucent and hidden at first', () => {
    const shared = texture();
    const made = createSpectreSprites(5, shared);
    expect(made.sprites).toHaveLength(5);
    expect(made.group.children).toHaveLength(5);
    for (const sprite of made.sprites) {
      const material = sprite.material as THREE.SpriteMaterial;
      expect(material.map).toBe(shared);
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.color.getHex()).toBe(0x000000);
      expect(sprite.visible).toBe(false);
    }
    made.dispose();
  });
  it('writes a position, an opacity at most the cap, and hides a spectre that is close to the viewer', () => {
    const made = createSpectreSprites(3, texture());
    const state = createSpectreState(3);
    const far = new THREE.Vector3(500, 1.7, 500);
    for (let t = 0; t < 300; t += 10) {
      writeSpectres(made.sprites, state, GRAVE_SLOTS, t, t, far);
      for (const sprite of made.sprites) {
        const opacity = (sprite.material as THREE.SpriteMaterial).opacity;
        expect(opacity).toBeLessThanOrEqual(SPECTRE_MAX_OPACITY);
        expect(Number.isFinite(sprite.position.x + sprite.position.y + sprite.position.z)).toBe(true);
      }
    }
    // A viewer standing where spectre `i` is sees no spectre `i`.
    for (let t = 0; t < 300; t += 10) {
      made.sprites.forEach((_, index) => {
        const place = { x: 0, y: 0, z: 0 };
        spectrePath(index, t, GRAVE_SLOTS, place);
        writeSpectres(made.sprites, createSpectreState(3), GRAVE_SLOTS, t, t, new THREE.Vector3(place.x, 1.7, place.z));
        expect((made.sprites[index]!.material as THREE.SpriteMaterial).opacity).toBe(0);
        expect(made.sprites[index]!.visible).toBe(false);
      });
    }
    made.dispose();
  });
  it('asks for a whisper when one becomes visible, at most once per cooldown', () => {
    const heard = vi.fn();
    const stop = subscribeCues(heard);
    const made = createSpectreSprites(5, texture());
    const state = createSpectreState(5);
    const far = new THREE.Vector3(500, 1.7, 500);
    for (let t = 0; t < 600; t += 1) writeSpectres(made.sprites, state, GRAVE_SLOTS, t, t, far);
    const whispers = heard.mock.calls.filter(([cue]) => cue === 'whisper').length;
    expect(whispers).toBeGreaterThan(0);
    expect(whispers).toBeLessThanOrEqual(Math.floor(600 / 45) + 1);
    stop();
    made.dispose();
    expect(cueListenerCount()).toBe(0);
  });
  it('disposes every material once, and removes the group from its parent', () => {
    const made = createSpectreSprites(4, texture());
    const parent = new THREE.Group();
    parent.add(made.group);
    const spy = vi.spyOn(THREE.Material.prototype, 'dispose');
    made.dispose();
    expect(spy).toHaveBeenCalledTimes(4);
    expect(parent.children).toHaveLength(0);
    spy.mockRestore();
  });
  it('adds no light and no shadow, and the driver still has one frame loop that allocates nothing', () => {
    expect(withoutComments(drift)).not.toMatch(/(Point|Spot|Directional|Ambient|Hemisphere)Light|castShadow = true/i);
    expect(driver.match(/useFrame\(/g)).toHaveLength(1);
    const body = driver.slice(driver.indexOf('useFrame('), driver.indexOf('return ('));
    expect(body).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
    const writer = withoutComments(drift).slice(withoutComments(drift).indexOf('export function writeSpectres'), withoutComments(drift).indexOf('interface SpectreDriftProps'));
    expect(writer).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
  });
  it('slows with calm mode: the driver scales the spectre clock by motionScale', () => {
    expect(driver).toMatch(/spectreClock\.current \+= clampFrameDelta\(delta\) \* motionScale/);
  });
  it('shares one texture and disposes it on unmount', () => {
    expect(drift).toMatch(/const texture = useDisposable\(/);
    expect(drift.match(/new THREE\.DataTexture/g)).toHaveLength(1);
  });
});
