/**
 * The pitch and roll offset, in radians, that the scare director asks the player controller to add to the
 * view. One record, written in place by the shake applier, read once per frame by the controller. The
 * controller also records what it actually wrote, so that code which freezes the view (a book opening) can
 * take the shake back out of the camera and capture the unshaken pose.
 */
export const shakeOffset: { pitch: number; roll: number; appliedPitch: number; appliedRoll: number } = {
  pitch: 0,
  roll: 0,
  appliedPitch: 0,
  appliedRoll: 0,
};
/** Removes from `rotation` the shake that the controller last wrote into it. Does nothing when there is none. */
export function removeAppliedShake(rotation: { x: number; z: number }): void {
  if (shakeOffset.appliedPitch === 0 && shakeOffset.appliedRoll === 0) return;
  rotation.x -= shakeOffset.appliedPitch;
  rotation.z -= shakeOffset.appliedRoll;
  shakeOffset.appliedPitch = 0;
  shakeOffset.appliedRoll = 0;
}
