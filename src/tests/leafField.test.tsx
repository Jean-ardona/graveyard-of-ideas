/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { publishWind, resetWind, subscribeWind } from '../world/atmosphere/cues';
import { writeLeafInstances } from '../world/atmosphere/LeafField';
import { LEAF_BOUNDS, createLeafState } from '../world/atmosphere/leaves';
const SOURCES = import.meta.glob<string>(['../world/atmosphere/AtmosphereDriver.tsx', '../world/atmosphere/LeafField.tsx'], { query: '?raw', import: 'default', eager: true });
const driver = SOURCES['../world/atmosphere/AtmosphereDriver.tsx'] as string;
const field = SOURCES['../world/atmosphere/LeafField.tsx'] as string;
afterEach(() => resetWind());
describe('leaf field', () => {
  it('writes one matrix per leaf, finite, and flags a single upload', () => {
    const state = createLeafState(30, LEAF_BOUNDS, 4);
    const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 6), new THREE.MeshBasicMaterial(), state.count);
    const version = mesh.instanceMatrix.version;
    writeLeafInstances(mesh, state);
    expect(mesh.count).toBe(30);
    expect(Array.from(mesh.instanceMatrix.array).every(Number.isFinite)).toBe(true);
    expect(mesh.instanceMatrix.version).toBe(version + 1);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  it('adds no light and no shadow, and the driver has one frame loop', () => {
    expect(field).not.toMatch(/(Point|Spot|Directional|Ambient|Hemisphere)Light/i);
    expect(field).not.toMatch(/castShadow = true|receiveShadow = true/);
    expect(driver.match(/useFrame\(/g)).toHaveLength(1);
  });
  it('the frame callback of the driver allocates nothing', () => {
    const body = driver.slice(driver.indexOf('useFrame('), driver.indexOf('return leaves.count'));
    expect(body).not.toMatch(/\bnew\b|\.map\(|\.filter\(|\.slice\(|\[\.\.\./);
  });
  it('disposes its geometry and material on unmount', () => {
    expect(field).toMatch(/useDisposable\(\(\) => new THREE\.CircleGeometry/);
    expect(field).toMatch(/useDisposable\(\(\) => new THREE\.MeshBasicMaterial/);
  });
});
describe('wind channel', () => {
  it('announces a strength only when it moves by a step, and tells a new listener the current one', () => {
    const listener = vi.fn();
    const stop = subscribeWind(listener);
    publishWind(0.5);
    publishWind(0.505);
    publishWind(0.6);
    expect(listener.mock.calls).toEqual([[0.5], [0.6]]);
    const late = vi.fn();
    const stopLate = subscribeWind(late);
    expect(late).toHaveBeenCalledWith(0.6);
    stop();
    stopLate();
    publishWind(0.9);
    expect(listener).toHaveBeenCalledTimes(2);
  });
  it('holds a bad strength to [0, 1]', () => {
    const listener = vi.fn();
    const stop = subscribeWind(listener);
    publishWind(Number.NaN);
    publishWind(7);
    expect(listener.mock.calls).toEqual([[0], [1]]);
    stop();
  });
});
