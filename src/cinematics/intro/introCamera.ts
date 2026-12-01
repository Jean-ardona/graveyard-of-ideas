import { MAX_POSE_PITCH, blendPose, finiteOr, smoothstep } from '../cameraPose';
import type { CameraPose } from '../cameraPose';
import type { Point3 } from '../lookAtSlot';
import type { IntroPlace, IntroSchedule, IntroStop } from './introScript';
import { legIndexAt } from './introTimeline';

/**
 * Camera and guardian paths of the intro. Pure: no React, Three.js, DOM, store or timers, and no random
 * source. The camera travels from stop to stop with the same blend the burial dolly uses; at the start
 * and at the end it is exactly the player's pose. Every value is a function of `elapsed` alone.
 */

/** Meters the camera rises at the middle of a travel. */
export const INTRO_ARC_HEIGHT = 0.4;

/** The guardian leads: it covers its path in this share of the camera's travel time. */
export const GUARDIAN_LEAD = 1 / 1.4;

export type IntroPoses = Readonly<Record<IntroPlace, CameraPose>>;
export type IntroAnchors = Readonly<Record<IntroPlace, Point3>>;

const PLAYER: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
const FROM: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
const TO: CameraPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

/** Copies `source` into `target` with every field finite and the pitch within 75 degrees. */
function sanitize(source: CameraPose, target: CameraPose): void {
  target.x = finiteOr(source.x, 0);
  target.y = finiteOr(source.y, 0);
  target.z = finiteOr(source.z, 0);
  target.yaw = finiteOr(source.yaw, 0);
  target.pitch = Math.max(-MAX_POSE_PITCH, Math.min(MAX_POSE_PITCH, finiteOr(source.pitch, 0)));
}

/** Fraction in [0, 1] of the travel of the leg at `elapsed`, not eased. 1 when the leg has no travel. */
export function travelFraction(schedule: IntroSchedule, elapsed: number): number {
  const leg = schedule.legs[legIndexAt(schedule, elapsed)];
  if (leg === undefined) return 1;
  const span = leg.travelEnd - leg.travelStart;
  if (!(span > 0)) return 1;
  const fraction = (elapsed - leg.travelStart) / span;
  return fraction > 0 ? (fraction < 1 ? fraction : 1) : 0;
}

function stopPose(stop: IntroStop, player: CameraPose, poses: IntroPoses): CameraPose {
  return stop === 'player' ? player : poses[stop];
}

/**
 * Writes into `out` the camera pose at `elapsed` seconds and returns `out`. Exactly the player's pose
 * at the start, at the end and for any bad time. Finite for any input; the pitch stays within 75 degrees.
 */
export function writeIntroCamera(schedule: IntroSchedule, elapsed: number, player: CameraPose, poses: IntroPoses, out: CameraPose): CameraPose {
  const leg = schedule.legs[legIndexAt(schedule, elapsed)];
  if (leg === undefined || !(elapsed > 0) || elapsed >= schedule.total) {
    sanitize(player, out);
    return out;
  }
  sanitize(player, PLAYER);
  sanitize(stopPose(leg.from, PLAYER, poses), FROM);
  sanitize(stopPose(leg.to, PLAYER, poses), TO);
  return blendPose(FROM, TO, smoothstep(travelFraction(schedule, elapsed)), INTRO_ARC_HEIGHT, out);
}

/**
 * The slow float of the guardian around its path, in meters: a bob and a sway made of a few slow sines at
 * unrelated rates, so it never looks like a loop. The camera looks at the places, not at the orb, so the
 * float shows on screen.
 */
export const GUARDIAN_DRIFT = { bob: 0.13, sway: 0.1 } as const;

const TAU = Math.PI * 2;

/**
 * Adds the float at `elapsed` seconds to `out`, scaled by `amount` (the presence: 0 before the guardian has
 * gathered and once it has gone, so the start and the end are exactly on the path). Returns `out`. Finite
 * for any input; never moves the point by more than `bob * 1.3` up or down and `sway * 1.35` sideways.
 */
export function writeGuardianDrift(elapsed: number, amount: number, out: Point3): Point3 {
  // Folded into one hour, so a huge time cannot overflow inside the sines.
  const t = finiteOr(elapsed, 0) % 3600;
  const k = Math.max(0, Math.min(1, finiteOr(amount, 0)));
  const { bob, sway } = GUARDIAN_DRIFT;
  out.x += k * sway * (Math.sin(TAU * 0.21 * t) + 0.35 * Math.sin(TAU * 0.53 * t + 1.3));
  out.y += k * bob * (Math.sin(TAU * 0.32 * t) + 0.3 * Math.sin(TAU * 0.71 * t + 0.4));
  out.z += k * sway * 0.8 * Math.cos(TAU * 0.17 * t + 0.7);
  return out;
}

function anchorOf(stop: IntroStop, start: Point3, anchors: IntroAnchors): Point3 {
  return stop === 'player' ? start : anchors[stop];
}

/**
 * Writes into `out` where the guardian floats at `elapsed` seconds and returns `out`. It leaves the
 * start anchor, visits each place a little ahead of the camera, and returns to the start anchor.
 * Finite for any input.
 */
export function writeGuardianAnchor(schedule: IntroSchedule, elapsed: number, start: Point3, anchors: IntroAnchors, out: Point3): Point3 {
  const leg = schedule.legs[legIndexAt(schedule, elapsed)];
  if (leg === undefined || !(elapsed > 0) || elapsed >= schedule.total) {
    out.x = finiteOr(start.x, 0);
    out.y = finiteOr(start.y, 0);
    out.z = finiteOr(start.z, 0);
    return out;
  }
  const from = anchorOf(leg.from, start, anchors);
  const to = anchorOf(leg.to, start, anchors);
  const w = smoothstep(travelFraction(schedule, elapsed) / GUARDIAN_LEAD);
  out.x = finiteOr(finiteOr(from.x, 0) + (finiteOr(to.x, 0) - finiteOr(from.x, 0)) * w, 0);
  out.y = finiteOr(finiteOr(from.y, 0) + (finiteOr(to.y, 0) - finiteOr(from.y, 0)) * w, 0);
  out.z = finiteOr(finiteOr(from.z, 0) + (finiteOr(to.z, 0) - finiteOr(from.z, 0)) * w, 0);
  return out;
}
