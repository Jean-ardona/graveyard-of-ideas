import type { QualityLevel } from '../../domain/types';
import { atmosphereBudget, MAGIC_CAP } from '../../world/atmosphere/budget';
import { MAGIC_COLORS } from './magicColors';
import { STREAM_LOOK, SUMMON_TIMINGS } from './summonTimings';

/**
 * The rising streams of a page session (smoke or flame climbing along both side edges of the page, a plume
 * above the top, a few loose particles falling below), as pure math over preallocated typed arrays.
 * No React, Three.js, DOM, store or timers, and no random source: every particle depends on its index, its
 * life cycle and the session clock alone. Positions are pixels relative to the top-left corner of the page.
 */

const SEED_LIFE = 0;
const SEED_PHASE = 1;
const SEED_SIZE_CLASS = 2;
const SEED_SIZE_UNIT = 3;
const SEED_COLOR = 4;
const SEED_TURB_1 = 5;
const SEED_TURB_2 = 6;
const SEED_TURB_3 = 7;
const SEED_FREQUENCY = 8;
const SEED_WIND = 9;
const SEED_SWAY = 10;
const SEED_FIELDS = 11;

/** Salts of the per-cycle hashes (spawn data of one life of one particle). */
const CYCLE_SPAWN_A = 20;
const CYCLE_SPAWN_B = 21;
const CYCLE_HEIGHT = 22;
const CYCLE_EXTRA = 23;
const CYCLE_FAN = 24;

/** Largest page extent and clock used, so no product below can overflow. */
const MAX_EXTENT = 1e6;
const MAX_CLOCK = 1e6;
const TAU = Math.PI * 2;
/** The sway of the wind turns this many times per second of the clock. */
const SWAY_RATE = 0.8;
/** Size classes: dust, medium dots and soft points. */
const SIZE_CLASSES = 3;
/** Number of cells of the sprite sheet: one per color and size class. */
export const MAGIC_CELLS = MAGIC_COLORS.length * SIZE_CLASSES;

export const READING_LEVEL = STREAM_LOOK.readingLevel;
export const READING_SPEED = STREAM_LOOK.readingSpeed;
export const AURA_READING = STREAM_LOOK.auraReading;
export const INTERIOR_SHARE = STREAM_LOOK.interiorShare;
export const INTERIOR_ALPHA = STREAM_LOOK.interiorAlpha;
export const TEXT_INSET = STREAM_LOOK.textInset;

/** Smallest and largest particle size in pixels (the class sizes times the page scale range). */
export const MAGIC_SIZE_MIN = STREAM_LOOK.sizeDust.min * STREAM_LOOK.scaleMin;
export const MAGIC_SIZE_MAX = STREAM_LOOK.sizeSoft.max * STREAM_LOOK.scaleMax;

export type StreamPhase = 'intro' | 'reading' | 'outro';

export interface MagicBuffer {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  /** The sprite cell: `colorIndex * 3 + sizeClass`. Fixed by the index. */
  readonly variant: Uint8Array;
  /** `SEED_FIELDS` deterministic unit values per particle. */
  readonly seeds: Float64Array;
}

export interface MagicBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** What the session asks of the streams at one moment. All fields are written by `streamState`. */
export interface StreamState {
  /** Share of the pool that flows, in [0, 1]. */
  level: number;
  /** Opacity of the soft glow along the page edges, in [0, 1]. */
  aura: number;
  /** Strength of the wind of the outro, in [0, 1]. */
  wind: number;
  /** Time scale of the streams, in [0, 1]: 1 in the intro, `READING_SPEED` afterwards. */
  speed: number;
}

/** An integer in [0, MAGIC_CAP]: NaN and negative values give 0, fractions are truncated. */
export function clampMagicCount(requested: number): number {
  const whole = Math.trunc(requested);
  if (!(whole > 0)) return 0;
  return whole < MAGIC_CAP ? whole : MAGIC_CAP;
}

/** 0 when motion is instant, otherwise the particle budget of the quality, never above `MAGIC_CAP`. */
export function magicCount(quality: QualityLevel, instant: boolean): number {
  if (instant) return 0;
  return clampMagicCount(atmosphereBudget(quality).magic);
}

/** Deterministic hash of an integer index and a salt to [0, 1). */
export function hashUnit(index: number, salt: number): number {
  let x = (Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

/** A page extent in pixels: non-finite or non-positive counts as 1, huge values are capped. */
function extent(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) return 1;
  return value < MAX_EXTENT ? value : MAX_EXTENT;
}

/** A clock in seconds: NaN and negative values count as 0, huge values are capped. */
function clockOf(value: number): number {
  if (!(value > 0)) return 0;
  return value < MAX_CLOCK ? value : MAX_CLOCK;
}

/** A value clamped to [0, 1]; NaN counts as 0. */
function unit(value: number): number {
  if (!(value > 0)) return 0;
  return value < 1 ? value : 1;
}

/** `(value - from) / (to - from)` clamped to [0, 1]. */
function ramp(value: number, from: number, to: number): number {
  const s = (value - from) / (to - from);
  if (!(s > 0)) return 0;
  return s < 1 ? s : 1;
}

/** Smooth step of a unit value. */
function smooth(s: number): number {
  return s * s * (3 - 2 * s);
}

/** `t / duration` in [0, 1]: NaN, 0 and negative give 0, +Infinity gives 1. `duration` must be above 0. */
function fraction(t: number, duration: number): number {
  if (!(t > 0)) return 0;
  const raw = t / duration;
  return raw < 1 ? raw : 1;
}

/** The rectangle every particle stays inside: the page plus the margins of the canvas. */
export function magicBounds(width: number, height: number): MagicBounds {
  const w = extent(width);
  const h = extent(height);
  return {
    minX: -STREAM_LOOK.marginSide * w,
    minY: -STREAM_LOOK.marginTop * h,
    maxX: w + STREAM_LOOK.marginSide * w,
    maxY: h + STREAM_LOOK.marginBottom * h,
  };
}

/** Allocates the buffer once, for `MAGIC_CAP` particles, with its seed table. */
export function createMagicBuffer(): MagicBuffer {
  const seeds = new Float64Array(MAGIC_CAP * SEED_FIELDS);
  const variant = new Uint8Array(MAGIC_CAP);
  for (let i = 0; i < MAGIC_CAP; i++) {
    const base = i * SEED_FIELDS;
    for (let field = 0; field < SEED_FIELDS; field++) seeds[base + field] = hashUnit(i, field + 1);
    const sizeUnit = seeds[base + SEED_SIZE_CLASS] ?? 0;
    const sizeClass = sizeUnit < STREAM_LOOK.dustShare ? 0 : sizeUnit < STREAM_LOOK.mediumShare ? 1 : 2;
    const colorUnit = seeds[base + SEED_COLOR] ?? 0;
    let colorIndex = 0;
    let total = 0;
    for (let c = 0; c < MAGIC_COLORS.length; c++) {
      total += MAGIC_COLORS[c]?.weight ?? 0;
      colorIndex = c;
      if (colorUnit < total) break;
    }
    variant[i] = colorIndex * SIZE_CLASSES + sizeClass;
  }
  return {
    x: new Float32Array(MAGIC_CAP),
    y: new Float32Array(MAGIC_CAP),
    size: new Float32Array(MAGIC_CAP),
    alpha: new Float32Array(MAGIC_CAP),
    variant,
    seeds,
  };
}

/** Allocates the state record once. */
export function createStreamState(): StreamState {
  return { level: 0, aura: 0, wind: 0, speed: 0 };
}

/**
 * Writes the state of the streams for `phase` at `tPhase` seconds into `out` and returns `out`.
 * Intro (the full summon): the level builds to 1 at `levelFull`, holds, then settles to the reading level
 * at exactly the end; the aura blooms and settles to `AURA_READING`. Reading: constant, so the streams
 * never stop. Outro (the full dismissal): the wind grows, the level falls to exactly 0 and the aura makes
 * one last pulse that ends at exactly 0. With `instant` every field is 0.
 */
export function streamState(phase: StreamPhase, tPhase: number, instant: boolean, out: StreamState): StreamState {
  if (instant) {
    out.level = 0;
    out.aura = 0;
    out.wind = 0;
    out.speed = 0;
    return out;
  }
  if (phase === 'reading') {
    out.level = READING_LEVEL;
    out.aura = AURA_READING;
    out.wind = 0;
    out.speed = READING_SPEED;
    return out;
  }
  if (phase === 'intro') {
    const u = fraction(tPhase, SUMMON_TIMINGS.full.inSeconds);
    const settle = smooth(ramp(u, STREAM_LOOK.levelHold, 1));
    out.level = unit(u < STREAM_LOOK.levelFull ? smooth(u / STREAM_LOOK.levelFull) : READING_LEVEL + (1 - READING_LEVEL) * (1 - settle));
    const bloom = smooth(ramp(u, STREAM_LOOK.auraStart, STREAM_LOOK.auraPeak));
    const fall = smooth(ramp(u, STREAM_LOOK.auraPeak, 1));
    out.aura = unit(u < STREAM_LOOK.auraPeak ? bloom : AURA_READING + (1 - AURA_READING) * (1 - fall));
    out.wind = 0;
    const slow = smooth(ramp(u, STREAM_LOOK.levelFull, 1));
    out.speed = READING_SPEED + (1 - READING_SPEED) * (1 - slow);
    return out;
  }
  const u = fraction(tPhase, SUMMON_TIMINGS.full.outSeconds);
  out.level = READING_LEVEL * (1 - smooth(u));
  const peak = STREAM_LOOK.outroAuraPeakAt;
  out.aura =
    u < peak
      ? AURA_READING + (STREAM_LOOK.outroAuraPeak - AURA_READING) * smooth(u / peak)
      : STREAM_LOOK.outroAuraPeak * (1 - smooth(ramp(u, peak, 1)));
  out.wind = u * u;
  out.speed = READING_SPEED;
  return out;
}

/**
 * Writes the particles of the streams at session clock `clock` into `buffer` and returns how many have an
 * alpha above 0. `state.level` is the active share of the first `count` particles (particle `i` has rank
 * `i / count` and fades in or out smoothly around it) and `state.wind` blows the particles of the outro.
 * Every particle lives a seeded 3 to 6 seconds: it fades in, rises along its side edge (fanning outward above
 * the top), drifts on a deterministic turbulence and fades out, with an alpha of exactly 0 at the start and
 * the end of each life, so a respawn never shows. Arrays are zeroed first, so particles past `count` are zeros.
 */
export function writeMagic(
  clock: number,
  state: StreamState,
  width: number,
  height: number,
  count: number,
  buffer: MagicBuffer,
): number {
  buffer.x.fill(0);
  buffer.y.fill(0);
  buffer.size.fill(0);
  buffer.alpha.fill(0);
  const limit = clampMagicCount(count);
  const level = unit(state.level);
  const wind = unit(state.wind);
  if (limit === 0 || !(level > 0)) return 0;
  const w = extent(width);
  const h = extent(height);
  const time = clockOf(clock);
  const look = STREAM_LOOK;
  const pageScale = Math.min(look.scaleMax, Math.max(look.scaleMin, w / look.referenceWidth));
  const minX = -look.marginSide * w;
  const maxX = w + look.marginSide * w;
  const minY = -look.marginTop * h;
  const maxY = h + look.marginBottom * h;
  const seeds = buffer.seeds;
  let active = 0;
  for (let i = 0; i < limit; i++) {
    const base = i * SEED_FIELDS;
    const life = look.lifeMin + (look.lifeMax - look.lifeMin) * (seeds[base + SEED_LIFE] ?? 0);
    const shifted = time + (seeds[base + SEED_PHASE] ?? 0) * life;
    const cycle = Math.floor(shifted / life);
    let age = (shifted - cycle * life) / life;
    if (!(age > 0)) age = 0;
    if (age >= look.tailEnd) continue;
    const envelope = smooth(ramp(age, 0, look.headEnd)) * (1 - smooth(ramp(age, look.tailStart, look.tailEnd)));
    const weight = smooth(ramp(level - i / limit, 0, look.weightRamp));
    if (!(envelope * weight > 0)) continue;

    const cell = buffer.variant[i] ?? 0;
    const sizeClass = cell % SIZE_CLASSES;
    const sizeLook = sizeClass === 0 ? look.sizeDust : sizeClass === 1 ? look.sizeMedium : look.sizeSoft;
    const interior = i % look.interiorEvery === look.interiorEvery - 1;
    const loose = !interior && i % look.looseEvery === look.looseEvery - 1;
    const lane = (i + Math.floor(i / look.looseEvery)) & 1;
    const side = lane === 0 ? -1 : 1;
    const edgeX = lane === 0 ? 0 : w;
    const key = Math.imul(i + 1, 0x2545f491) ^ Math.imul(cycle + 7, 0x9e3779b1);
    const spawnA = hashUnit(key, CYCLE_SPAWN_A);
    const spawnB = hashUnit(key, CYCLE_SPAWN_B);
    const spawnY = hashUnit(key, CYCLE_HEIGHT);
    const extra = hashUnit(key, CYCLE_EXTRA);

    let px: number;
    let py: number;
    if (interior) {
      px = w * (0.12 + 0.76 * spawnA);
      py = h * (0.12 + 0.76 * spawnY) - h * look.interiorRise * age;
    } else if (loose) {
      px = edgeX + side * w * (look.looseOffset * (spawnA * 1.4 - 0.4) + look.looseDrift * age);
      py = h * (0.93 + 0.07 * spawnY) + h * look.looseFall * (0.5 + 0.5 * extra) * age;
    } else {
      const outward = -look.edgeIn + (look.edgeIn + look.edgeOut) * 0.5 * (spawnA + spawnB);
      const top = h * (look.spawnTop + (1 - look.spawnTop) * spawnY);
      const rise = top + h * (look.riseOverBase + look.riseOverExtra * extra);
      py = top - rise * age;
      const gain = py < 0 ? -py / h : 0;
      const fan = (gain < look.fanGain ? gain : look.fanGain) / look.fanGain;
      px = edgeX + side * w * (outward + look.fanOut * fan * (0.3 + 0.7 * hashUnit(key, CYCLE_FAN)));
    }

    const grow = 0.4 + 0.6 * age;
    const frequency = 0.8 + 0.4 * (seeds[base + SEED_FREQUENCY] ?? 0);
    const yn = py / h;
    const xn = px / w;
    px +=
      w *
      grow *
      (look.turbX1 * Math.sin(look.turbK1 * frequency * yn + look.turbW1 * time + TAU * (seeds[base + SEED_TURB_1] ?? 0)) +
        look.turbX2 * Math.sin(look.turbK2 * frequency * yn + look.turbW2 * time + TAU * (seeds[base + SEED_TURB_2] ?? 0)));
    py += h * grow * look.turbY * Math.sin(look.turbK3 * frequency * xn + look.turbW3 * time + TAU * (seeds[base + SEED_TURB_3] ?? 0));
    if (wind > 0) {
      const gust = seeds[base + SEED_WIND] ?? 0;
      px += w * wind * (look.windDistance * (0.4 + 0.6 * gust) + look.windSway * Math.sin(TAU * ((seeds[base + SEED_SWAY] ?? 0) + SWAY_RATE * time)));
      py -= h * wind * look.windLift * gust;
    }
    buffer.x[i] = px < minX ? minX : px > maxX ? maxX : px;
    buffer.y[i] = py < minY ? minY : py > maxY ? maxY : py;
    buffer.size[i] = pageScale * (sizeLook.min + (sizeLook.max - sizeLook.min) * (seeds[base + SEED_SIZE_UNIT] ?? 0));
    buffer.alpha[i] = envelope * weight * sizeLook.alpha * look.alpha * (interior ? look.interiorAlpha : 1);
    if ((buffer.alpha[i] ?? 0) > 0) active++;
  }
  return active;
}
