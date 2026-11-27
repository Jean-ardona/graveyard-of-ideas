import { createCameraPose, finiteOr } from '../cameraPose';
import type { CameraPose } from '../cameraPose';
import { lookAtSlot } from '../lookAtSlot';
import type { Look, Point3 } from '../lookAtSlot';
import { EYE_HEIGHT } from '../../world/config';
import { LECTERN_DESK_HEIGHT } from '../../world/lecternAssets';
import { LECTERN_POSITION } from '../../world/lecternLogic';
import { RISEN_STAND_TOP_HEIGHT } from '../../world/risenStandAssets';
import { RISEN_STAND_POSITION } from '../../world/risenStandLogic';
import { terrainHeight } from '../../world/terrain';
import type { IntroAnchors, IntroPoses } from './introCamera';
import type { IntroPlace } from './introScript';

/**
 * Where the camera stands and what it looks at for each stop of the intro, and where the guardian floats
 * there. Computed once per run from the scene layout; no React, DOM, store or timers.
 */

interface Spot {
  /** Ground position of the camera; the eye is `EYE_HEIGHT` above the terrain there. */
  eye: { x: number; z: number };
  /** The thing the camera looks at, with its height above the ground. */
  focus: { x: number; z: number; height: number };
  /** Where the guardian floats, with its height above the ground. Beside the focus, so both are in view. */
  guardian: { x: number; z: number; height: number };
}

const SPOTS: Readonly<Record<IntroPlace, Spot>> = {
  gate: { eye: { x: 0, z: 28.5 }, focus: { x: 0, z: 24, height: 2 }, guardian: { x: 1, z: 25.6, height: 2.1 } },
  tombs: { eye: { x: 0, z: 17 }, focus: { x: 0, z: 10, height: 1 }, guardian: { x: 0.4, z: 13.4, height: 1.9 } },
  lectern: {
    eye: { x: LECTERN_POSITION.x + 0.4, z: LECTERN_POSITION.z + 3 },
    focus: { x: LECTERN_POSITION.x, z: LECTERN_POSITION.z, height: LECTERN_DESK_HEIGHT },
    guardian: { x: LECTERN_POSITION.x - 0.9, z: LECTERN_POSITION.z + 1.4, height: 1.8 },
  },
  risen: {
    eye: { x: RISEN_STAND_POSITION.x - 0.3, z: RISEN_STAND_POSITION.z + 3 },
    focus: { x: RISEN_STAND_POSITION.x, z: RISEN_STAND_POSITION.z, height: RISEN_STAND_TOP_HEIGHT },
    guardian: { x: RISEN_STAND_POSITION.x + 0.9, z: RISEN_STAND_POSITION.z + 1.4, height: 1.8 },
  },
};

const PLACES: readonly IntroPlace[] = ['gate', 'tombs', 'lectern', 'risen'];

/** Meters in front of the player where the guardian first appears, and its height above the eye. */
const START_DISTANCE = 2.4;
const START_LIFT = 0.1;

export interface IntroLayout {
  readonly poses: IntroPoses;
  readonly anchors: IntroAnchors;
}

/** The camera pose and the guardian anchor of every stop. Built once; finite for the real layout. */
export function createIntroLayout(): IntroLayout {
  const poses = {} as Record<IntroPlace, CameraPose>;
  const anchors = {} as Record<IntroPlace, Point3>;
  const eye: Point3 = { x: 0, y: 0, z: 0 };
  const target: Point3 = { x: 0, y: 0, z: 0 };
  const rest: Look = { yaw: 0, pitch: 0 };
  const look: Look = { yaw: 0, pitch: 0 };
  for (const place of PLACES) {
    const spot = SPOTS[place];
    eye.x = spot.eye.x;
    eye.z = spot.eye.z;
    eye.y = terrainHeight(eye.x, eye.z) + EYE_HEIGHT;
    target.x = spot.focus.x;
    target.z = spot.focus.z;
    target.y = terrainHeight(target.x, target.z) + spot.focus.height;
    lookAtSlot(eye, target, rest, look);
    const pose = createCameraPose();
    pose.x = eye.x;
    pose.y = eye.y;
    pose.z = eye.z;
    pose.yaw = look.yaw;
    pose.pitch = look.pitch;
    poses[place] = pose;
    anchors[place] = {
      x: spot.guardian.x,
      y: terrainHeight(spot.guardian.x, spot.guardian.z) + spot.guardian.height,
      z: spot.guardian.z,
    };
  }
  return { poses, anchors };
}

/** Writes into `out` where the guardian first appears: just ahead of the player, a little above the eye. */
export function guardianStartAnchor(player: CameraPose, out: Point3): Point3 {
  const yaw = finiteOr(player.yaw, 0);
  out.x = finiteOr(player.x, 0) - Math.sin(yaw) * START_DISTANCE;
  out.y = finiteOr(player.y, 0) + START_LIFT;
  out.z = finiteOr(player.z, 0) - Math.cos(yaw) * START_DISTANCE;
  return out;
}
