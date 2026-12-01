/** Longest frame step in seconds that the page streams and the atmosphere accept. */
export const MAX_FRAME_DELTA = 0.1;

/** A frame step: NaN and negative values count as 0, long ones are clamped to `MAX_FRAME_DELTA`. */
export function clampFrameDelta(delta: number): number {
  if (!(delta > 0)) return 0;
  return delta < MAX_FRAME_DELTA ? delta : MAX_FRAME_DELTA;
}
