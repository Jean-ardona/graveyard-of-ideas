import { smoothstep } from '../cameraPose';
import { GATHER_SECONDS, INTRO_LINES, LEAVE_SECONDS, LOOSEN_SECONDS, TIGHTEN_SECONDS, buildSchedule, usableSeconds } from './introScript';
import type { IntroSchedule } from './introScript';

/**
 * The guardian intro as a timeline. Pure: no React, Three.js, DOM, store or timers, and no random
 * source. Every progress value is a function of `elapsed` and the schedule alone, so a skip or a reload
 * needs no history. The timeline and its records are created once and mutated in place; only the
 * schedule is replaced, and only when a line length becomes known.
 *
 * The length of a line is the length of its voice file. The schedule uses a text estimate for a line
 * whose length is not known yet. The timeline never moves past the start of a line whose length is
 * unknown: it waits there (`waitingFor`) until the length is set, so a late file never leaves the
 * subtitle and the sound out of step. Once a line has started, its length is locked.
 */

/** Largest step a frame may advance the timeline, in seconds. */
export const MAX_FRAME_DELTA = 0.1;

/**
 * - `leg`: index into the schedule legs of the stretch being played.
 * - `line`: index of the line being spoken, or -1 between lines.
 * - `speak`: 0 between lines and 1 while a line is spoken, eased at both ends. The orb brightens with it.
 * - `presence`: 0 before the guardian gathers and after it has gone, 1 in between.
 */
export interface IntroProgress {
  leg: number;
  line: number;
  speak: number;
  presence: number;
}

export interface IntroEffects {
  /** The timeline reached its end. */
  done: boolean;
}

export interface IntroTimeline {
  /** Seconds spent so far, in [0, duration]. */
  elapsed: number;
  /** Total length of the schedule. */
  duration: number;
  /** The current schedule. Replaced when a line length becomes known. */
  schedule: IntroSchedule;
  /** The known length of each line, or `undefined` while it is not known. */
  readonly seconds: Array<number | undefined>;
  /** Index of the line whose length the timeline is waiting for, or -1. */
  waitingFor: number;
  readonly progress: IntroProgress;
  readonly effects: IntroEffects;
}

/** A frame step: invalid or negative values count as zero, large ones are clamped. */
export function clampDelta(dt: number): number {
  return dt > 0 ? Math.min(dt, MAX_FRAME_DELTA) : 0;
}

/** Index of the leg a time falls in. Times before the start give 0 and times after the end give the last leg. */
export function legIndexAt(schedule: IntroSchedule, elapsed: number): number {
  const last = schedule.legs.length - 1;
  if (!(elapsed > 0)) return 0;
  for (let index = 0; index < last; index += 1) {
    const leg = schedule.legs[index];
    if (leg !== undefined && elapsed < leg.end) return index;
  }
  return last;
}

/** Index of the line spoken at a time, or -1 when none is. A line is spoken after its start, not at it. */
export function lineAt(schedule: IntroSchedule, elapsed: number): number {
  const leg = schedule.legs[legIndexAt(schedule, elapsed)];
  if (leg === undefined || leg.line < 0) return -1;
  return elapsed > leg.speakStart && elapsed < leg.speakEnd ? leg.line : -1;
}

/** 0 between lines, 1 while a line is spoken, with a short ease at each end. */
export function speakLevel(schedule: IntroSchedule, elapsed: number): number {
  const leg = schedule.legs[legIndexAt(schedule, elapsed)];
  if (leg === undefined || leg.line < 0) return 0;
  if (!(elapsed > leg.speakStart && elapsed < leg.speakEnd)) return 0;
  const rise = smoothstep((elapsed - leg.speakStart) / TIGHTEN_SECONDS);
  const fall = 1 - smoothstep((elapsed - (leg.speakEnd - LOOSEN_SECONDS)) / LOOSEN_SECONDS);
  return Math.min(rise, fall);
}

/** 0 at the start, 1 once gathered, back to 0 over the last seconds as the camera reaches the player, and 0 after the end. */
export function presenceAt(schedule: IntroSchedule, elapsed: number): number {
  if (!(elapsed > 0) || elapsed >= schedule.total) return 0;
  const gather = smoothstep(elapsed / GATHER_SECONDS);
  const leave = 1 - smoothstep((elapsed - (schedule.total - LEAVE_SECONDS)) / LEAVE_SECONDS);
  return Math.min(gather, leave);
}

function write(timeline: IntroTimeline): void {
  const { elapsed, progress, effects, schedule } = timeline;
  progress.leg = legIndexAt(schedule, elapsed);
  progress.line = lineAt(schedule, elapsed);
  progress.speak = speakLevel(schedule, elapsed);
  progress.presence = presenceAt(schedule, elapsed);
  effects.done = elapsed >= timeline.duration;
}

export function createIntroTimeline(): IntroTimeline {
  const seconds: Array<number | undefined> = INTRO_LINES.map(() => undefined);
  const schedule = buildSchedule(seconds);
  const timeline: IntroTimeline = {
    elapsed: 0,
    duration: schedule.total,
    schedule,
    seconds,
    waitingFor: -1,
    progress: { leg: 0, line: -1, speak: 0, presence: 0 },
    effects: { done: false },
  };
  write(timeline);
  return timeline;
}

/** Seconds at which line `index` starts. */
export function speakStartOf(timeline: IntroTimeline, index: number): number {
  const leg = timeline.schedule.legs[index];
  return leg === undefined ? Number.POSITIVE_INFINITY : leg.speakStart;
}

/**
 * Sets the length of a line from its voice file (`reported`, any number: a bad one gives the text
 * estimate). Returns true when the schedule changed. A line that has already started keeps the length it
 * started with, so the schedule never moves under the time already spent.
 */
export function setLineSeconds(timeline: IntroTimeline, index: number, reported: number): boolean {
  const entry = INTRO_LINES[index];
  if (entry === undefined || timeline.seconds[index] !== undefined) return false;
  if (timeline.elapsed > speakStartOf(timeline, index)) return false;
  timeline.seconds[index] = usableSeconds(reported, entry.text);
  timeline.schedule = buildSchedule(timeline.seconds);
  timeline.duration = timeline.schedule.total;
  write(timeline);
  return true;
}

/** Seconds at which the timeline must stop until a length is known: the start of the first line whose length is not, or infinity. */
function holdPoint(timeline: IntroTimeline): number {
  for (let index = 0; index < INTRO_LINES.length; index += 1) {
    if (timeline.seconds[index] === undefined) {
      const start = speakStartOf(timeline, index);
      if (start >= timeline.elapsed) return start;
    }
  }
  return Number.POSITIVE_INFINITY;
}

/** Index of the first line whose length is not known and whose start is at or after the time spent, or -1. */
function firstUnknown(timeline: IntroTimeline): number {
  for (let index = 0; index < INTRO_LINES.length; index += 1) {
    if (timeline.seconds[index] === undefined && speakStartOf(timeline, index) >= timeline.elapsed) return index;
  }
  return -1;
}

/** Advances by one frame step and returns the timeline. Waits at the start of a line whose length is unknown. Allocates nothing. */
export function tickIntro(timeline: IntroTimeline, dt: number): IntroTimeline {
  const limit = holdPoint(timeline);
  const next = Math.min(timeline.duration, timeline.elapsed + clampDelta(dt));
  timeline.elapsed = Math.min(next, limit);
  timeline.waitingFor = timeline.elapsed >= limit && timeline.elapsed < timeline.duration ? firstUnknown(timeline) : -1;
  write(timeline);
  return timeline;
}

/** Jumps to the end from any time: the camera is back at the player, no line is spoken, the guardian is gone. */
export function skipIntro(timeline: IntroTimeline): IntroTimeline {
  timeline.elapsed = timeline.duration;
  timeline.waitingFor = -1;
  write(timeline);
  return timeline;
}
