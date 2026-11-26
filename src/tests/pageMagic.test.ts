/// <reference types="vite/client" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import ts from 'typescript';
import { QUALITY_LEVELS } from '../domain';
import type { QualityLevel } from '../domain/types';
import {
  AURA_READING,
  clampMagicCount,
  createMagicBuffer,
  createStreamState,
  INTERIOR_ALPHA,
  MAGIC_CELLS,
  MAGIC_SIZE_MAX,
  MAGIC_SIZE_MIN,
  magicBounds,
  magicCount,
  READING_LEVEL,
  streamState,
  TEXT_INSET,
  writeMagic,
} from '../ui/summon/pageMagic';
import type { StreamPhase, StreamState } from '../ui/summon/pageMagic';
import { FINAL_POSE, writePagePose } from '../ui/summon/pageSummon';
import type { PagePose } from '../ui/summon/pageSummon';
import { STREAM_LOOK, SUMMON_TIMINGS } from '../ui/summon/summonTimings';
import { MAGIC_CAP } from '../world/atmosphere/budget';

const SOURCES = import.meta.glob<string>(['../ui/summon/pageMagic.ts', '../ui/summon/summonTimings.ts', '../interaction/sceneFreeze.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const sourceOf = (name: string): string => Object.entries(SOURCES).find(([file]) => file.endsWith(name))?.[1] ?? '';
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const qualities = fc.constantFrom<QualityLevel>(...QUALITY_LEVELS);
const phases = fc.constantFrom<StreamPhase>('intro', 'reading', 'outro');

const anyClock = fc.oneof(
  fc.double(),
  fc.double({ min: -5, max: 300, noNaN: true }),
  fc.constantFrom(0, -0, 1e9, -1e9, Infinity, -Infinity, Number.NaN),
);
const anySize = fc.oneof(fc.double(), fc.double({ min: 1, max: 3000, noNaN: true }), fc.constantFrom(0, -5, Infinity, Number.NaN));
const anyCount = fc.oneof(fc.double(), fc.integer({ min: -5, max: 2000 }), fc.constantFrom(Infinity, -Infinity, Number.NaN, 0.9, 1599.5));
const anyNumber = fc.oneof(fc.double(), fc.double({ min: -2, max: 3, noNaN: true }), fc.constantFrom(Infinity, -Infinity, Number.NaN));
const anyState = fc.record({ level: anyNumber, aura: anyNumber, wind: anyNumber, speed: anyNumber });
const pageSize = fc.double({ min: 200, max: 2000, noNaN: true });
const phaseTime = fc.oneof(fc.double({ min: -1, max: 5, noNaN: true }), fc.constantFrom(0, Infinity, -Infinity, Number.NaN, 2.2, 0.9));

const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
};

function stateOf(phase: StreamPhase, t: number): StreamState {
  return streamState(phase, t, false, createStreamState());
}

describe('rising streams examples', () => {
  it('has the budget tiers, the cap, three size classes for each of five colors and the intro and reading constants', () => {
    expect(magicCount('low', false)).toBe(800);
    expect(magicCount('medium', false)).toBe(1200);
    expect(magicCount('high', false)).toBe(1600);
    expect(MAGIC_CAP).toBe(1600);
    expect(MAGIC_CELLS).toBe(15);
    expect(READING_LEVEL).toBe(0.5);
    expect(AURA_READING).toBe(0);
    expect(STREAM_LOOK.readingSpeed).toBe(0.6);
    expect(STREAM_LOOK.lifeMin).toBe(3);
    expect(STREAM_LOOK.lifeMax).toBe(6);
  });

  it('draws nothing at the first instant of the intro and the full pool by 0.45 of it', () => {
    const buffer = createMagicBuffer();
    const count = magicCount('low', false);
    const intro = SUMMON_TIMINGS.full.inSeconds;
    expect(writeMagic(5, stateOf('intro', 0), 600, 400, count, buffer)).toBe(0);
    expect(writeMagic(5, stateOf('intro', intro * 0.45), 600, 400, count, buffer)).toBeGreaterThanOrEqual(count * 0.85);
  });

  it('splits the sizes about 60, 30 and 10 percent and uses every cell', () => {
    const buffer = createMagicBuffer();
    const counts = [0, 0, 0];
    const cells = new Set<number>();
    for (let i = 0; i < MAGIC_CAP; i++) {
      const cell = buffer.variant[i] as number;
      cells.add(cell);
      counts[cell % 3] = (counts[cell % 3] as number) + 1;
    }
    expect((counts[0] as number) / MAGIC_CAP).toBeGreaterThan(0.54);
    expect((counts[0] as number) / MAGIC_CAP).toBeLessThan(0.66);
    expect((counts[1] as number) / MAGIC_CAP).toBeGreaterThan(0.25);
    expect((counts[1] as number) / MAGIC_CAP).toBeLessThan(0.35);
    expect((counts[2] as number) / MAGIC_CAP).toBeGreaterThan(0.06);
    expect((counts[2] as number) / MAGIC_CAP).toBeLessThan(0.14);
    expect(cells.size).toBe(MAGIC_CELLS);
  });

  it('puts most particles beside the side edges and a few loose ones below, with the plume above the top', () => {
    const buffer = createMagicBuffer();
    const count = magicCount('low', false);
    const w = 600;
    const h = 400;
    let sides = 0;
    let above = 0;
    let below = 0;
    let active = 0;
    for (let c = 0; c < 20; c += 0.7) {
      writeMagic(c, stateOf('reading', 0), w, h, count, buffer);
      for (let i = 0; i < count; i++) {
        if (!((buffer.alpha[i] as number) > 0)) continue;
        active++;
        const x = buffer.x[i] as number;
        const y = buffer.y[i] as number;
        if (x < 0.1 * w || x > 0.9 * w) sides++;
        if (y < 0) above++;
        if (y > h) below++;
      }
    }
    expect(sides / active).toBeGreaterThan(0.9);
    expect(above).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    expect(below / active).toBeLessThan(0.15);
  });
});

describe('stream state timeline', () => {
  it('builds the intro to level 1 at 0.45, settles to the reading level and the aura peaks at 0.62', () => {
    const intro = SUMMON_TIMINGS.full.inSeconds;
    expect(stateOf('intro', 0).level).toBe(0);
    expect(stateOf('intro', 0.45 * intro).level).toBeCloseTo(1, 12);
    expect(stateOf('intro', 0.62 * intro).aura).toBeCloseTo(1, 12);
    expect(stateOf('intro', intro).level).toBe(READING_LEVEL);
    expect(stateOf('intro', intro).aura).toBe(AURA_READING);
    expect(stateOf('intro', intro).speed).toBe(STREAM_LOOK.readingSpeed);
  });

  it('pulses the aura once in the outro: peak 0.9 at 0.25 and exactly 0 at the end', () => {
    const outro = SUMMON_TIMINGS.full.outSeconds;
    expect(stateOf('outro', 0.25 * outro).aura).toBeCloseTo(0.9, 12);
    expect(stateOf('outro', 0).level).toBe(READING_LEVEL);
    expect(Object.is(stateOf('outro', outro).level, 0)).toBe(true);
    expect(Object.is(stateOf('outro', outro).aura, 0)).toBe(true);
    expect(stateOf('outro', outro).wind).toBe(1);
  });

  it('writes zeros with instant motion and the page pose is FINAL_POSE', () => {
    const out = streamState('intro', 1, true, createStreamState());
    expect([out.level, out.aura, out.wind, out.speed]).toEqual([0, 0, 0, 0]);
    const pose: PagePose = { opacity: Number.NaN, offsetY: Number.NaN, tilt: Number.NaN, scale: Number.NaN };
    writePagePose('summon', 'full', 0, true, pose);
    expect(pose).toEqual(FINAL_POSE);
  });
});

describe('page magic is pure and allocation free', () => {
  it('imports no React, Three.js, DOM, store or timers, never calls Math.random and has no color literal', () => {
    for (const name of ['pageMagic.ts', 'summonTimings.ts', 'sceneFreeze.ts']) {
      const code = withoutComments(sourceOf(name));
      expect(code, name).not.toBe('');
      expect(code, name).not.toMatch(/from\s+['"](react|react-dom|three|zustand|@react-three\/[^'"]*)['"]/);
      expect(code, name).not.toMatch(/from\s+['"][^'"]*\/(store|interaction|world(?!\/atmosphere\/budget['"])|book|cinematics)[^'"]*['"]/);
      expect(code, name).not.toMatch(/\b(window|document|setTimeout|setInterval|requestAnimationFrame|performance)\b/);
      expect(code, name).not.toMatch(/Math\.random/);
      expect(code, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla)\s*\(/);
    }
  });

  it('imports no noise library and adds no light, shadow caster or post-processing', () => {
    for (const name of ['pageMagic.ts', 'summonTimings.ts']) {
      const code = withoutComments(sourceOf(name));
      expect(code, name).not.toMatch(/simplex|perlin|noise/i);
      expect(code, name).not.toMatch(/PointLight|SpotLight|DirectionalLight|castShadow|EffectComposer/);
    }
  });

  it('has no new, array, object or closure literal and no canvas work in writeMagic and streamState', () => {
    const tree = ts.createSourceFile('p.ts', sourceOf('pageMagic.ts'), ts.ScriptTarget.Latest, true);
    const bodies = new Map<string, ts.Node>();
    const find = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name && ['writeMagic', 'streamState'].includes(node.name.text) && node.body) {
        bodies.set(node.name.text, node.body);
      }
      ts.forEachChild(node, find);
    };
    find(tree);
    expect([...bodies.keys()].sort()).toEqual(['streamState', 'writeMagic']);
    for (const [name, body] of bodies) {
      const visit = (node: ts.Node): void => {
        expect(ts.isNewExpression(node), `${name}: new`).toBe(false);
        expect(ts.isArrayLiteralExpression(node), `${name}: array`).toBe(false);
        expect(ts.isObjectLiteralExpression(node), `${name}: object`).toBe(false);
        expect(ts.isArrowFunction(node) || ts.isFunctionExpression(node), `${name}: closure`).toBe(false);
        if (ts.isCallExpression(node)) expect(node.expression.getText(), `${name}: call`).not.toMatch(/createElement|getContext|Gradient|Path/);
        ts.forEachChild(node, visit);
      };
      visit(body);
    }
  });
});

describe('rising streams properties', () => {
  it('Feature: graveyard-core, Property 113: Streams and aura are finite and inside their bounds', () => {
    const buffer = createMagicBuffer();
    fc.assert(
      fc.property(anyClock, anyState, anySize, anySize, anyCount, (clock, state, width, height, count) => {
        const active = writeMagic(clock, state, width, height, count, buffer);
        expect(Number.isInteger(active)).toBe(true);
        const bounds = magicBounds(width, height);
        const slack = 1e-6 * Math.max(Math.abs(bounds.maxX), Math.abs(bounds.maxY)) + 1e-3;
        let broken = '';
        for (let i = 0; i < MAGIC_CAP && broken === ''; i++) {
          const x = buffer.x[i] as number;
          const y = buffer.y[i] as number;
          const size = buffer.size[i] as number;
          const alpha = buffer.alpha[i] as number;
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(size) || !Number.isFinite(alpha)) broken = 'not finite';
          else if (x < bounds.minX - slack || x > bounds.maxX + slack || y < bounds.minY - slack || y > bounds.maxY + slack) broken = 'outside bounds';
          else if (alpha > 0 && (size < MAGIC_SIZE_MIN - 1e-3 || size > MAGIC_SIZE_MAX + 1e-3)) broken = 'size';
          else if (alpha < 0 || alpha > 1) broken = 'alpha';
          else if ((buffer.variant[i] as number) >= MAGIC_CELLS) broken = 'variant';
        }
        expect(broken).toBe('');
      }),
      { numRuns: 120 },
    );
    const out = createStreamState();
    fc.assert(
      fc.property(phases, phaseTime, fc.boolean(), (phase, t, instant) => {
        streamState(phase, t, instant, out);
        for (const value of [out.level, out.aura, out.wind, out.speed]) expect(Number.isFinite(value)).toBe(true);
        expect(out.level).toBeGreaterThanOrEqual(0);
        expect(out.level).toBeLessThanOrEqual(1);
        expect(out.aura).toBeGreaterThanOrEqual(0);
        expect(out.aura).toBeLessThanOrEqual(1);
        expect(out.wind).toBeGreaterThanOrEqual(0);
        expect(out.wind).toBeLessThanOrEqual(1);
      }),
      { numRuns: 150 },
    );
  });

  it('Feature: graveyard-core, Property 114: The same time gives identical output in any call order', () => {
    const shared = createMagicBuffer();
    const sharedState = createStreamState();
    fc.assert(
      fc.property(
        fc.array(fc.record({ clock: anyClock, state: anyState, phase: phases, t: phaseTime }), { minLength: 1, maxLength: 5 }),
        anySize,
        anySize,
        qualities,
        (steps, width, height, quality) => {
          const count = magicCount(quality, false);
          for (const { clock, state, phase, t } of steps) {
            const active = writeMagic(clock, state, width, height, count, shared);
            streamState(phase, t, false, sharedState);
            const fresh = createMagicBuffer();
            expect(writeMagic(clock, state, width, height, count, fresh)).toBe(active);
            for (const key of ['x', 'y', 'size', 'alpha', 'variant'] as const) expect(same(shared[key], fresh[key]), key).toBe(true);
            const freshState = streamState(phase, t, false, createStreamState());
            expect(same([sharedState.level, sharedState.aura, sharedState.wind, sharedState.speed], [freshState.level, freshState.aura, freshState.wind, freshState.speed])).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: graveyard-core, Property 115: The active count stays within the budget and the cap, and the reading level is about half', () => {
    const buffer = createMagicBuffer();
    const intro = stateOf('intro', SUMMON_TIMINGS.full.inSeconds * 0.5);
    const reading = stateOf('reading', 0);
    fc.assert(
      fc.property(qualities, qualities, anyCount, anyClock, fc.double({ min: 0, max: 1000, noNaN: true }), (a, b, requested, clock, steady) => {
        const clamped = clampMagicCount(requested);
        expect(Number.isInteger(clamped)).toBe(true);
        expect(clamped).toBeGreaterThanOrEqual(0);
        expect(clamped).toBeLessThanOrEqual(MAGIC_CAP);
        expect(magicCount(a, true)).toBe(0);
        const [lighter, heavier] = QUALITY_LEVELS.indexOf(a) <= QUALITY_LEVELS.indexOf(b) ? [a, b] : [b, a];
        expect(magicCount(heavier, false)).toBeGreaterThanOrEqual(magicCount(lighter, false));
        expect(magicCount(a, false)).toBeLessThanOrEqual(MAGIC_CAP);
        expect(writeMagic(clock, intro, 600, 400, requested, buffer)).toBeLessThanOrEqual(clamped);
        const count = magicCount(a, false);
        expect(writeMagic(steady, intro, 600, 400, count, buffer)).toBeGreaterThanOrEqual(0.85 * count);
        const half = writeMagic(steady, reading, 600, 400, count, buffer);
        expect(half).toBeGreaterThanOrEqual(0.4 * count);
        expect(half).toBeLessThanOrEqual(0.6 * count);
        const off = streamState('intro', steady, true, createStreamState());
        expect([off.level, off.aura, off.wind, off.speed]).toEqual([0, 0, 0, 0]);
      }),
      { numRuns: 120 },
    );
  });

  it('Feature: graveyard-core, Property 116: Particles move continuously, except at a respawn where alpha is 0', () => {
    const first = createMagicBuffer();
    const second = createMagicBuffer();
    const wholeCycle = fc.double({ min: 0, max: 500, noNaN: true });
    fc.assert(
      fc.property(wholeCycle, fc.double({ min: 0, max: 0.05, noNaN: true }), pageSize, pageSize, phases, (clock, dt, width, height, phase) => {
        const state = stateOf(phase === 'outro' ? 'reading' : phase, SUMMON_TIMINGS.full.inSeconds * 0.5);
        const count = magicCount('low', false);
        writeMagic(clock, state, width, height, count, first);
        writeMagic(clock + dt, state, width, height, count, second);
        const limit = STREAM_LOOK.maxSpeed * Math.max(width, height) * dt + 1e-5 * Math.max(width, height) + 1e-3;
        for (let i = 0; i < count; i++) {
          if (!((first.alpha[i] as number) > 0) || !((second.alpha[i] as number) > 0)) continue;
          const moved = Math.hypot((second.x[i] as number) - (first.x[i] as number), (second.y[i] as number) - (first.y[i] as number));
          expect(moved).toBeLessThanOrEqual(limit);
        }
      }),
      { numRuns: 120 },
    );
  });

  it('Feature: graveyard-core, Property 117: The page interior stays almost clean', () => {
    const buffer = createMagicBuffer();
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1000, noNaN: true }),
        pageSize,
        pageSize,
        fc.double({ min: 0.5, max: 1, noNaN: true }),
        qualities,
        (clock, width, height, level, quality) => {
          const state = { level, aura: 0, wind: 0, speed: 1 };
          const count = magicCount(quality, false);
          const active = writeMagic(clock, state, width, height, count, buffer);
          if (active === 0) return;
          let inside = 0;
          for (let i = 0; i < count; i++) {
            const alpha = buffer.alpha[i] as number;
            if (!(alpha > 0)) continue;
            const x = buffer.x[i] as number;
            const y = buffer.y[i] as number;
            if (x > TEXT_INSET * width && x < (1 - TEXT_INSET) * width && y > TEXT_INSET * height && y < (1 - TEXT_INSET) * height) {
              inside++;
              expect(alpha).toBeLessThanOrEqual(Math.fround(INTERIOR_ALPHA) + 1e-7);
            }
          }
          expect(inside / active).toBeLessThanOrEqual(0.06);
        },
      ),
      { numRuns: 120 },
    );
  });

  it('Feature: graveyard-core, Property 120: The streams never stop while a page is open and end in nothing', () => {
    const out = createStreamState();
    const buffer = createMagicBuffer();
    const intro = SUMMON_TIMINGS.full.inSeconds;
    const outro = SUMMON_TIMINGS.full.outSeconds;
    fc.assert(
      fc.property(fc.double({ min: 1e-6, max: 2.2, noNaN: true }), fc.double({ min: 0, max: 0.9, noNaN: true }), fc.double({ min: 0, max: 1e6, noNaN: true }), (a, b, extra) => {
        // Open: the level is above 0 in the intro (from u above 0) and always in reading.
        expect(streamState('intro', a, false, out).level).toBeGreaterThan(0);
        expect(streamState('reading', a, false, out).level).toBe(READING_LEVEL);
        // The intro ends exactly at the reading state, and a skip is the reading state at once.
        const end = streamState('intro', intro + extra, false, createStreamState());
        const skip = streamState('reading', 0, false, createStreamState());
        expect([end.level, end.aura, end.speed]).toEqual([skip.level, skip.aura, skip.speed]);
        expect(end.wind).toBe(0);
        // The outro ends in nothing, with no particle.
        const done = streamState('outro', outro + extra, false, out);
        expect(Object.is(done.level, 0) && Object.is(done.aura, 0)).toBe(true);
        expect(writeMagic(b * 10, done, 600, 400, MAGIC_CAP, buffer)).toBe(0);
        expect(streamState('outro', Infinity, false, out).level).toBe(0);
        // Continuity and monotonic segments: a small step moves the level and the aura a little.
        const step = 1e-3;
        for (const phase of ['intro', 'outro'] as const) {
          const t = phase === 'intro' ? a : b;
          const before = { ...streamState(phase, t, false, out) };
          const after = streamState(phase, t + step, false, out);
          expect(Math.abs(after.level - before.level)).toBeLessThan(0.05);
          expect(Math.abs(after.aura - before.aura)).toBeLessThan(0.05);
        }
      }),
      { numRuns: 120 },
    );
    let previous = -1;
    for (let t = 0; t <= intro * 0.45; t += 0.01) {
      const level = streamState('intro', t, false, out).level;
      expect(level).toBeGreaterThanOrEqual(previous);
      previous = level;
    }
    previous = 2;
    for (let t = 0; t <= outro; t += 0.01) {
      const level = streamState('outro', t, false, out).level;
      expect(level).toBeLessThanOrEqual(previous);
      previous = level;
    }
  });
});

describe('removed code', () => {
  const root = join(__dirname, '..');
  const GONE = [
    'writeShards',
    'shardCount',
    'shardTarget',
    'shardBounds',
    'createShardBuffer',
    'grainStep',
    'grainSheet',
    'writeSparks',
    'EMBER_SPARK_COUNT',
    'emberSparkColors',
    'SHARD_CAP',
    'SHARD_LOOK',
    '--page-grain-step',
    '--page-grain-image',
    'writeGlow',
    'createGlowState',
    'SPARKLE_EVERY',
    'sparkleEvery',
    'gatherEnd',
    'burstDistance',
    'STAR_COLOR',
  ];
  const FILES = ['pageShards', 'shardSprites', 'grainSheet', 'emberSparks', 'emberSparkColors'];

  function walk(dir: string, found: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name !== 'tests') walk(join(dir, entry.name), found);
      } else if (/\.(ts|tsx|css)$/.test(entry.name)) found.push(join(dir, entry.name));
    }
    return found;
  }

  it('no source file or stylesheet mentions a removed name, and the old modules are gone', () => {
    const files = walk(root);
    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const name of GONE) expect(text.includes(name), `${file}: ${name}`).toBe(false);
      for (const gone of FILES) expect(file.replace(/\\/g, '/').endsWith(`/ui/summon/${gone}.ts`), file).toBe(false);
    }
  });

  it('applies no filter or mask rule to a page while it animates, and keeps the canvas just below the pages', () => {
    const css = readFileSync(join(root, 'ui', 'kit', 'haunted.css'), 'utf8');
    expect(css).not.toMatch(/\bmask(-\w+)?\s*:/);
    for (const rule of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const selector = rule[1] ?? '';
      if (/\bfilter\s*:/.test(rule[2] ?? '') && /page-surface|page-sheet|summon-page/.test(selector)) {
        expect(selector, 'a page filter is only for a landed page').toMatch(/\[data-landed='true'\]/);
      }
    }
    const layer = /\.summon-layer\s*\{[^}]*z-index:\s*(\d+)/.exec(css)?.[1];
    expect(Number(layer)).toBeGreaterThan(200);
    expect(Number(layer)).toBeLessThan(210);
  });
});
