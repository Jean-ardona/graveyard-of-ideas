/// <reference types="vite/client" />
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKGROUND, SOUNDS } from '../ui/audio/audioCatalog';

const ROOT = join(__dirname, '..', '..');
const ASSETS = readFileSync(join(ROOT, 'docs', 'ASSETS.md'), 'utf8');
const APP = import.meta.glob<string>(['../App.tsx', '../ui/entrance/EntranceScreen.tsx'], { query: '?raw', import: 'default', eager: true });
const AUDIO_CODE = import.meta.glob<string>('../ui/audio/*.ts', { query: '?raw', import: 'default', eager: true });

/** The one-shot recordings are decoded into memory, so together they stay small. */
const ONE_SHOT_BUDGET_BYTES = 1024 * 1024;
/** The background is streamed, never decoded whole. */
const BACKGROUND_BUDGET_BYTES = 3 * 1024 * 1024;

function pathOf(url: string): string {
  return join(ROOT, 'public', ...url.split('/').filter(Boolean));
}

describe('sound assets', () => {
  const files = [...SOUNDS.map((sound) => sound.file), BACKGROUND.file];

  it('uses only local files under /audio/sfx/, in lower case with safe names, never a remote address', () => {
    for (const file of files) {
      expect(file).toMatch(/^\/audio\/sfx\/[a-z0-9_]+\.mp3$/);
      expect(file).not.toMatch(/^[a-z]+:\/\//i);
    }
  });

  it('has every file in public/audio/sfx, with its exact name, and a row for it in the assets log', () => {
    const shipped = readdirSync(join(ROOT, 'public', 'audio', 'sfx'), { withFileTypes: true }).map((entry) => entry.name);
    for (const file of files) {
      const name = file.split('/').pop() ?? '';
      expect(shipped, file).toContain(name);
      expect(existsSync(pathOf(file)), file).toBe(true);
      expect(ASSETS, file).toContain(name);
    }
    // Every shipped file is used: no recording sits in the repo for nothing.
    for (const name of shipped) expect(files.map((file) => file.split('/').pop()), name).toContain(name);
  });

  it('keeps the decoded recordings and the streamed background within their budgets', () => {
    const oneShots = SOUNDS.reduce((total, sound) => total + statSync(pathOf(sound.file)).size, 0);
    expect(oneShots).toBeLessThanOrEqual(ONE_SHOT_BUDGET_BYTES);
    expect(statSync(pathOf(BACKGROUND.file)).size).toBeLessThanOrEqual(BACKGROUND_BUDGET_BYTES);
  });

  it('generates no sound in code any more', () => {
    for (const [file, source] of Object.entries(AUDIO_CODE)) {
      expect(source, file).not.toMatch(/soundSynthesis|synthesize|createBuffer\(/);
    }
  });

  it('starts the sound from the first click only: the title screen calls startAmbient, nothing else does', () => {
    const entrance = Object.entries(APP).find(([file]) => file.endsWith('EntranceScreen.tsx'))?.[1] ?? '';
    expect(entrance).toMatch(/startAmbient\(\)/);
    const app = Object.entries(APP).find(([file]) => file.endsWith('App.tsx'))?.[1] ?? '';
    expect(app).not.toMatch(/startAmbient/);
    expect(app).toMatch(/<MuteButton \/>/);
  });
});
