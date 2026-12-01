/**
 * The guardian intro as data: the lines, where each is spoken, and the schedule they make. Pure: no
 * React, Three.js, DOM, store or timers, and no random source.
 *
 * The length of a line is the real length of its voice file. The schedule is a pure function of the
 * known lengths, so it is rebuilt when a length becomes known; a line without a known length uses a
 * length computed from its text. A line starts as the move that brings the camera to its place starts,
 * so the guardian speaks on the way and nothing waits for the camera to arrive. Every other
 * length is a constant; tune them on the target machine.
 */

/** Where the guardian stops. The lectern view shows the keeper's hut behind it. */
export type IntroPlace = 'gate' | 'tombs' | 'lectern' | 'risen';

/** The camera starts and ends at the player's own pose. */
export type IntroStop = IntroPlace | 'player';

export interface IntroLine {
  readonly id: string;
  /** Where the camera is when the line ends. The last line ends back at the player. */
  readonly place: IntroStop;
  /** Seconds the camera takes to reach this place from the previous stop. Unused when the place does not change. */
  readonly travelSeconds: number;
  /** Share of the travel that has passed when the line starts. Defaults to `SPEAK_SHARE`. */
  readonly speakShare?: number;
  /** The subtitle, exactly as recorded. */
  readonly text: string;
}

/** Seconds of quiet after a line, before the next travel starts: one breath, no dead air. */
export const LINE_GAP_SECONDS = 0.25;

/**
 * Share of a travel that has passed when its line starts. 0: the guardian speaks as soon as it leaves
 * for its next place, so the line covers the move instead of waiting for the arrival.
 */
export const SPEAK_SHARE = 0;

/** Seconds the guardian takes to gather at the start. */
export const GATHER_SECONDS = 1.2;

/** Seconds the guardian takes to fade at the very end, as the camera reaches the player. */
export const LEAVE_SECONDS = 2.5;

/** Seconds the orb takes to brighten at the start of a line, and to dim at its end. */
export const TIGHTEN_SECONDS = 0.5;
export const LOOSEN_SECONDS = 0.4;

/** Seconds the intro waits at the start of a line for its voice file to report a length, before it goes on silently. */
export const VOICE_WAIT_SECONDS = 1.5;

/** Shortest and longest length a line can take, in seconds. A bad or absurd file length is replaced by the text estimate. */
export const MIN_LINE_SECONDS = 1;
export const MAX_LINE_SECONDS = 30;

/** Speaking speed used when a voice file reports no length: seconds per character, plus a short lead. */
const SECONDS_PER_CHARACTER = 0.07;
const LEAD_SECONDS = 0.8;

/**
 * Seven lines: the gate, the tombs, the hut and lectern, and the book of the risen. The last is spoken
 * as the camera leaves the book and returns to the player.
 */
export const INTRO_LINES: readonly IntroLine[] = [
  // The first line waits a moment, so the guardian has gathered before it speaks.
  { id: 'gate-1', place: 'gate', travelSeconds: 2.6, speakShare: 0.3, text: 'Ah… another soul wanders into my grounds.' },
  { id: 'gate-2', place: 'gate', travelSeconds: 0, text: 'Tell me… what have you come to bury?' },
  { id: 'tombs-1', place: 'tombs', travelSeconds: 3.4, text: 'For every unfinished thought, there is a grave here.' },
  { id: 'tombs-2', place: 'tombs', travelSeconds: 0, text: 'Every forgotten dream, a name carved in stone.' },
  { id: 'lectern', place: 'lectern', travelSeconds: 4.2, text: 'Take the quill. Speak its name… and I shall give it rest.' },
  { id: 'risen-1', place: 'risen', travelSeconds: 2.4, text: 'But remember… nothing buried here is truly lost.' },
  { id: 'risen-2', place: 'player', travelSeconds: 6, text: 'When you are ready to bring one back… call upon me.' },
];

/** The URL of the voice file of line `index` (0 to 6): `guardian_01.mp3` to `guardian_07.mp3`. */
export function voiceUrl(index: number): string {
  return `/audio/voice/guardian_${String(index + 1).padStart(2, '0')}.mp3`;
}

/** A length for a line from its text alone: used when its voice file has no usable length. */
export function fallbackSeconds(text: string): number {
  return Math.min(MAX_LINE_SECONDS, Math.max(MIN_LINE_SECONDS, LEAD_SECONDS + text.length * SECONDS_PER_CHARACTER));
}

/** A length a voice file reported, or the text estimate when it is not a usable number. */
export function usableSeconds(reported: number, text: string): number {
  return Number.isFinite(reported) && reported >= MIN_LINE_SECONDS && reported <= MAX_LINE_SECONDS ? reported : fallbackSeconds(text);
}

/** One stretch of the schedule: the travel to a place and the line spoken on the way and there. */
export interface IntroLeg {
  readonly line: number;
  readonly from: IntroStop;
  readonly to: IntroStop;
  /** Seconds at which the travel starts. */
  readonly travelStart: number;
  /** Seconds at which the camera arrives. Equal to `travelStart` when the camera stays. */
  readonly travelEnd: number;
  /** Seconds at which the line starts: part-way through the travel, or at its start when the camera stays. */
  readonly speakStart: number;
  /** Seconds at which the line ends. */
  readonly speakEnd: number;
  /** Seconds at which the leg ends: the camera has arrived and the line has ended plus a quiet gap. */
  readonly end: number;
}

export interface IntroSchedule {
  /** One leg per line, in order. The last one ends back at the player. */
  readonly legs: readonly IntroLeg[];
  /** Length of the whole intro in seconds. */
  readonly total: number;
}

/**
 * The schedule for the given line lengths. A missing, bad or unusable length (`undefined`, NaN, out of
 * range) gives the text estimate for that line. Deterministic: the same lengths give the same schedule.
 * A line starts `speakShare` of the way through its travel, and the next leg starts once the camera has
 * arrived and the line has ended plus a short pause.
 */
export function buildSchedule(seconds: ReadonlyArray<number | undefined>): IntroSchedule {
  const legs: IntroLeg[] = [];
  let clock = 0;
  let from: IntroStop = 'player';
  INTRO_LINES.forEach((entry, index) => {
    const travel = from === entry.place ? 0 : entry.travelSeconds;
    const travelEnd = clock + travel;
    const speakStart = clock + travel * (entry.speakShare ?? SPEAK_SHARE);
    const speakEnd = speakStart + usableSeconds(seconds[index] ?? Number.NaN, entry.text);
    const end = Math.max(travelEnd, speakEnd + LINE_GAP_SECONDS);
    legs.push({ line: index, from, to: entry.place, travelStart: clock, travelEnd, speakStart, speakEnd, end });
    clock = end;
    from = entry.place;
  });
  return { legs, total: clock };
}

/** The schedule when no voice file has reported a length yet. */
export const ESTIMATED_SCHEDULE: IntroSchedule = buildSchedule([]);

/** Keys that skip the intro. */
export function isIntroSkipKey(key: string): boolean {
  return key === 'Escape' || key === 'Enter' || key === ' ' || key === 'Spacebar';
}
