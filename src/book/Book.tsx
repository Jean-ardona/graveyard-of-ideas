import { memo, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import type * as THREE from 'three';
import { isRevealPending, subscribeRevealPending } from '../interaction/revealPending';
import type { BookAssets } from './bookAssets';
import { registerBookHandle } from './bookHandles';
import { applyRestPose, createBookModel } from './bookModel';
import type { SigilAtlas } from './sigilTexture';

interface BookProps {
  /** Id of the project this book holds. */
  id: string;
  assets: BookAssets;
  /** Gives the cover its own sigil. Without it, or without a tile for this id, the shared cover stays. */
  sigils?: SigilAtlas;
}

/**
 * A closed book lying flat on its parent surface: a hinged front board, a spine, a page block and a stack of leaves, registered
 * under the project id so later effects (the page turns, the ember dissolve) can reach each part.
 * Geometry, materials and texture are shared; only the lightweight objects are per book.
 */
function Book({ id, assets, sigils }: BookProps) {
  const model = useMemo(() => {
    const built = createBookModel(assets);
    applyRestPose(built.root);
    return built;
  }, [assets]);

  useEffect(
    () => registerBookHandle({ id, root: model.root, parts: model.parts, leaves: model.leaves }),
    [id, model],
  );

  // The front board gets a cover material of its own (a clone of the shared one showing this project's tile).
  // The back board keeps the shared cover, so the mesh count does not change.
  useLayoutEffect(() => {
    const cover = sigils?.coverFor(id, assets.coverMaterial as THREE.MeshStandardMaterial);
    if (!cover) return undefined;
    const board = model.parts.cover.children[0] as THREE.Mesh;
    board.material = cover.material;
    return () => {
      board.material = assets.coverMaterial;
      cover.dispose();
    };
  }, [sigils, id, assets, model]);
  // A freshly buried book stays hidden until the burial cinematic reveals it (UI-only flag, never saved).
  const hidden = useSyncExternalStore(
    subscribeRevealPending,
    () => isRevealPending(id),
    () => isRevealPending(id),
  );

  return <primitive object={model.root} visible={!hidden} />;
}

export default memo(Book);
