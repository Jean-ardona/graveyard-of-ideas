import { registerCollider } from '../interaction/colliderRegistry';
import { registerActionHandler, registerInteractable } from '../interaction/interactionState';
import { openRisen } from '../interaction/risenSession';
import { COPY } from '../ui/copy';
import { HUT_POSITION } from './config';
import type { BoxCollider } from './config';
import { RISEN_STAND_TOP_HEIGHT } from './risenStandAssets';

export const RISEN_STAND_ID = 'hut-risen-stand';
export const RISEN_STAND_ACTION = 'open-book-of-the-risen';
const RISEN_STAND_REACH = 2.4;

/** The stand is on the porch of the hut, left of the door, facing the gate (+z), across the door path from the lectern. */
export const RISEN_STAND_OFFSET = { x: -2, z: 2.8 } as const;

export const RISEN_STAND_POSITION = {
  x: HUT_POSITION.x + RISEN_STAND_OFFSET.x,
  z: HUT_POSITION.z + RISEN_STAND_OFFSET.z,
} as const;

export const RISEN_STAND_COLLIDER: BoxCollider = {
  x: RISEN_STAND_POSITION.x,
  z: RISEN_STAND_POSITION.z,
  halfWidth: 0.35,
  halfDepth: 0.3,
  rotation: 0,
};

/**
 * Makes the stand real: its collider, its prompt and the handler that opens the book of the risen.
 * `groundY` is the terrain height under it. Returns a function that undoes all three.
 */
export function registerRisenStand(groundY: number): () => void {
  const removeCollider = registerCollider(RISEN_STAND_COLLIDER);
  const removeInteractable = registerInteractable({
    id: RISEN_STAND_ID,
    position: { x: RISEN_STAND_POSITION.x, y: groundY + RISEN_STAND_TOP_HEIGHT, z: RISEN_STAND_POSITION.z },
    radius: RISEN_STAND_REACH,
    label: COPY.risen.promptLabel,
    action: RISEN_STAND_ACTION,
    enabled: true,
  });
  const removeHandler = registerActionHandler(RISEN_STAND_ACTION, () => {
    openRisen();
  });
  return () => {
    removeCollider();
    removeInteractable();
    removeHandler();
  };
}
