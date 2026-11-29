/// <reference types="vite/client" />
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUNDS } from '../ui/audio/audioCatalog';

const ROOT = join(__dirname, '..', '..');
const ASSETS = readFileSync(join(ROOT, 'docs', 'ASSETS.md'), 'utf8');
const APP = import.meta.glob<string>(['../App.tsx', '../ui/entrance/EntranceScreen.tsx'], { query: '?raw', import: 'default', eager: true });

/** Largest total size of the recorded files of the ambient sound, in bytes. */
const BUDGET_BYTES = 1.5 * 1024 * 1024;

describe('ambient sound assets', () => {
  it('lists every sound in the assets log, with how it is made', () => {
    expect(SOUNDS.length).toBeGreaterThanOrEqual(7);
    for (const sound of SOUNDS) {
      expect(ASSETS, sound.id).toContain(`\`${sound.id}\``);
      if (sound.file === undefined) expect(ASSETS, sound.id).toMatch(/generated in code/i);
    }
  });

  it('uses only local files under /audio/, never a remote address', () => {
    for (const sound of SOUNDS) {
      if (sound.file === undefined) continue;
      expect(sound.file, sound.id).toMatch(/^\/audio\/[A-Za-z0-9_./-]+\.(ogg|mp3|wav)$/);
      expect(sound.file, sound.id).not.toMatch(/^[a-z]+:\/\//i);
    }
  });

  it('has every recorded file in public/audio, with a row in the log, within the size budget', () => {
    let total = 0;
    for (const sound of SOUNDS) {
      if (sound.file === undefined) continue;
      const path = join(ROOT, 'public', ...sound.file.split('/').filter(Boolean));
      expect(existsSync(path), sound.file).toBe(true);
      total += statSync(path).size;
      const name = sound.file.split('/').pop() ?? '';
      expect(ASSETS, sound.file).toContain(name);
    }
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });

  it('starts the sound from the first click only: the title screen calls startAmbient, nothing else does', () => {
    const entrance = Object.entries(APP).find(([file]) => file.endsWith('EntranceScreen.tsx'))?.[1] ?? '';
    expect(entrance).toMatch(/startAmbient\(\)/);
    const app = Object.entries(APP).find(([file]) => file.endsWith('App.tsx'))?.[1] ?? '';
    expect(app).not.toMatch(/startAmbient/);
    expect(app).toMatch(/<MuteButton \/>/);
  });
});
