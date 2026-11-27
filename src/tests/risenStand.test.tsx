/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';

const rig = vi.hoisted(() => ({
  frame: null as ((state: unknown, delta: number) => void) | null,
}));

vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    rig.frame = callback;
  },
}));

import { createBookAssets } from '../book/bookAssets';
import { getBookHandle } from '../book/bookHandles';
import { createBookModel } from '../book/bookModel';
import { getColliders } from '../interaction/colliderRegistry';
import { getInteractables } from '../interaction/interactionState';
import { selectFocus } from '../interaction/interactables';
import type { Interactable } from '../interaction/interactables';
import { pushOutOfBox } from '../interaction/collision';
import { risenMachine } from '../interaction/risenMachine';
import { attachRisenSession, risenCover } from '../interaction/risenSession';
import { COPY } from '../ui/copy';
import { isAmberHue } from '../ui/theme/colorMath';
import { TOKENS } from '../ui/theme/tokens';
import { COLLIDERS, HUT_POSITION, PLAYER_RADIUS } from '../world/config';
import { LECTERN_COLLIDER } from '../world/lecternLogic';
import RisenStand from '../world/RisenStand';
import {
  RISEN_GLOW_COLOR,
  RISEN_GLOW_INTENSITY,
  createRisenStandAssets,
  tintRisenBook,
} from '../world/risenStandAssets';
import { RISEN_STAND_COLLIDER, RISEN_STAND_ID, RISEN_STAND_POSITION, registerRisenStand } from '../world/risenStandLogic';

const SOURCES = import.meta.glob<string>(
  ['../world/RisenStand.tsx', '../world/risenStandAssets.ts', '../world/risenStandLogic.ts'],
  { query: '?raw', import: 'default', eager: true },
);

function source(suffix: string): string {
  return Object.entries(SOURCES).find(([file]) => file.endsWith(suffix))?.[1] ?? '';
}

/** The body of the `useFrame` callback in `RisenStand.tsx`. */
function frameBody(): string {
  const code = source('RisenStand.tsx');
  const start = code.indexOf('useFrame(');
  const end = code.indexOf('\n  });', start);
  return code.slice(start, end);
}

function corners(box: typeof RISEN_STAND_COLLIDER): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return { minX: box.x - box.halfWidth, maxX: box.x + box.halfWidth, minZ: box.z - box.halfDepth, maxZ: box.z + box.halfDepth };
}

beforeEach(() => {
  // The stand is drawn with react-three-fiber tags; react-dom only warns about them and the effects still run.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  rig.frame = null;
});

afterEach(() => {
  cleanup();
  risenMachine.send({ type: 'CLOSE' });
  risenMachine.send({ type: 'SKIP' });
  risenCover.t = 0;
  vi.restoreAllMocks();
});

describe('the stand of the risen', () => {
  it('shares one stand material and disposes its geometry and material once', () => {
    const assets = createRisenStandAssets();
    const spies = [assets.geometry, assets.topGeometry, assets.material].map((item) => vi.spyOn(item, 'dispose'));
    assets.dispose();
    spies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
  });

  it('registers a collider and the prompt, and removes both again', () => {
    const remove = registerRisenStand(0);
    expect(getColliders()).toContain(RISEN_STAND_COLLIDER);
    const item = getInteractables().find((candidate) => candidate.id === RISEN_STAND_ID);
    expect(item?.label).toBe(COPY.risen.promptLabel);
    expect(`${COPY.prompts.key}${item?.label}`).toBe(COPY.risen.prompt.replace('E - ', COPY.prompts.key));
    remove();
    expect(getColliders()).toHaveLength(COLLIDERS.length);
    expect(getInteractables().some((candidate) => candidate.id === RISEN_STAND_ID)).toBe(false);
  });

  it('stands beside the lectern without touching it and leaves the door path free', () => {
    const stand = corners(RISEN_STAND_COLLIDER);
    const lectern = corners(LECTERN_COLLIDER);
    const apart = stand.maxX < lectern.minX || lectern.maxX < stand.minX || stand.maxZ < lectern.minZ || lectern.maxZ < stand.minZ;
    expect(apart).toBe(true);
    // A player can walk straight from the gate path to the door, between the stand and the lectern.
    const colliders = [...COLLIDERS, RISEN_STAND_COLLIDER, LECTERN_COLLIDER];
    for (let z = HUT_POSITION.z + 2.4; z <= HUT_POSITION.z + 5; z += 0.1) {
      for (const box of colliders) {
        const point = { x: HUT_POSITION.x, z };
        expect(pushOutOfBox(point, PLAYER_RADIUS, box), `z ${z}`).toEqual(point);
      }
    }
  });

  it('is in reach and in view from the porch, and is not the lectern prompt', () => {
    const remove = registerRisenStand(0);
    const eye = { x: RISEN_STAND_POSITION.x, y: 1.7, z: RISEN_STAND_POSITION.z + 1.4 };
    const forward = new THREE.Vector3(0, -0.5, -1).normalize();
    const focus: Interactable | null = selectFocus(getInteractables(), eye, forward);
    expect(focus?.id).toBe(RISEN_STAND_ID);
    remove();
  });

  it('glows in the reveal color only: no amber and no light', () => {
    expect(RISEN_GLOW_COLOR).toBe(TOKENS.color.revealGlow);
    expect(isAmberHue(RISEN_GLOW_COLOR)).toBe(false);
    const books = createBookAssets();
    const model = createBookModel(books);
    const look = tintRisenBook(model, books);
    for (const material of [look.coverMaterial, look.pageMaterial]) {
      expect(`#${material.emissive.getHexString()}`).toBe(RISEN_GLOW_COLOR);
      expect(material.emissiveIntensity).toBe(RISEN_GLOW_INTENSITY);
      expect(isAmberHue(`#${material.emissive.getHexString()}`)).toBe(false);
    }
    // The copies share the shared textures and leave the shared materials alone.
    expect(look.coverMaterial.map).toBe((books.coverMaterial as THREE.MeshStandardMaterial).map);
    expect(look.coverMaterial).not.toBe(books.coverMaterial);
    let lights = 0;
    model.root.traverse((object) => {
      if ((object as THREE.Light).isLight) lights += 1;
      if (object instanceof THREE.Mesh) {
        expect(object.castShadow).toBe(false);
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        expect(materials).not.toContain(books.coverMaterial);
        expect(materials).not.toContain(books.pageBlockMaterial);
      }
    });
    expect(lights).toBe(0);
    look.dispose();
    books.dispose();
  });

  it('builds the four parts of the tomb book, outside the handle registry, and counts its disposal on unmount', () => {
    const books = createBookAssets();
    const disposed: THREE.Material[] = [];
    const original = THREE.Material.prototype.dispose;
    vi.spyOn(THREE.Material.prototype, 'dispose').mockImplementation(function (this: THREE.Material) {
      disposed.push(this);
      original.call(this);
    });
    const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    const fixed = getColliders().length;
    const view = render(<RisenStand bookAssets={books} />);
    // Building the stand merges and frees its parts: only the disposal at unmount is counted.
    geometryDispose.mockClear();
    disposed.length = 0;
    expect(getColliders()).toHaveLength(fixed + 1);
    expect(getInteractables().some((item) => item.id === RISEN_STAND_ID)).toBe(true);
    expect(getBookHandle(RISEN_STAND_ID)).toBeUndefined();
    view.unmount();
    // The stand material and the two glow copies; the shared book materials stay.
    expect(disposed).toHaveLength(3);
    expect(disposed).not.toContain(books.coverMaterial);
    expect(disposed).not.toContain(books.pageBlockMaterial);
    expect(geometryDispose).toHaveBeenCalledTimes(2);
    expect(getColliders()).toHaveLength(fixed);
    expect(getInteractables().some((item) => item.id === RISEN_STAND_ID)).toBe(false);

    // A reload simulation: a new mount builds and frees the same again.
    disposed.length = 0;
    geometryDispose.mockClear();
    const again = render(<RisenStand bookAssets={books} />);
    geometryDispose.mockClear();
    disposed.length = 0;
    again.unmount();
    expect(disposed).toHaveLength(3);
    expect(geometryDispose).toHaveBeenCalledTimes(2);
    books.dispose();
  });

  it('turns only the cover, and only while it moves', () => {
    const books = createBookAssets();
    const detach = attachRisenSession();
    render(<RisenStand bookAssets={books} />);
    const frame = rig.frame;
    expect(frame).not.toBeNull();
    risenMachine.send({ type: 'OPEN' });
    frame?.(null, 0.1);
    expect(risenCover.t).toBeGreaterThan(0);
    risenMachine.send({ type: 'SKIP' });
    const atOpen = risenCover.t;
    frame?.(null, 0.1);
    expect(risenCover.t).toBe(atOpen);
    expect(atOpen).toBe(1);
    detach();
    cleanup();
    books.dispose();
  });

});

describe('source scan', () => {
  it('adds no light and no shadow caster', () => {
    expect(Object.keys(SOURCES)).toHaveLength(3);
    for (const [file, code] of Object.entries(SOURCES)) {
      expect(code, file).not.toMatch(/castShadow|receiveShadow/);
      expect(code, file).not.toMatch(/PointLight|SpotLight|<pointLight|<spotLight/);
    }
  });

  it('allocates nothing in the frame callback and owns no leaf texture, curl or overlay', () => {
    const body = frameBody();
    expect(body).toContain('useFrame(');
    expect(body).not.toMatch(/\bnew\s/);
    expect(body).not.toMatch(/\[\s*[^\]\s]/);
    expect(body).not.toMatch(/\{\s*\w+\s*:/);
    expect(body).toMatch(/phase !== 'opening' && phase !== 'covering'\) return/);
    const code = source('RisenStand.tsx');
    expect(code).not.toMatch(/leafTexture|LeafTexture|leafCurl|LeafCurl|BookPageOverlay|registerBookHandle/);
  });
});
