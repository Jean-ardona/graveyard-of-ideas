/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_FRAME_DELTA, clampFrameDelta, frameloopFor, renderRequests, sceneFrozen } from '../interaction/sceneFreeze';
import { getPageOpen, setPageOpen, subscribePageOpen } from '../ui/summon/pageOpenSignal';

const SOURCES = import.meta.glob<string>(['../interaction/sceneFreeze.ts'], { query: '?raw', import: 'default', eager: true });

describe('scene freeze examples', () => {
  it('freezes only while a page is open, with no cinematic and no pause menu', () => {
    expect(sceneFrozen({ pageOpen: true, cinematicActive: false, paused: false })).toBe(true);
    expect(sceneFrozen({ pageOpen: false, cinematicActive: false, paused: false })).toBe(false);
    expect(sceneFrozen({ pageOpen: true, cinematicActive: true, paused: false })).toBe(false);
    expect(sceneFrozen({ pageOpen: true, cinematicActive: false, paused: true })).toBe(false);
    expect(frameloopFor(true)).toBe('demand');
    expect(frameloopFor(false)).toBe('always');
  });

  it('clamps the first step after a thaw to MAX_FRAME_DELTA', () => {
    expect(clampFrameDelta(5)).toBe(MAX_FRAME_DELTA);
    expect(clampFrameDelta(0.01)).toBe(0.01);
    expect(clampFrameDelta(Number.NaN)).toBe(0);
    expect(clampFrameDelta(-1)).toBe(0);
  });

  it('starts open to the scene after a reload and notifies listeners only on a change', () => {
    expect(getPageOpen()).toBe(false);
    let calls = 0;
    const off = subscribePageOpen(() => {
      calls += 1;
    });
    setPageOpen(true);
    setPageOpen(true);
    setPageOpen(false);
    off();
    setPageOpen(true);
    setPageOpen(false);
    expect(calls).toBe(2);
  });

  it('imports nothing and uses no React, Three.js, DOM, timer or Math.random', () => {
    const source = Object.values(SOURCES)[0] ?? '';
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/^import\s/m);
    expect(code).not.toMatch(/\b(setTimeout|setInterval|requestAnimationFrame|window|document|Math\.random)\b/);
  });
});

describe('scene freeze properties', () => {
  it('Feature: graveyard-core, Property 121: The 3D scene is paused exactly while a page is open', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (pageOpen, cinematicActive, paused, was, resized) => {
        const frozen = sceneFrozen({ pageOpen, cinematicActive, paused });
        expect(frozen).toBe(pageOpen && !cinematicActive && !paused);
        if (cinematicActive) expect(frozen).toBe(false);
        expect(frameloopFor(frozen)).toBe(frozen ? 'demand' : 'always');
        const requests = renderRequests(was, frozen, resized);
        if (was && !frozen) expect(requests).toBe(1);
        if (frozen && resized) expect(requests).toBe(1);
        if (!was && !frozen) expect(requests).toBe(0);
        if (was && frozen && !resized) expect(requests).toBe(0);
        expect(clampFrameDelta(0)).toBe(0);
      }),
      { numRuns: 200 },
    );
    fc.assert(
      fc.property(fc.oneof(fc.double(), fc.constant(Number.NaN), fc.constant(Infinity), fc.constant(-Infinity)), (delta) => {
        const clamped = clampFrameDelta(delta);
        expect(clamped).toBeGreaterThanOrEqual(0);
        expect(clamped).toBeLessThanOrEqual(MAX_FRAME_DELTA);
      }),
      { numRuns: 200 },
    );
  });
});
