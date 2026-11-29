/// <reference types="vite/client" />
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../cinematics/resurrectionTimeline';

/**
 * Checkpoint 13.9: names removed by the cinematic rework (tasks 13.3 to 13.8 and 14.2 to 14.4) must not
 * come back. Identifiers are matched whole, so ordinary words ("rise" in the stream code, "fade" in CSS,
 * `SPECTER_TOTAL`, `TURN_SECONDS`) never match. The page shards, the grain mask and the ember sparks are
 * already covered by the removed-code scan in `pageMagic.test.ts`.
 */

const SRC = join(__dirname, '..');

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name !== 'tests') walk(join(dir, entry.name), found);
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) found.push(join(dir, entry.name));
  }
  return found;
}

const FILES = walk(SRC).map((file) => ({ file: file.replace(/\\/g, '/'), text: readFileSync(file, 'utf8') }));

function mentions(pattern: RegExp): string[] {
  return FILES.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
}

describe('stale cinematic names', () => {
  it('scans a real source tree', () => {
    expect(FILES.length).toBeGreaterThan(100);
  });

  it('has no trace of the flat outline-image specter, its texture, the smoke sprites or the pose constants', () => {
    const removed =
      /\b(createSpecterTexture|writeSmoke|writeSpecterPose|SpecterPose|createSpecterPose|createSmokeField|SmokeField|SPECTER_(START_HEIGHT|RISE_HEIGHT|FLY_DISTANCE|FLY_CLIMB|FADE_DRIFT|SIZE|MAX_OPACITY|RIM_COLOR))\b/;
    expect(mentions(removed)).toEqual([]);
  });

  it('has no trace of the page motes of task 13.7', () => {
    const removed = /\b(summonMotes|writeMotes|createMoteBuffer|moteCount|clampMoteCount|MOTES_MIN|MOTES_MAX|MOTE_COUNTS)\b/;
    expect(mentions(removed)).toEqual([]);
  });

  it('has no burial TURN, APPEAR or SETTLE constant', () => {
    expect(mentions(/\b(TURN|APPEAR|SETTLE)\b/)).toEqual([]);
  });

  it('has no 180 ms page fade or the CSS and constants that ran it', () => {
    expect(mentions(/\b(PAGE_FADE_MS|ritual-in)\b|\b180\s?ms\b|\b0\.18s\b/)).toEqual([]);
  });

  it('has no warm peach glow', () => {
    expect(mentions(/peach/i)).toEqual([]);
  });

  it('keeps the resurrection steps embers, gather, form, depart, vanish and return', () => {
    expect(STEPS.map((step) => step.id)).toEqual(['embers', 'gather', 'form', 'depart', 'vanish', 'return']);
  });

  it('does not name the removed resurrection steps smoke, rise, fly or fade in the resurrection code', () => {
    const resurrection = FILES.filter(({ file }) => /\/cinematics\/(resurrection|specter)\w*\.(ts|tsx)$/.test(file));
    expect(resurrection.length).toBeGreaterThanOrEqual(8);
    const removedStep = /['"`](smoke|rise|fly|fade)['"`]|\b(smoke|rise|fly|fade)(Progress|Step)\b|\bprogress\.(smoke|rise|fly|fade)\b/;
    expect(resurrection.filter(({ text }) => removedStep.test(text)).map(({ file }) => file)).toEqual([]);
  });
});
