/**
 * The scare director: now and then, while the player walks through the quiet graveyard, the view trembles
 * for two or three seconds and a whisper may follow. It never owns the camera: it only computes a small
 * pitch and roll offset, and the player controller adds it after it has written the look. Pure: no React,
 * Three.js, DOM, store or timers. The caller says what is going on in `ScareInput` on every step.
 */
export const SCARE = {
  /** Seconds a moment lasts, drawn between these two. */
  minDuration: 2,
  maxDuration: 3,
  /** Seconds after a moment before the next one may start. */
  cooldown: 45,
  /** Seconds of walking before a moment is due, drawn between these two. */
  minWalk: 10,
  maxWalk: 30,
  /** Largest offset of pitch or roll, in radians. */
  peak: 0.012,
  /** Fastest oscillation in hertz, and the slowest drawn. */
  maxHz: 3,
  minHz: 1.5,
  /** Seconds of the fade in, the fade out, and the fade out when the player stops. */
  ramp: 0.4,
  /** Chance that a whisper follows the start of a moment. */
  whisperChance: 0.5,
  /** The longest step that counts, in seconds. */
  maxStep: 0.1,
} as const;
export interface ScareInput {
  /** The UI mode is `exploring`. */
  exploring: boolean;
  /** The book phase is `closed`. */
  bookClosed: boolean;
  /** A burial, resurrection or other sequence runs. */
  sequenceRunning: boolean;
  /** `comfort.shakes`. */
  shakesEnabled: boolean;
  /** The player is walking this frame. */
  walking: boolean;
}
export interface ScareState {
  readonly random: () => number;
  /** True while a moment runs. */
  active: boolean;
  /** Seconds into the moment, and its length. */
  elapsed: number;
  duration: number;
  /** Fades the moment out when the player stops: 1 normally, down to 0. */
  release: number;
  stopping: boolean;
  hertz: number;
  phasePitch: number;
  phaseRoll: number;
  /** Seconds walked since the last moment, and the walk that makes the next one due. */
  walked: number;
  walkTarget: number;
  cooldownLeft: number;
  /** The offset to add to the camera, in radians. Exactly 0 when no moment runs. */
  pitch: number;
  roll: number;
}
export function createScareState(random: () => number): ScareState {
  return {
    random,
    active: false,
    elapsed: 0,
    duration: 0,
    release: 1,
    stopping: false,
    hertz: SCARE.minHz,
    phasePitch: 0,
    phaseRoll: 0,
    walked: 0,
    walkTarget: SCARE.minWalk + random() * (SCARE.maxWalk - SCARE.minWalk),
    cooldownLeft: 0,
    pitch: 0,
    roll: 0,
  };
}
function smoothstep(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}
/** The strength of a moment `seconds` after it began, in [0, 1]: 0 at both ends, 1 in the middle. */
export function shakeEnvelope(seconds: number, duration: number): number {
  if (!(seconds > 0 && seconds < duration)) return 0;
  const edge = Math.min(seconds, duration - seconds) / SCARE.ramp;
  return smoothstep(edge);
}
/** True when every condition for a moment holds. */
export function scareAllowed(input: ScareInput): boolean {
  return input.exploring && input.bookClosed && !input.sequenceRunning && input.shakesEnabled;
}
function clearOffset(state: ScareState): void {
  state.active = false;
  state.stopping = false;
  state.release = 1;
  state.elapsed = 0;
  state.pitch = 0;
  state.roll = 0;
}
function endMoment(state: ScareState): void {
  clearOffset(state);
  state.cooldownLeft = SCARE.cooldown;
  state.walked = 0;
  state.walkTarget = SCARE.minWalk + state.random() * (SCARE.maxWalk - SCARE.minWalk);
}
/**
 * Moves the director forward by `delta` seconds. If any condition fails, a running moment ends in this
 * step with an offset of exactly 0. A moment starts only while walking, after the walk is due and the
 * cooldown has passed; it ramps out in `ramp` seconds when the player stops. Returns true on the step at
 * which a moment starts and asks for a whisper. Allocates nothing.
 */
export function stepScare(state: ScareState, delta: number, input: ScareInput): boolean {
  if (!scareAllowed(input)) {
    if (state.active) endMoment(state);
    else clearOffset(state);
    return false;
  }
  const step = delta > 0 ? Math.min(delta, SCARE.maxStep) : 0;
  let whisper = false;
  if (!state.active) {
    state.cooldownLeft = Math.max(0, state.cooldownLeft - step);
    if (input.walking) state.walked += step;
    if (input.walking && state.cooldownLeft <= 0 && state.walked >= state.walkTarget) {
      state.active = true;
      state.elapsed = 0;
      state.release = 1;
      state.stopping = false;
      state.duration = SCARE.minDuration + state.random() * (SCARE.maxDuration - SCARE.minDuration);
      state.hertz = SCARE.minHz + state.random() * (SCARE.maxHz - SCARE.minHz);
      state.phasePitch = state.random() * Math.PI * 2;
      state.phaseRoll = state.random() * Math.PI * 2;
      whisper = state.random() < SCARE.whisperChance;
    }
  } else {
    state.elapsed += step;
    if (!input.walking) state.stopping = true;
    if (state.stopping) state.release -= step / SCARE.ramp;
    if (state.elapsed >= state.duration || state.release <= 0) {
      endMoment(state);
      return false;
    }
  }
  if (state.active) {
    const level = shakeEnvelope(state.elapsed, state.duration) * state.release * SCARE.peak;
    const angle = Math.PI * 2 * state.hertz * state.elapsed;
    state.pitch = level * Math.sin(angle + state.phasePitch);
    state.roll = level * Math.sin(angle + state.phaseRoll);
  }
  return whisper;
}
