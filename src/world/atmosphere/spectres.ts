/**
 * The distant spectres: a few slow, faint, dark shapes that drift between the tombs and fade away
 * before they get close. They are not the resurrection specter, never approach the player and never
 * interact. Pure: no React, Three.js, DOM, store or timers. Paths are closed forms of time, so there is
 * no state to reset, and they run through the fixed grave slots, so they do not depend on how many
 * projects rest. Heights are meters above the ground at the spectre's place, not world heights.
 */
export interface Vec2 {
  x: number;
  z: number;
}
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
/** Closer than this to the player a spectre is invisible; farther than `SPECTRE_FAR` it can be fully visible. */
export const SPECTRE_NEAR = 3;
export const SPECTRE_FAR = 7;
/** A spectre is never more opaque than this. */
export const SPECTRE_MAX_OPACITY = 0.35;
/** Meters per second: the speed no spectre ever exceeds, and the slowest and fastest one actually goes. */
export const SPECTRE_MAX_SPEED = 1.2;
const SPEED_SLOWEST = 0.45;
const SPEED_STEP = 0.12;
/** Seconds between two whispers, at the least. */
export const WHISPER_COOLDOWN = 45;
/** Opacity above which a spectre counts as shown. */
export const SPECTRE_SHOWN = 0.05;
/** Where a spectre may be, and how high its center floats above the ground. */
export const SPECTRE_BOUNDS = { minX: -24, maxX: 24, minZ: -22, maxZ: 28 } as const;
export const SPECTRE_MIN_HEIGHT = 1.0;
export const SPECTRE_MAX_HEIGHT = 1.8;
const HEIGHT_MID = 1.4;
const HEIGHT_BOB = 0.4;
/** Meters between the samples whose average rounds the corners of the loop. */
const ROUNDING = 1.5;
const TIME_LIMIT = 1e6;
const TWO_PI = Math.PI * 2;
const GOLDEN = 0.6180339887;
function clampTime(t: number): number {
  return Number.isFinite(t) ? Math.max(-TIME_LIMIT, Math.min(TIME_LIMIT, t)) : 0;
}
function fraction(value: number): number {
  return value - Math.floor(value);
}
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = x <= edge0 ? 0 : x >= edge1 ? 1 : (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}
function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
/** Length of the closed loop through the anchors, in order. */
function loopLength(anchors: readonly Vec2[]): number {
  let length = 0;
  for (let k = 0; k < anchors.length; k += 1) {
    const from = anchors[k] as Vec2;
    const to = anchors[(k + 1) % anchors.length] as Vec2;
    length += Math.hypot(to.x - from.x, to.z - from.z);
  }
  return length;
}
/** Adds `weight` times the point at `arc` meters along the loop (arc taken modulo the length) to `out.x` and `out.z`. */
function addLoopPoint(anchors: readonly Vec2[], length: number, arc: number, weight: number, out: Vec3): void {
  let rest = ((arc % length) + length) % length;
  for (let k = 0; k < anchors.length; k += 1) {
    const from = anchors[k] as Vec2;
    const to = anchors[(k + 1) % anchors.length] as Vec2;
    const segment = Math.hypot(to.x - from.x, to.z - from.z);
    if (rest <= segment && segment > 0) {
      const share = rest / segment;
      out.x += weight * (from.x + (to.x - from.x) * share);
      out.z += weight * (from.z + (to.z - from.z) * share);
      return;
    }
    rest -= segment;
  }
  const last = anchors[0] as Vec2;
  out.x += weight * last.x;
  out.z += weight * last.z;
}
/** Meters per second of spectre `i`, in [`SPEED_SLOWEST`, `SPECTRE_MAX_SPEED`). */
function speedOf(i: number): number {
  return SPEED_SLOWEST + SPEED_STEP * (Math.abs(Math.trunc(i)) % 4);
}
/**
 * Writes where spectre `i` is at time `t` into `out`: a smooth loop through the anchors (corners rounded
 * by averaging five points of the loop, which keeps the speed bound), in the bounds, with a slow bob.
 * Fewer than two anchors, or a loop of no length, leave the spectre at the middle of the bounds. Allocates nothing.
 */
export function spectrePath(i: number, t: number, anchors: readonly Vec2[], out: Vec3): void {
  const time = clampTime(t);
  const index = Number.isFinite(i) ? Math.trunc(i) : 0;
  out.y = HEIGHT_MID + HEIGHT_BOB * Math.sin(time * 0.35 + index * 1.7);
  const length = anchors.length >= 2 ? loopLength(anchors) : 0;
  if (!(length > 0)) {
    out.x = (SPECTRE_BOUNDS.minX + SPECTRE_BOUNDS.maxX) / 2;
    out.z = (SPECTRE_BOUNDS.minZ + SPECTRE_BOUNDS.maxZ) / 2;
    return;
  }
  const direction = Math.abs(index) % 2 === 0 ? 1 : -1;
  const center = fraction(index * GOLDEN) * length + direction * speedOf(index) * time;
  out.x = 0;
  out.z = 0;
  for (let step = -2; step <= 2; step += 1) addLoopPoint(anchors, length, center + step * ROUNDING, 0.2, out);
  out.x = clamp(out.x, SPECTRE_BOUNDS.minX, SPECTRE_BOUNDS.maxX);
  out.z = clamp(out.z, SPECTRE_BOUNDS.minZ, SPECTRE_BOUNDS.maxZ);
}
/**
 * Opacity of spectre `i` at time `t` when it is `distanceToPlayer` meters from the player: it comes and
 * goes along a slow cycle, is 0 closer than `SPECTRE_NEAR`, rises to full at `SPECTRE_FAR`, and is never
 * above `SPECTRE_MAX_OPACITY`. Non-decreasing in the distance. A bad distance counts as near.
 */
export function spectreOpacity(i: number, t: number, distanceToPlayer: number): number {
  if (Number.isNaN(distanceToPlayer)) return 0;
  const time = clampTime(t);
  const index = Number.isFinite(i) ? Math.trunc(i) : 0;
  const period = 50 + 9 * (Math.abs(index) % 5);
  const cycle = smoothstep(-0.3, 0.4, Math.sin(TWO_PI * (time / period + fraction(index * 0.37))));
  return SPECTRE_MAX_OPACITY * cycle * smoothstep(SPECTRE_NEAR, SPECTRE_FAR, distanceToPlayer);
}
/** Which spectres are shown, and when the last whisper was. Allocated once. */
export interface SpectreState {
  readonly count: number;
  readonly shown: Uint8Array;
  lastWhisper: number;
}
export function createSpectreState(count: number): SpectreState {
  const size = Number.isFinite(count) ? Math.max(0, Math.min(5, Math.floor(count))) : 0;
  return { count: size, shown: new Uint8Array(size), lastWhisper: Number.NEGATIVE_INFINITY };
}
/**
 * True once when spectre `i` becomes visible (its opacity passes `SPECTRE_SHOWN` upward) and the last
 * whisper was at least `WHISPER_COOLDOWN` seconds before `time`. Remembers the shown state and the time.
 */
export function whisperDue(state: SpectreState, i: number, opacity: number, time: number): boolean {
  if (!(i >= 0 && i < state.count)) return false;
  const shown = opacity > SPECTRE_SHOWN;
  const wasShown = state.shown[i] === 1;
  state.shown[i] = shown ? 1 : 0;
  if (!shown || wasShown || !Number.isFinite(time)) return false;
  if (time - state.lastWhisper < WHISPER_COOLDOWN) return false;
  state.lastWhisper = time;
  return true;
}
