import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import Book from '../book/Book';
import { createBookAssets } from '../book/bookAssets';
import { getBookHandle } from '../book/bookHandles';
import { sigilFor } from '../book/sigil';
import { SIGIL_ATLAS, SIGIL_CAPACITY, createSigilAtlas, drawSigilTile, tileRect } from '../book/sigilTexture';
import type { SigilDrawing, SigilSurface } from '../book/sigilTexture';

/** A 2D context that records every call and every property it is given. */
function fakeContext(): SigilDrawing & { calls: string[] } {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (...args: number[]): void => {
      calls.push(`${name}(${args.map((value) => Math.round(value * 100) / 100).join(',')})`);
    };
  const context: Record<string, unknown> = {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
  };
  for (const name of ['fillRect', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'stroke']) {
    context[name] = record(name);
  }
  return context as unknown as SigilDrawing & { calls: string[] };
}

function fakeSurface(): { surface: SigilSurface; context: ReturnType<typeof fakeContext>; release: ReturnType<typeof vi.fn> } {
  const context = fakeContext();
  const release = vi.fn();
  const canvas = { width: 512, height: 512 } as HTMLCanvasElement;
  return { surface: { canvas, context, release }, context, release };
}

function disposeSpy(resource: { addEventListener(type: 'dispose', listener: () => void): void }): ReturnType<typeof vi.fn> {
  const listener = vi.fn();
  resource.addEventListener('dispose', listener);
  return listener;
}

function setup() {
  const fake = fakeSurface();
  const atlas = createSigilAtlas(() => fake.surface);
  const shared = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  return { ...fake, atlas, shared };
}

describe('sigil atlas', () => {
  it('gives each id one tile, in order, and paints each tile once', () => {
    const { atlas, context } = setup();
    atlas.sync(['a', 'b', 'c']);
    expect(['a', 'b', 'c'].map((id) => atlas.slotOf(id))).toEqual([0, 1, 2]);
    const painted = context.calls.filter((call) => call.startsWith('fillRect')).length;
    expect(painted).toBe(3);
    atlas.sync(['a', 'b', 'c']);
    expect(context.calls.filter((call) => call.startsWith('fillRect'))).toHaveLength(painted);
    atlas.dispose();
  });

  it('keeps the tile of an id that stays, frees the tile of one that leaves and reuses it', () => {
    const { atlas, context } = setup();
    atlas.sync(['a', 'b', 'c']);
    atlas.sync(['a', 'c']);
    expect(atlas.slotOf('a')).toBe(0);
    expect(atlas.slotOf('b')).toBeUndefined();
    expect(atlas.slotOf('c')).toBe(2);
    context.calls.length = 0;
    atlas.sync(['a', 'c', 'd']);
    expect(atlas.slotOf('d')).toBe(1);
    atlas.dispose();
  });

  it('holds at most sixteen sigils on a 512 pixel canvas of 4 by 4 tiles', () => {
    const { atlas } = setup();
    expect(SIGIL_CAPACITY).toBe(16);
    expect(SIGIL_ATLAS.tiles * SIGIL_ATLAS.tileSize).toBe(512);
    const ids = Array.from({ length: 20 }, (_, i) => `id-${i}`);
    atlas.sync(ids);
    expect(ids.filter((id) => atlas.slotOf(id) !== undefined)).toHaveLength(16);
    expect(atlas.slotOf('id-16')).toBeUndefined();
    atlas.dispose();
  });

  it('draws a tile as cover, border and the strokes of its own sigil, inside the tile', () => {
    const context = fakeContext();
    const spec = sigilFor('own');
    drawSigilTile(context, 5, spec);
    const { col, row } = tileRect(5);
    expect(context.calls[0]).toBe(`fillRect(${col * 128},${row * 128},128,128)`);
    expect(context.calls[1]?.startsWith('strokeRect')).toBe(true);
    expect(context.calls.filter((call) => call === 'stroke()')).toHaveLength(spec.strokes.length);
    const points = context.calls
      .filter((call) => /^(moveTo|lineTo|quadraticCurveTo)/.test(call))
      .flatMap((call) => (call.match(/-?\d+(\.\d+)?/g) ?? []).map(Number));
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(col * 128);
    expect(Math.max(...xs)).toBeLessThanOrEqual(col * 128 + 128);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(row * 128);
    expect(Math.max(...ys)).toBeLessThanOrEqual(row * 128 + 128);
  });

  it('paints a tile without a sigil when its project leaves', () => {
    const { atlas, context } = setup();
    atlas.sync(['a']);
    context.calls.length = 0;
    atlas.sync([]);
    expect(context.calls.filter((call) => call === 'stroke()')).toHaveLength(0);
    expect(context.calls[0]?.startsWith('fillRect(0,0,128,128)')).toBe(true);
    atlas.dispose();
  });

  it('uses a cool stroke color, never amber', () => {
    const context = fakeContext();
    const colors: string[] = [];
    let stroke = '';
    Object.defineProperty(context, 'strokeStyle', { get: () => stroke, set: (value: string) => { stroke = value; colors.push(value); } });
    drawSigilTile(context, 0, sigilFor('cool'));
    expect(colors.length).toBeGreaterThan(0);
    for (const color of colors) {
      const hsl = { h: 0, s: 0, l: 0 };
      new THREE.Color(color).getHSL(hsl);
      const degrees = hsl.h * 360;
      expect(degrees < 20 || degrees > 70).toBe(true);
    }
  });
});

describe('sigil cover materials', () => {
  it('shows the tile of the id through a clone of the atlas texture and leaves the shared material alone', () => {
    const { atlas, shared } = setup();
    atlas.sync(['a', 'b']);
    const cover = atlas.coverFor('b', shared)!;
    const { offset, repeat } = tileRect(1);
    expect(cover.material).not.toBe(shared);
    expect(cover.material.map).toBe(cover.texture);
    expect(cover.texture).not.toBe(atlas.texture);
    expect(cover.texture.offset.toArray()).toEqual(offset);
    expect(cover.texture.repeat.toArray()).toEqual([repeat, repeat]);
    expect(shared.map).not.toBe(cover.texture);
    cover.dispose();
    atlas.dispose();
  });

  it('uploads one image: the atlas and every clone share one source', () => {
    const { atlas, shared } = setup();
    atlas.sync(['a', 'b', 'c']);
    const covers = ['a', 'b', 'c'].map((id) => atlas.coverFor(id, shared)!);
    const sources = new Set([atlas.texture!.source, ...covers.map((cover) => cover.texture.source)]);
    expect(sources.size).toBe(1);
    expect(covers.every((cover) => cover.texture.image === atlas.texture!.image)).toBe(true);
    covers.forEach((cover) => cover.dispose());
    atlas.dispose();
  });

  it('gives no cover to an id without a tile', () => {
    const { atlas, shared } = setup();
    atlas.sync(['a']);
    expect(atlas.coverFor('unknown', shared)).toBeNull();
    atlas.dispose();
  });

  it('disposes the atlas, each clone and each cover material exactly once', () => {
    const { atlas, shared, release } = setup();
    atlas.sync(['a', 'b']);
    const covers = ['a', 'b'].map((id) => atlas.coverFor(id, shared)!);
    const spies = [
      disposeSpy(atlas.texture!),
      ...covers.flatMap((cover) => [disposeSpy(cover.texture), disposeSpy(cover.material)]),
    ];
    const sharedSpy = disposeSpy(shared);
    covers.forEach((cover) => {
      cover.dispose();
      cover.dispose();
    });
    atlas.dispose();
    atlas.dispose();
    spies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    expect(sharedSpy).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('stays inert, silent and without a cover when there is no 2D context', () => {
    const calls = (['log', 'info', 'warn', 'error'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
    const atlas = createSigilAtlas(() => null);
    const shared = new THREE.MeshStandardMaterial();
    atlas.sync(['a']);
    expect(atlas.texture).toBeNull();
    expect(atlas.slotOf('a')).toBeUndefined();
    expect(atlas.coverFor('a', shared)).toBeNull();
    atlas.dispose();
    calls.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    vi.restoreAllMocks();
  });
});

describe('book with a sigil', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function meshes(root: THREE.Object3D): THREE.Mesh[] {
    const found: THREE.Mesh[] = [];
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) found.push(object);
    });
    return found;
  }

  it('puts its own cover on the front board only, keeps four parts and seven meshes, adds no light or shadow', () => {
    const assets = createBookAssets();
    const { atlas } = setup();
    atlas.sync(['one', 'two']);
    const view = render(
      <>
        <Book id="one" assets={assets} sigils={atlas} />
        <Book id="two" assets={assets} sigils={atlas} />
      </>,
    );
    const first = getBookHandle('one')!;
    const second = getBookHandle('two')!;
    const front = (handle: typeof first) => handle.parts.cover.children[0] as THREE.Mesh;
    expect(front(first).material).not.toBe(assets.coverMaterial);
    expect(front(first).material).not.toBe(front(second).material);
    const [, back] = meshes(first.parts.pageBlock);
    expect(back!.material).toBe(assets.coverMaterial);
    expect(Object.keys(first.parts)).toEqual(['cover', 'spine', 'pageBlock', 'pages']);
    expect(meshes(first.root)).toHaveLength(7);
    const all = [...meshes(first.root)];
    all.forEach((mesh) => {
      expect(mesh.castShadow).toBe(false);
      expect(mesh.receiveShadow).toBe(false);
    });
    let lights = 0;
    first.root.traverse((object) => {
      if ((object as THREE.Light).isLight) lights += 1;
    });
    expect(lights).toBe(0);

    const cover = front(first).material as THREE.MeshStandardMaterial;
    const covers = [cover, front(second).material as THREE.MeshStandardMaterial];
    const spies = covers.flatMap((material) => [disposeSpy(material), disposeSpy(material.map!)]);
    view.unmount();
    spies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    expect(front(first).material).toBe(assets.coverMaterial);
    atlas.dispose();
    assets.dispose();
  });

  it('keeps the shared cover when no atlas is given', () => {
    const assets = createBookAssets();
    render(<Book id="plain" assets={assets} />);
    expect((getBookHandle('plain')!.parts.cover.children[0] as THREE.Mesh).material).toBe(assets.coverMaterial);
    cleanup();
    assets.dispose();
  });
});
