/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_MIST_PUFFS, atmosphereBudget } from '../world/atmosphere/budget';
import {
  EDGE_FADE,
  FAR_HIDE,
  NEAR_HIDE,
  WISP_AREA,
  WISP_INTENSITY,
  WISP_TEXTURE_HEIGHT,
  WISP_TEXTURE_WIDTH,
  createWispFrame,
  createWispState,
  wispPixels,
  writeWisps,
} from '../world/atmosphere/wisps';
import { terrainHeight } from '../world/terrain';

const NIGHT = import.meta.glob<string>(['../world/NightScene.tsx'], { query: '?raw', import: 'default', eager: true });

const anyNumber = fc.oneof(fc.double({ min: -1e4, max: 1e4, noNaN: true }), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, -1e300, 0));
const flat = (): number => 0;

function frameAt(count: number, time: number, camera = { x: 0, y: 1.7, z: 30 }, motion = 1) {
  const state = createWispState(count);
  const frame = createWispFrame(count);
  writeWisps(state, time, camera, motion, terrainHeight, frame);
  return { state, frame };
}

describe('mist wisps', () => {
  it('holds the count to the budget and is the same mist for the same count', () => {
    expect(createWispState(-3).count).toBe(0);
    expect(createWispState(Number.NaN).count).toBe(0);
    expect(createWispState(1000).count).toBe(MAX_MIST_PUFFS);
    for (const quality of ['low', 'medium', 'high'] as const) {
      expect(createWispState(atmosphereBudget(quality).mistPuffs).count).toBe(atmosphereBudget(quality).mistPuffs);
    }
    expect(createWispState(20)).toEqual(createWispState(20));
  });

  it('Feature: world-mist, Property 3: every wisp is finite, inside the area, and never brighter than its limit', () => {
    const state = createWispState(MAX_MIST_PUFFS);
    const frame = createWispFrame(MAX_MIST_PUFFS);
    fc.assert(
      fc.property(anyNumber, anyNumber, anyNumber, anyNumber, anyNumber, (time, cx, cy, cz, motion) => {
        writeWisps(state, time, { x: cx, y: cy, z: cz }, motion, terrainHeight, frame);
        for (let index = 0; index < state.count; index += 1) {
          for (const array of [frame.x, frame.y, frame.z, frame.width, frame.height, frame.yaw, frame.glow]) {
            expect(Number.isFinite(array[index] as number)).toBe(true);
          }
          expect(frame.x[index]).toBeGreaterThanOrEqual(WISP_AREA.minX - 1e-3);
          expect(frame.x[index]).toBeLessThanOrEqual(WISP_AREA.maxX + 1e-3);
          expect(frame.z[index]).toBeGreaterThanOrEqual(WISP_AREA.minZ - 1e-3);
          expect(frame.z[index]).toBeLessThanOrEqual(WISP_AREA.maxZ + 1e-3);
          expect(frame.glow[index]).toBeGreaterThanOrEqual(0);
          expect(frame.glow[index]).toBeLessThanOrEqual(WISP_INTENSITY + 1e-6);
          expect(frame.width[index]).toBeGreaterThan(0);
          expect(frame.height[index]).toBeGreaterThan(0);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('Feature: world-mist, Property 4: a wisp is never seen jumping: a wrap to the other side happens only while it is invisible', () => {
    const count = MAX_MIST_PUFFS;
    const state = createWispState(count);
    const before = createWispFrame(count);
    const after = createWispFrame(count);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 5000, noNaN: true }), fc.double({ min: 0, max: 0.1, noNaN: true }), (time, dt) => {
        const camera = { x: 0, y: 1.7, z: 5 };
        writeWisps(state, time, camera, 1, flat, before);
        writeWisps(state, time + dt, camera, 1, flat, after);
        for (let index = 0; index < count; index += 1) {
          const moved = Math.hypot((after.x[index] as number) - (before.x[index] as number), (after.z[index] as number) - (before.z[index] as number));
          if (moved > 1) {
            expect(before.glow[index]).toBeLessThan(0.002);
            expect(after.glow[index]).toBeLessThan(0.002);
          } else {
            // A slow drift: well under a metre a second. 4e-6 covers the float32 rounding of two positions.
            expect(moved).toBeLessThanOrEqual(0.12 * Math.max(dt, 1e-9) * 10 + 4e-6);
          }
        }
      }),
      { numRuns: 150 },
    );
  });

  it('turns every wisp to face the camera', () => {
    const camera = { x: 3, y: 1.7, z: -4 };
    const { state, frame } = frameAt(30, 77, camera);
    for (let index = 0; index < state.count; index += 1) {
      const dx = camera.x - (frame.x[index] as number);
      const dz = camera.z - (frame.z[index] as number);
      const length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const yaw = frame.yaw[index] as number;
      expect(Math.sin(yaw)).toBeCloseTo(dx / length, 6);
      expect(Math.cos(yaw)).toBeCloseTo(dz / length, 6);
    }
  });

  it('hides a wisp right next to the camera, far away and at the edge of the area', () => {
    const state = createWispState(MAX_MIST_PUFFS);
    const frame = createWispFrame(MAX_MIST_PUFFS);
    for (let step = 0; step < 50; step += 1) {
      const time = step * 37.3;
      writeWisps(state, time, { x: 0, y: 1.7, z: 0 }, 1, flat, frame);
      for (let index = 0; index < state.count; index += 1) {
        const x = frame.x[index] as number;
        const z = frame.z[index] as number;
        const distance = Math.hypot(x, (frame.y[index] as number) - 1.7, z);
        const edge = Math.min(x - WISP_AREA.minX, WISP_AREA.maxX - x, z - WISP_AREA.minZ, WISP_AREA.maxZ - z);
        if (distance < NEAR_HIDE || distance > FAR_HIDE || edge <= 0) expect(frame.glow[index]).toBe(0);
        if (edge < EDGE_FADE * 0.25) expect(frame.glow[index]).toBeLessThan(WISP_INTENSITY * 0.2);
      }
    }
  });

  it('sits on the ground: its soft bottom dips just below the terrain', () => {
    const { state, frame } = frameAt(40, 12);
    for (let index = 0; index < state.count; index += 1) {
      const ground = terrainHeight(frame.x[index] as number, frame.z[index] as number);
      const bottom = (frame.y[index] as number) - (frame.height[index] as number) / 2;
      expect(bottom).toBeLessThan(ground + 0.25);
      expect(bottom).toBeGreaterThan(ground - 1);
    }
  });

  it('stands still when motion is off, and drifts otherwise', () => {
    const state = createWispState(20);
    const a = createWispFrame(20);
    const b = createWispFrame(20);
    const camera = { x: 0, y: 1.7, z: 30 };
    writeWisps(state, 10, camera, 0, flat, a);
    writeWisps(state, 500, camera, 0, flat, b);
    expect(Array.from(b.x)).toEqual(Array.from(a.x));
    expect(Array.from(b.z)).toEqual(Array.from(a.z));
    writeWisps(state, 500, camera, 1, flat, b);
    expect(Array.from(b.x)).not.toEqual(Array.from(a.x));
  });

  it('draws a soft, wide patch: dark at every edge, brightest inside, softest at the bottom', () => {
    const pixels = wispPixels();
    const w = WISP_TEXTURE_WIDTH;
    const h = WISP_TEXTURE_HEIGHT;
    expect(pixels).toHaveLength(w * h * 4);
    const at = (x: number, y: number): number => pixels[(y * w + x) * 4] as number;
    let peak = 0;
    for (let index = 0; index < w * h; index += 1) {
      expect(pixels[index * 4 + 1]).toBe(pixels[index * 4]);
      expect(pixels[index * 4 + 3]).toBe(255);
      peak = Math.max(peak, pixels[index * 4] as number);
    }
    expect(peak).toBe(255);
    for (let x = 0; x < w; x += 1) {
      expect(at(x, 0)).toBeLessThan(10);
      expect(at(x, h - 1)).toBeLessThan(10);
    }
    for (let y = 0; y < h; y += 1) {
      expect(at(0, y)).toBeLessThan(10);
      expect(at(w - 1, y)).toBeLessThan(10);
    }
    expect(at(w / 2, Math.round(h * 0.45))).toBeGreaterThan(at(w / 2, Math.round(h * 0.1)));
  });

  it('replaces the old flat mist sheets in the scene', () => {
    const source = Object.values(NIGHT)[0] ?? '';
    expect(source).toMatch(/<MistWisps quality=\{quality\} \/>/);
    expect(source).not.toMatch(/<Mist /);
  });
});
