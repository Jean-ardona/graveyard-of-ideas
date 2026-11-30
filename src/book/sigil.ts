import { mulberry32 } from '../world/atmosphere/rng';

/** One drawn stroke of a sigil, in unit disc coordinates (y up). An arc is a sampled curve, a line a polyline. */
export interface SigilStroke {
  kind: 'line' | 'arc';
  points: readonly (readonly [number, number])[];
}

/**
 * The mark of one book.
 * Layout of `strokes`: the outer ring (1 stroke), then the motif (`motifStrokes` strokes, grouped in blocks of `fold`
 * strokes where stroke i + 1 of a block is stroke i turned by 2 * pi / fold), then the inner mark.
 */
export interface SigilSpec {
  key: string;
  fold: number;
  motifStrokes: number;
  strokes: readonly SigilStroke[];
}

export const SIGIL_FOLD_MIN = 3;
export const SIGIL_FOLD_MAX = 8;
export const SIGIL_STROKES_MIN = 6;
export const SIGIL_STROKES_MAX = 14;

const RING_RADIUS = 0.92;
const RING_SAMPLES = 32;
const MOTIF_RADIUS_MIN = 0.3;
const MOTIF_RADIUS_MAX = 0.82;
const INNER_RADIUS = 0.22;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a, 32 bit, over the UTF-16 code units of the id. */
export function hashId(id: string): number {
  let hash = FNV_OFFSET;
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), FNV_PRIME) >>> 0;
  }
  return hash;
}

function polar(radius: number, angle: number): [number, number] {
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

function between(random: () => number, min: number, max: number): number {
  return min + random() * (max - min);
}

function ring(): SigilStroke {
  const points: [number, number][] = [];
  for (let i = 0; i <= RING_SAMPLES; i += 1) points.push(polar(RING_RADIUS, (i / RING_SAMPLES) * Math.PI * 2));
  return { kind: 'arc', points };
}

/** One motif shape, as polar points inside the sector around angle 0, repeated by rotation. */
function motifShape(random: () => number, fold: number): { kind: 'line' | 'arc'; polar: [number, number][] } {
  const half = (Math.PI / fold) * 0.8;
  const count = 2 + Math.floor(random() * 2);
  const points: [number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    points.push([between(random, MOTIF_RADIUS_MIN, MOTIF_RADIUS_MAX), between(random, -half, half)]);
  }
  return { kind: random() < 0.5 ? 'line' : 'arc', polar: points };
}

function innerStroke(random: () => number): SigilStroke {
  const start = between(random, 0, Math.PI * 2);
  const sweep = between(random, Math.PI * 0.5, Math.PI * 1.5);
  const points: [number, number][] = [polar(INNER_RADIUS, start), polar(INNER_RADIUS * 0.4, start + sweep / 2), polar(INNER_RADIUS, start + sweep)];
  return { kind: random() < 0.5 ? 'line' : 'arc', points };
}

/** The sigil of a project. It depends on the id alone, so it is the same every time the project is buried. */
export function sigilFor(projectId: string): SigilSpec {
  const hash = hashId(projectId);
  const random = mulberry32(hash);
  const fold = SIGIL_FOLD_MIN + Math.floor(random() * (SIGIL_FOLD_MAX - SIGIL_FOLD_MIN + 1));
  const blocks = fold * 2 <= SIGIL_STROKES_MAX - 2 && random() < 0.5 ? 2 : 1;
  const motifStrokes = fold * blocks;
  const innerCount = Math.min(2 + Math.floor(random() * 2), SIGIL_STROKES_MAX - 1 - motifStrokes);

  const strokes: SigilStroke[] = [ring()];
  for (let block = 0; block < blocks; block += 1) {
    const shape = motifShape(random, fold);
    for (let i = 0; i < fold; i += 1) {
      const turn = (i * Math.PI * 2) / fold;
      strokes.push({ kind: shape.kind, points: shape.polar.map(([radius, angle]) => polar(radius, angle + turn)) });
    }
  }
  for (let i = 0; i < innerCount; i += 1) strokes.push(innerStroke(random));

  return { key: hash.toString(16).padStart(8, '0'), fold, motifStrokes, strokes };
}
