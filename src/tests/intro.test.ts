/// <reference types="vite/client" />
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_POSE_PITCH, createCameraPose } from '../cinematics/cameraPose';
import type { CameraPose } from '../cinematics/cameraPose';
import {
  BOB,
  BREATH_IDLE,
  BREATH_SPEAKING,
  GUARDIAN_COUNT,
  GUARDIAN_INNER,
  GUARDIAN_REACH,
  MAX_TRAIL,
  ORBIT_STRIDE,
  ORB_RADIUS,
  createGuardianBuffers,
  glowIntensity,
  orbBreath,
  writeGuardian,
} from '../cinematics/intro/guardianParticles';
import type { AnchorSampler } from '../cinematics/intro/guardianParticles';
import { GUARDIAN_DRIFT, INTRO_ARC_HEIGHT, writeGuardianAnchor, writeGuardianDrift, writeIntroCamera } from '../cinematics/intro/introCamera';
import type { IntroAnchors, IntroPoses } from '../cinematics/intro/introCamera';
import {
  ESTIMATED_SCHEDULE,
  INTRO_LINES,
  LINE_GAP_SECONDS,
  MAX_LINE_SECONDS,
  MIN_LINE_SECONDS,
  SPEAK_SHARE,
  buildSchedule,
  fallbackSeconds,
  isIntroSkipKey,
  usableSeconds,
  voiceUrl,
} from '../cinematics/intro/introScript';
import type { IntroPlace, IntroSchedule } from '../cinematics/intro/introScript';
import {
  MAX_FRAME_DELTA,
  createIntroTimeline,
  legIndexAt,
  lineAt,
  presenceAt,
  setLineSeconds,
  skipIntro,
  speakLevel,
  tickIntro,
} from '../cinematics/intro/introTimeline';
import type { IntroTimeline } from '../cinematics/intro/introTimeline';
import type { Point3 } from '../cinematics/lookAtSlot';
import { hueOf, isAmberHue } from '../ui/theme/colorMath';
import { TOKENS } from '../ui/theme/tokens';

const anyNumber = fc.oneof(
  fc.double(),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0, 1e300, -1e300),
);
/** What a voice file might report: a real length, or anything a broken file could give. */
const reportedArb = fc.oneof(fc.double({ min: 1, max: 12, noNaN: true }), anyNumber, fc.constant(undefined));
const secondsArb = fc.array(reportedArb, { minLength: 0, maxLength: 9 });
const PLACES: IntroPlace[] = ['gate', 'tombs', 'lectern', 'risen'];

function poseAt(x: number, z: number, yaw: number): CameraPose {
  return { x, y: 1.7, z, yaw, pitch: 0.1 };
}

/** A fixed layout shaped like the real one, so the camera tests need no scene. */
const POSES: IntroPoses = {
  gate: poseAt(0, 28.5, 0),
  tombs: poseAt(0, 17, 0),
  lectern: poseAt(2, -10, 0.13),
  risen: poseAt(-2.3, -10, -0.1),
};
const ANCHORS: IntroAnchors = {
  gate: { x: 1, y: 2, z: 25 },
  tombs: { x: 0, y: 2, z: 13 },
  lectern: { x: 1, y: 2, z: -12 },
  risen: { x: -1, y: 2, z: -12 },
};
const START: Point3 = { x: 0, y: 1.8, z: 28.6 };
const PLAYER: CameraPose = { x: 0, y: 1.7, z: 31, yaw: 0, pitch: 0 };

/** A timeline whose voice files have all reported the given lengths (3 seconds each by default). */
function knownTimeline(seconds: number[] = INTRO_LINES.map(() => 3)): IntroTimeline {
  const timeline = createIntroTimeline();
  seconds.forEach((value, index) => setLineSeconds(timeline, index, value));
  return timeline;
}

/** Plays a timeline to its end in 0.1 second steps. */
function playOut(timeline: IntroTimeline): void {
  for (let step = 0; step < 4000 && !timeline.effects.done; step += 1) tickIntro(timeline, 0.1);
}

describe('intro script', () => {
  it('has the seven recorded lines, word for word, with their ellipses', () => {
    expect(INTRO_LINES.map((line) => line.text)).toEqual([
      'Ah… another soul wanders into my grounds.',
      'Tell me… what have you come to bury?',
      'For every unfinished thought, there is a grave here.',
      'Every forgotten dream, a name carved in stone.',
      'Take the quill. Speak its name… and I shall give it rest.',
      'But remember… nothing buried here is truly lost.',
      'When you are ready to bring one back… call upon me.',
    ]);
    expect(new Set(INTRO_LINES.map((line) => line.id)).size).toBe(7);
  });

  it('places the lines at the gate, the tombs, the hut and lectern, and the book of the risen, the last one on the way back to the player', () => {
    expect(INTRO_LINES.map((line) => line.place)).toEqual(['gate', 'gate', 'tombs', 'tombs', 'lectern', 'risen', 'player']);
    for (const line of INTRO_LINES) expect([...PLACES, 'player']).toContain(line.place);
  });

  it('points each line at its own voice file, and every file is there', () => {
    expect(INTRO_LINES.map((_, index) => voiceUrl(index))).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((number) => `/audio/voice/guardian_0${number}.mp3`),
    );
    const files = readdirSync(join(__dirname, '..', '..', 'public', 'audio', 'voice'), { withFileTypes: true }).map((entry) => entry.name);
    INTRO_LINES.forEach((_, index) => expect(files).toContain(voiceUrl(index).split('/').pop()));
  });

  it('Feature: guardian-voice, Property 1: the text estimate is a usable length and grows with the text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), fc.string({ maxLength: 40 }), (text, extra) => {
        const seconds = fallbackSeconds(text);
        expect(Number.isFinite(seconds)).toBe(true);
        expect(seconds).toBeGreaterThanOrEqual(MIN_LINE_SECONDS);
        expect(seconds).toBeLessThanOrEqual(MAX_LINE_SECONDS);
        expect(fallbackSeconds(text + extra)).toBeGreaterThanOrEqual(seconds);
      }),
      { numRuns: 200 },
    );
    for (const line of INTRO_LINES) {
      expect(fallbackSeconds(line.text)).toBeGreaterThan(2);
      expect(fallbackSeconds(line.text)).toBeLessThan(8);
    }
  });

  it('Feature: guardian-voice, Property 2: a reported length is kept when usable and replaced by the text estimate when not', () => {
    fc.assert(
      fc.property(anyNumber, fc.string({ maxLength: 80 }), (reported, text) => {
        const used = usableSeconds(reported, text);
        expect(Number.isFinite(used)).toBe(true);
        expect(used).toBeGreaterThanOrEqual(MIN_LINE_SECONDS);
        expect(used).toBeLessThanOrEqual(MAX_LINE_SECONDS);
        if (Number.isFinite(reported) && reported >= MIN_LINE_SECONDS && reported <= MAX_LINE_SECONDS) expect(used).toBe(reported);
        else expect(used).toBe(fallbackSeconds(text));
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: guardian-voice, Property 3: the schedule is contiguous, ends at the player and follows the reported lengths', () => {
    fc.assert(
      fc.property(secondsArb, (seconds) => {
        const schedule = buildSchedule(seconds);
        expect(schedule.legs).toHaveLength(INTRO_LINES.length);
        expect(schedule.legs[0]?.from).toBe('player');
        expect(schedule.legs[0]?.travelStart).toBe(0);
        schedule.legs.forEach((leg, index) => {
          // The line starts on the way, never before the travel and never after the camera has arrived.
          expect(leg.travelStart).toBeLessThanOrEqual(leg.travelEnd);
          expect(leg.speakStart).toBeGreaterThanOrEqual(leg.travelStart);
          expect(leg.speakStart).toBeLessThanOrEqual(leg.travelEnd);
          expect(leg.speakStart).toBeLessThanOrEqual(leg.speakEnd);
          // The leg is over once the camera is there and the line has ended plus the pause.
          expect(leg.end).toBeGreaterThanOrEqual(leg.travelEnd);
          expect(leg.end).toBeGreaterThanOrEqual(leg.speakEnd + LINE_GAP_SECONDS - 1e-9);
          if (index > 0) {
            expect(leg.travelStart).toBe(schedule.legs[index - 1]?.end);
            expect(leg.from).toBe(schedule.legs[index - 1]?.to);
          }
          const entry = INTRO_LINES[index];
          if (entry !== undefined) {
            expect(leg.speakEnd - leg.speakStart).toBeCloseTo(usableSeconds(seconds[index] ?? Number.NaN, entry.text), 9);
            expect(leg.line).toBe(index);
          }
        });
        const last = schedule.legs[schedule.legs.length - 1];
        expect(last?.to).toBe('player');
        expect(last?.end).toBe(schedule.total);
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: guardian-voice, Property 3b: a line starts while the guardian is still on its way, so the dead time is short', () => {
    ESTIMATED_SCHEDULE.legs.forEach((leg, index) => {
      const entry = INTRO_LINES[index];
      if (entry === undefined) throw new Error('missing line');
      const travel = leg.travelEnd - leg.travelStart;
      if (travel > 0) {
        expect(leg.speakStart).toBeLessThan(leg.travelEnd);
        expect(leg.speakStart - leg.travelStart).toBeCloseTo(travel * (entry.speakShare ?? SPEAK_SHARE), 9);
      } else {
        expect(leg.speakStart).toBe(leg.travelStart);
      }
    });
    // The last line is spoken as the camera leaves the book and goes back to the player.
    const last = ESTIMATED_SCHEDULE.legs[ESTIMATED_SCHEDULE.legs.length - 1];
    expect(last?.from).toBe('risen');
    expect(last?.to).toBe('player');
    expect((last?.speakStart ?? 0) - (last?.travelStart ?? 0)).toBeLessThan(1);
    expect(last?.speakEnd ?? 0).toBeLessThan(last?.end ?? 0);
    // Silence is now the pause after each line and the first part of each move. Before, it was every full move
    // (2.6 + 3.4 + 5.5 + 2.4 seconds), a silent return of 6 seconds and the pauses: about 24 seconds.
    const speaking = ESTIMATED_SCHEDULE.legs.reduce((sum, leg) => sum + (leg.speakEnd - leg.speakStart), 0);
    const silent = ESTIMATED_SCHEDULE.total - speaking;
    expect(silent).toBeLessThan(15);
    // And the first sound comes soon after the start.
    expect(ESTIMATED_SCHEDULE.legs[0]?.speakStart ?? 99).toBeLessThan(2);
  });
  it('starts every line after the first as soon as its move starts, with only a breath between lines', () => {
    ESTIMATED_SCHEDULE.legs.forEach((leg, index) => {
      if (index === 0) return;
      expect(leg.speakStart).toBe(leg.travelStart);
    });
    expect(LINE_GAP_SECONDS).toBeLessThanOrEqual(0.3);
  });

  it('Feature: guardian-intro, the guardian floats: finite, bounded, still before it gathers and after it goes', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: false }), fc.double({ noNaN: false }), (elapsed, amount) => {
        const out = writeGuardianDrift(elapsed, amount, { x: 1, y: 2, z: 3 });
        expect(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)).toBe(true);
        expect(Math.abs(out.x - 1)).toBeLessThanOrEqual(GUARDIAN_DRIFT.sway * 1.35 + 1e-9);
        expect(Math.abs(out.y - 2)).toBeLessThanOrEqual(GUARDIAN_DRIFT.bob * 1.3 + 1e-9);
        expect(Math.abs(out.z - 3)).toBeLessThanOrEqual(GUARDIAN_DRIFT.sway * 0.8 + 1e-9);
      }),
      { numRuns: 300 },
    );
    expect(writeGuardianDrift(3.7, 0, { x: 1, y: 2, z: 3 })).toEqual({ x: 1, y: 2, z: 3 });
    // It moves while it speaks: two moments a second apart are not at the same height.
    const a = writeGuardianDrift(5, 1, { x: 0, y: 0, z: 0 });
    const b = writeGuardianDrift(6, 1, { x: 0, y: 0, z: 0 });
    expect(Math.abs(a.y - b.y)).toBeGreaterThan(0.01);
  });

  it('uses the text estimate for every line when no length is known, and keeps the camera still between two lines at one place', () => {
    expect(buildSchedule([])).toEqual(ESTIMATED_SCHEDULE);
    expect(buildSchedule(INTRO_LINES.map(() => Number.NaN))).toEqual(ESTIMATED_SCHEDULE);
    ESTIMATED_SCHEDULE.legs.forEach((leg) => {
      if (leg.line >= 0 && leg.from === leg.to) expect(leg.speakStart).toBe(leg.travelStart);
    });
  });

  it('starts the next line after the current one ends plus a short pause', () => {
    const schedule = buildSchedule([3.1, 2.4, 4, 3, 5, 3, 3]);
    for (let index = 1; index < INTRO_LINES.length; index += 1) {
      const before = schedule.legs[index - 1];
      const leg = schedule.legs[index];
      if (before === undefined || leg === undefined) throw new Error('missing leg');
      expect(leg.speakStart).toBeGreaterThanOrEqual(before.speakEnd + LINE_GAP_SECONDS - 1e-9);
    }
  });

  it('skips on Escape, Enter and Space only', () => {
    for (const key of ['Escape', 'Enter', ' ']) expect(isIntroSkipKey(key)).toBe(true);
    for (const key of ['e', 'w', 'Tab', 'm']) expect(isIntroSkipKey(key)).toBe(false);
  });
});

describe('intro timeline', () => {
  const timeArb = (schedule: IntroSchedule) =>
    fc.oneof(fc.double({ min: -5, max: schedule.total + 5, noNaN: true }), anyNumber);

  it('Feature: guardian-intro, Property 1: every time maps to a valid leg, line and level', () => {
    fc.assert(
      fc.property(secondsArb, fc.double({ min: 0, max: 1, noNaN: true }), (seconds, share) => {
        const schedule = buildSchedule(seconds);
        const elapsed = share * (schedule.total + 8) - 4;
        const leg = legIndexAt(schedule, elapsed);
        expect(leg).toBeGreaterThanOrEqual(0);
        expect(leg).toBeLessThan(schedule.legs.length);
        const line = lineAt(schedule, elapsed);
        expect(line).toBeGreaterThanOrEqual(-1);
        expect(line).toBeLessThan(INTRO_LINES.length);
        for (const value of [speakLevel(schedule, elapsed), presenceAt(schedule, elapsed)]) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
        if (line < 0) expect(speakLevel(schedule, elapsed)).toBe(0);
      }),
      { numRuns: 300 },
    );
    fc.assert(
      fc.property(timeArb(ESTIMATED_SCHEDULE), (elapsed) => {
        expect(legIndexAt(ESTIMATED_SCHEDULE, elapsed)).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(speakLevel(ESTIMATED_SCHEDULE, elapsed))).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('speaks each line once, fully lit in its middle and dim in the pause after it', () => {
    const schedule = buildSchedule([3.1, 2.4, 4, 3, 5, 3, 3.3]);
    INTRO_LINES.forEach((_, index) => {
      const leg = schedule.legs[index];
      if (leg === undefined) throw new Error('missing leg');
      const middle = (leg.speakStart + leg.speakEnd) / 2;
      expect(lineAt(schedule, middle)).toBe(index);
      expect(speakLevel(schedule, middle)).toBe(1);
      expect(speakLevel(schedule, leg.speakStart)).toBe(0);
      const pause = leg.speakEnd + LINE_GAP_SECONDS / 2;
      expect(lineAt(schedule, pause)).toBe(-1);
      expect(speakLevel(schedule, pause)).toBe(0);
    });
  });

  it('gathers the guardian at the start and lets it go at the end', () => {
    expect(presenceAt(ESTIMATED_SCHEDULE, 0)).toBe(0);
    expect(presenceAt(ESTIMATED_SCHEDULE, ESTIMATED_SCHEDULE.total)).toBe(0);
    expect(presenceAt(ESTIMATED_SCHEDULE, ESTIMATED_SCHEDULE.total / 2)).toBe(1);
  });

  it('waits at the start of a line whose length is unknown, and goes on as soon as it is set', () => {
    const timeline = createIntroTimeline();
    for (let step = 0; step < 300; step += 1) tickIntro(timeline, 0.1);
    const firstStart = timeline.schedule.legs[0]?.speakStart ?? Number.NaN;
    expect(timeline.elapsed).toBe(firstStart);
    expect(timeline.waitingFor).toBe(0);
    expect(timeline.progress.line).toBe(-1);
    expect(timeline.effects.done).toBe(false);
    expect(setLineSeconds(timeline, 0, 3.2)).toBe(true);
    tickIntro(timeline, 0.1);
    expect(timeline.elapsed).toBeGreaterThan(firstStart);
    expect(timeline.progress.line).toBe(0);
    expect(timeline.waitingFor).toBe(-1);
  });

  it('Feature: guardian-voice, Property 4: a length that is missing or bad falls back to the text estimate and the intro goes on', () => {
    fc.assert(
      fc.property(fc.array(anyNumber, { minLength: 7, maxLength: 7 }), (reported) => {
        const timeline = knownTimeline(reported);
        playOut(timeline);
        expect(timeline.effects.done).toBe(true);
        timeline.seconds.forEach((value, index) => {
          expect(value).toBe(usableSeconds(reported[index] ?? Number.NaN, INTRO_LINES[index]?.text ?? ''));
        });
      }),
      { numRuns: 60 },
    );
  });

  it('keeps the length a line started with, and changes nothing behind the time already spent', () => {
    const timeline = knownTimeline();
    tickIntro(timeline, 0.1);
    const before = timeline.schedule;
    expect(setLineSeconds(timeline, 0, 9)).toBe(false);
    expect(timeline.schedule).toBe(before);
    const late = createIntroTimeline();
    skipIntro(late);
    expect(setLineSeconds(late, 2, 5)).toBe(false);
  });

  it('Feature: guardian-intro, Property 2: ticking never goes backward, never passes the end and ends done', () => {
    fc.assert(
      fc.property(fc.array(anyNumber, { maxLength: 80 }), (steps) => {
        const timeline = knownTimeline();
        let previous = 0;
        for (const dt of steps) {
          tickIntro(timeline, dt);
          expect(timeline.elapsed).toBeGreaterThanOrEqual(previous);
          expect(timeline.elapsed).toBeLessThanOrEqual(timeline.duration);
          expect(timeline.elapsed - previous).toBeLessThanOrEqual(MAX_FRAME_DELTA + 1e-9);
          previous = timeline.elapsed;
        }
        expect(timeline.effects.done).toBe(timeline.elapsed >= timeline.duration);
      }),
      { numRuns: 150 },
    );
  });

  it('Feature: guardian-intro, Property 3: a skip from any time and any state ends in a usable state', () => {
    fc.assert(
      fc.property(secondsArb, fc.integer({ min: 0, max: 700 }), (seconds, steps) => {
        const timeline = createIntroTimeline();
        seconds.forEach((value, index) => {
          if (value !== undefined) setLineSeconds(timeline, index, value);
        });
        for (let step = 0; step < steps; step += 1) tickIntro(timeline, 0.1);
        skipIntro(timeline);
        expect(timeline.effects.done).toBe(true);
        expect(timeline.elapsed).toBe(timeline.duration);
        expect(timeline.waitingFor).toBe(-1);
        expect(timeline.progress.line).toBe(-1);
        expect(timeline.progress.speak).toBe(0);
        expect(timeline.progress.presence).toBe(0);
        // The camera is back at the player's pose, exactly.
        const out = createCameraPose();
        writeIntroCamera(timeline.schedule, timeline.elapsed, PLAYER, POSES, out);
        expect(out).toEqual(PLAYER);
        // A skip is final: more ticks and a second skip change nothing.
        tickIntro(timeline, 1);
        skipIntro(timeline);
        expect(timeline.elapsed).toBe(timeline.duration);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: guardian-intro, Property 4: a tick-by-tick run and a skip meet in the same final state', () => {
    const played = knownTimeline();
    playOut(played);
    const skipped = knownTimeline();
    skipIntro(skipped);
    expect(played.effects.done).toBe(true);
    expect(played.progress).toEqual(skipped.progress);
    expect(played.elapsed).toBe(skipped.elapsed);
  });

  it('Feature: guardian-voice, Property 5: the order of the reports does not change the timeline', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 1, max: 9, noNaN: true }), { minLength: 7, maxLength: 7 }), fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 7 }), (seconds, order) => {
        const inOrder = knownTimeline(seconds);
        const shuffled = createIntroTimeline();
        for (const index of order) setLineSeconds(shuffled, index, seconds[index] ?? 3);
        expect(shuffled.schedule).toEqual(inOrder.schedule);
        expect(shuffled.duration).toBe(inOrder.duration);
      }),
      { numRuns: 60 },
    );
  });
});

describe('intro camera', () => {
  const out = createCameraPose();
  const schedule = ESTIMATED_SCHEDULE;
  const timeArb = fc.oneof(fc.double({ min: -5, max: schedule.total + 5, noNaN: true }), anyNumber);

  it('is exactly the player pose at the start and at the end', () => {
    expect(writeIntroCamera(schedule, 0, PLAYER, POSES, out)).toEqual(PLAYER);
    expect(writeIntroCamera(schedule, schedule.total, PLAYER, POSES, out)).toEqual(PLAYER);
    expect(writeIntroCamera(schedule, Number.NaN, PLAYER, POSES, out)).toEqual(PLAYER);
  });

  it('is at its place when the leg ends, and on the way while the line starts', () => {
    INTRO_LINES.forEach((line, index) => {
      const leg = schedule.legs[index];
      if (leg === undefined) throw new Error('missing leg');
      // At the end of a leg the next one starts from the same pose.
      writeIntroCamera(schedule, leg.end, PLAYER, POSES, out);
      expect(out).toEqual(line.place === 'player' ? PLAYER : POSES[line.place]);
      if (leg.travelEnd > leg.travelStart) {
        writeIntroCamera(schedule, leg.speakStart + 0.001, PLAYER, POSES, out);
        const target = line.place === 'player' ? PLAYER : POSES[line.place];
        expect(out).not.toEqual(target);
      }
    });
  });

  it('Feature: guardian-intro, Property 5: the camera is finite with the pitch in bounds for any time and any pose', () => {
    const rawPose: fc.Arbitrary<CameraPose> = fc.record({ x: anyNumber, y: anyNumber, z: anyNumber, yaw: anyNumber, pitch: anyNumber });
    fc.assert(
      fc.property(timeArb, rawPose, (elapsed, player) => {
        const result = writeIntroCamera(schedule, elapsed, player, POSES, createCameraPose());
        for (const value of [result.x, result.y, result.z, result.yaw, result.pitch]) expect(Number.isFinite(value)).toBe(true);
        expect(Math.abs(result.pitch)).toBeLessThanOrEqual(MAX_POSE_PITCH + 1e-12);
      }),
      { numRuns: 300 },
    );
  });

  it('Feature: guardian-intro, Property 6: the camera never jumps between two close times', () => {
    // The fastest leg bounds the speed: smoothstep slope 1.5, plus the arc.
    let limit = 0;
    for (const leg of schedule.legs) {
      const span = leg.travelEnd - leg.travelStart;
      if (!(span > 0)) continue;
      const from = leg.from === 'player' ? PLAYER : POSES[leg.from];
      const to = leg.to === 'player' ? PLAYER : POSES[leg.to];
      const distance = Math.hypot(to.x - from.x, to.z - from.z);
      limit = Math.max(limit, (1.5 * distance + 4 * INTRO_ARC_HEIGHT * 1.5) / span);
    }
    fc.assert(
      fc.property(fc.double({ min: 0, max: schedule.total, noNaN: true }), fc.double({ min: 0, max: 0.1, noNaN: true }), (t, dt) => {
        const a = writeIntroCamera(schedule, t, PLAYER, POSES, createCameraPose());
        const b = writeIntroCamera(schedule, t + dt, PLAYER, POSES, createCameraPose());
        const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        expect(step).toBeLessThanOrEqual(limit * dt + 1e-6);
      }),
      { numRuns: 300 },
    );
  });

  it('keeps the guardian finite, at the start anchor at both ends and beside each place', () => {
    const point: Point3 = { x: 0, y: 0, z: 0 };
    expect(writeGuardianAnchor(schedule, 0, START, ANCHORS, point)).toEqual(START);
    expect(writeGuardianAnchor(schedule, schedule.total, START, ANCHORS, point)).toEqual(START);
    INTRO_LINES.forEach((line, index) => {
      const leg = schedule.legs[index];
      if (leg === undefined) throw new Error('missing leg');
      expect(writeGuardianAnchor(schedule, leg.end - 0.001, START, ANCHORS, point)).toEqual(line.place === 'player' ? START : ANCHORS[line.place]);
    });
    fc.assert(
      fc.property(timeArb, (elapsed) => {
        const result = writeGuardianAnchor(schedule, elapsed, START, ANCHORS, { x: 0, y: 0, z: 0 });
        for (const value of [result.x, result.y, result.z]) expect(Number.isFinite(value)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});

describe('guardian orb', () => {
  const center: Point3 = { x: 2, y: 1.8, z: -3 };
  const view: Point3 = { x: 0, y: 0, z: 1 };
  /** A guardian that stays where it is. */
  const still: AnchorSampler = (_time, out) => {
    out.x = center.x;
    out.y = center.y;
    out.z = center.z;
    return out;
  };
  /** The guardian of the real intro, on the fixed test layout. */
  const travelling: AnchorSampler = (time, out) => writeGuardianAnchor(ESTIMATED_SCHEDULE, time, START, ANCHORS, out);

  function sum(values: Float32Array): number {
    let total = 0;
    for (const value of values) total += value;
    return total;
  }

  /** Positions of an orb written at `time` around `follow`. */
  function positionsAt(count: number, time: number, follow: AnchorSampler): Float32Array {
    const buffers = createGuardianBuffers(count);
    writeGuardian(buffers, time, follow, 1, 1, view);
    return buffers.positions;
  }

  /** The unit direction of particle `index` from the center, from its written position. */
  function directionOf(positions: Float32Array, index: number, around: Point3): [number, number, number] {
    const x = (positions[index * 3] as number) - around.x;
    const y = (positions[index * 3 + 1] as number) - around.y;
    const z = (positions[index * 3 + 2] as number) - around.z;
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
  }

  it('preallocates a tiny shell per quality, smallest at Low', () => {
    expect(GUARDIAN_COUNT.low).toBeLessThan(GUARDIAN_COUNT.medium);
    expect(GUARDIAN_COUNT.medium).toBeLessThan(GUARDIAN_COUNT.high);
    expect(ORB_RADIUS).toBeLessThanOrEqual(0.25);
    const buffers = createGuardianBuffers(GUARDIAN_COUNT.low);
    expect(buffers.positions).toHaveLength(GUARDIAN_COUNT.low * 3);
    expect(buffers.colors).toHaveLength(GUARDIAN_COUNT.low * 3);
    expect(buffers.orbits).toHaveLength(GUARDIAN_COUNT.low * ORBIT_STRIDE);
    expect(buffers.lag).toHaveLength(GUARDIAN_COUNT.low);
  });

  it('is the same orb for the same count and the same time', () => {
    const a = createGuardianBuffers(300);
    const b = createGuardianBuffers(300);
    writeGuardian(a, 3.3, travelling, 0.4, 1, view);
    writeGuardian(b, 3.3, travelling, 0.4, 1, view);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.colors)).toEqual(Array.from(b.colors));
  });

  it('writes into the same arrays every call and allocates no new buffer', () => {
    const buffers = createGuardianBuffers(100);
    const { positions, colors, trail } = buffers;
    writeGuardian(buffers, 1, travelling, 0.5, 1, view);
    writeGuardian(buffers, 2, travelling, 0.5, 1, view);
    expect(buffers.positions).toBe(positions);
    expect(buffers.colors).toBe(colors);
    expect(buffers.trail).toBe(trail);
  });

  it('Feature: guardian-intro, Property 7: every particle is a finite point on the shell for any input', () => {
    const buffers = createGuardianBuffers(GUARDIAN_COUNT.medium);
    fc.assert(
      fc.property(anyNumber, anyNumber, anyNumber, anyNumber, anyNumber, (time, speak, presence, vx, vz) => {
        writeGuardian(buffers, time, still, speak, presence, { x: vx, y: 0, z: vz });
        for (let index = 0; index < buffers.count; index += 1) {
          const dx = (buffers.positions[index * 3] as number) - center.x;
          const dy = (buffers.positions[index * 3 + 1] as number) - center.y;
          const dz = (buffers.positions[index * 3 + 2] as number) - center.z;
          const distance = Math.hypot(dx, dy, dz);
          expect(Number.isFinite(distance)).toBe(true);
          expect(distance).toBeLessThanOrEqual(GUARDIAN_REACH + 1e-4);
          expect(distance).toBeGreaterThanOrEqual(GUARDIAN_INNER - 1e-4);
        }
        for (const value of buffers.colors) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: 80 },
    );
  });

  it('Feature: guardian-intro, Property 8: speaking brightens the orb and deepens its breath, at any time', () => {
    const buffers = createGuardianBuffers(400);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 120, noNaN: true }), (time) => {
        writeGuardian(buffers, time, still, 0, 1, view);
        const idle = sum(buffers.colors);
        writeGuardian(buffers, time, still, 1, 1, view);
        const speaking = sum(buffers.colors);
        expect(speaking).toBeGreaterThan(idle);
        expect(glowIntensity(time, 1, 1)).toBeGreaterThan(glowIntensity(time, 0, 1));
        expect(Math.abs(orbBreath(time, 1) - 1)).toBeLessThanOrEqual(BREATH_SPEAKING + 1e-12);
        expect(Math.abs(orbBreath(time, 0) - 1)).toBeLessThanOrEqual(BREATH_IDLE + 1e-12);
      }),
      { numRuns: 80 },
    );
  });

  it('never stands still, but moves slowly', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0.05, max: 2, noNaN: true }), (time, step) => {
        const buffers = createGuardianBuffers(100);
        writeGuardian(buffers, time, still, 1, 1, view);
        const before = { positions: buffers.positions.slice(), colors: buffers.colors.slice() };
        writeGuardian(buffers, time + step, still, 1, 1, view);
        expect(Array.from(buffers.positions)).not.toEqual(Array.from(before.positions));
        expect(Array.from(buffers.colors)).not.toEqual(Array.from(before.colors));
        // No particle moves faster than 0.25 m/s (its wander, the breath, the shimmer and the bob).
        let farthest = 0;
        for (let index = 0; index < buffers.count; index += 1) {
          farthest = Math.max(
            farthest,
            Math.hypot(
              (buffers.positions[index * 3] as number) - (before.positions[index * 3] as number),
              (buffers.positions[index * 3 + 1] as number) - (before.positions[index * 3 + 1] as number),
              (buffers.positions[index * 3 + 2] as number) - (before.positions[index * 3 + 2] as number),
            ),
          );
        }
        expect(farthest).toBeLessThanOrEqual(0.25 * step + 1e-3);
      }),
      { numRuns: 60 },
    );
  });

  it('moves every particle its own way: the shell is not turning as one piece, yet keeps its shape', () => {
    const count = 600;
    const first = positionsAt(count, 1, still);
    const second = positionsAt(count, 4, still);
    // The whole orb bobs, so the direction of a particle is measured from the bobbing center.
    const around = (time: number): Point3 => ({ x: center.x, y: center.y + BOB * Math.sin(0.9 * time), z: center.z });
    let changed = 0;
    const pairs = 300;
    for (let pair = 0; pair < pairs; pair += 1) {
      const a = (pair * 7) % count;
      const b = (pair * 13 + 5) % count;
      if (a === b) continue;
      const before = directionOf(first, a, around(1));
      const beforeOther = directionOf(first, b, around(1));
      const after = directionOf(second, a, around(4));
      const afterOther = directionOf(second, b, around(4));
      const angleBefore = Math.acos(Math.max(-1, Math.min(1, before[0] * beforeOther[0] + before[1] * beforeOther[1] + before[2] * beforeOther[2])));
      const angleAfter = Math.acos(Math.max(-1, Math.min(1, after[0] * afterOther[0] + after[1] * afterOther[1] + after[2] * afterOther[2])));
      // A rigid turn would keep every angle between two particles; independent wandering does not.
      if (Math.abs(angleAfter - angleBefore) > 0.03) changed += 1;
    }
    expect(changed).toBeGreaterThan(pairs * 0.8);
    // And the shape is still a shell: every radius is inside the shell's band.
    for (let index = 0; index < count; index += 1) {
      const distance = Math.hypot(
        (second[index * 3] as number) - center.x,
        (second[index * 3 + 1] as number) - around(4).y,
        (second[index * 3 + 2] as number) - center.z,
      );
      expect(distance).toBeGreaterThanOrEqual(GUARDIAN_INNER - 1e-4);
      expect(distance).toBeLessThanOrEqual(GUARDIAN_REACH + 1e-4);
    }
  });

  it('glows brighter along the rim than in the middle of the disk', () => {
    const buffers = createGuardianBuffers(GUARDIAN_COUNT.low);
    // At time 0 the breath and the bob are at rest, so the written positions give the directions in use.
    writeGuardian(buffers, 0, still, 1, 1, view);
    let rim = 0;
    let rimCount = 0;
    let middle = 0;
    let middleCount = 0;
    for (let index = 0; index < buffers.count; index += 1) {
      const facing = Math.abs(directionOf(buffers.positions, index, center)[2]);
      const energy = (buffers.colors[index * 3] as number) + (buffers.colors[index * 3 + 1] as number) + (buffers.colors[index * 3 + 2] as number);
      if (facing < 0.2) {
        rim += energy;
        rimCount += 1;
      } else if (facing > 0.8) {
        middle += energy;
        middleCount += 1;
      }
    }
    expect(rimCount).toBeGreaterThan(50);
    expect(middleCount).toBeGreaterThan(50);
    expect(rim / rimCount).toBeGreaterThan(1.4 * (middle / middleCount));
  });

  describe('trailing while the guardian travels', () => {
    const leg = ESTIMATED_SCHEDULE.legs[2];
    if (leg === undefined) throw new Error('missing leg');
    const moving = leg.travelStart + 0.35 * (leg.travelEnd - leg.travelStart);
    const count = GUARDIAN_COUNT.low;

    /** The center the guardian has at `time`, as a constant sampler: the orb with no trail at all. */
    function untrailed(time: number): AnchorSampler {
      const at = writeGuardianAnchor(ESTIMATED_SCHEDULE, time, START, ANCHORS, { x: 0, y: 0, z: 0 });
      return (_t, out) => {
        out.x = at.x;
        out.y = at.y;
        out.z = at.z;
        return out;
      };
    }

    function distances(time: number): { shift: Float32Array; positions: Float32Array; plain: Float32Array } {
      const positions = positionsAt(count, time, travelling);
      const plain = positionsAt(count, time, untrailed(time));
      const shift = new Float32Array(count);
      for (let index = 0; index < count; index += 1) {
        shift[index] = Math.hypot(
          (positions[index * 3] as number) - (plain[index * 3] as number),
          (positions[index * 3 + 1] as number) - (plain[index * 3 + 1] as number),
          (positions[index * 3 + 2] as number) - (plain[index * 3 + 2] as number),
        );
      }
      return { shift, positions, plain };
    }

    it('lets some particles fall behind while it moves, along the way it came from', () => {
      const { shift, positions, plain } = distances(moving);
      const velocity = {
        x: writeGuardianAnchor(ESTIMATED_SCHEDULE, moving + 0.01, START, ANCHORS, { x: 0, y: 0, z: 0 }).x - writeGuardianAnchor(ESTIMATED_SCHEDULE, moving - 0.01, START, ANCHORS, { x: 0, y: 0, z: 0 }).x,
        y: 0,
        z: writeGuardianAnchor(ESTIMATED_SCHEDULE, moving + 0.01, START, ANCHORS, { x: 0, y: 0, z: 0 }).z - writeGuardianAnchor(ESTIMATED_SCHEDULE, moving - 0.01, START, ANCHORS, { x: 0, y: 0, z: 0 }).z,
      };
      let behind = 0;
      for (let index = 0; index < count; index += 1) {
        if ((shift[index] as number) <= 0.01) continue;
        behind += 1;
        const along =
          ((positions[index * 3] as number) - (plain[index * 3] as number)) * velocity.x +
          ((positions[index * 3 + 2] as number) - (plain[index * 3 + 2] as number)) * velocity.z;
        expect(along).toBeLessThan(0);
      }
      expect(behind).toBeGreaterThan(count * 0.4);
      expect(behind).toBeLessThan(count * 0.8);
    });

    it('Feature: guardian-intro, Property 9: a trailing particle is never farther than MAX_TRAIL from its place', () => {
      fc.assert(
        fc.property(fc.double({ min: -1, max: ESTIMATED_SCHEDULE.total + 1, noNaN: true }), (time) => {
          const { shift } = distances(time);
          for (const value of shift) {
            expect(Number.isFinite(value)).toBe(true);
            expect(value).toBeLessThanOrEqual(MAX_TRAIL + 1e-3);
          }
        }),
        { numRuns: 40 },
      );
    });

    it('Feature: guardian-intro, Property 10: every particle falls back into its exact place once the guardian has stopped', () => {
      ESTIMATED_SCHEDULE.legs.forEach((entry) => {
        const stopped = entry.end - 0.01;
        const { positions, plain } = distances(stopped);
        expect(Array.from(positions)).toEqual(Array.from(plain));
      });
      // At the very end, too.
      const { positions, plain } = distances(ESTIMATED_SCHEDULE.total);
      expect(Array.from(positions)).toEqual(Array.from(plain));
    });
  });

  it('draws nothing when absent and glows nowhere', () => {
    const buffers = createGuardianBuffers(100);
    writeGuardian(buffers, 5, still, 1, 0, view);
    expect(Array.from(buffers.colors).every((value) => value === 0)).toBe(true);
    expect(glowIntensity(5, 1, 0)).toBe(0);
  });

  it('is warm gold: amber hue, red leading green leading blue, never green-white and never black', () => {
    for (const hex of [TOKENS.guardian.core, TOKENS.guardian.glow]) {
      expect(hueOf(hex)).toBeGreaterThanOrEqual(35);
      expect(hueOf(hex)).toBeLessThanOrEqual(55);
    }
    expect(isAmberHue(TOKENS.guardian.glow)).toBe(true);
    // Gold is kept out of the UI colors, where amber is still forbidden.
    expect(Object.values(TOKENS.color)).not.toContain(TOKENS.guardian.glow);
    expect(Object.values(TOKENS.color)).not.toContain(TOKENS.guardian.core);
    const buffers = createGuardianBuffers(200);
    writeGuardian(buffers, 5, still, 1, 1, view);
    for (let index = 0; index < buffers.count; index += 1) {
      const r = buffers.colors[index * 3] as number;
      const g = buffers.colors[index * 3 + 1] as number;
      const b = buffers.colors[index * 3 + 2] as number;
      expect(r).toBeGreaterThanOrEqual(g);
      expect(g).toBeGreaterThan(b);
      expect(r).toBeGreaterThan(0.1);
    }
  });
});