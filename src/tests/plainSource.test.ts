/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';

const FILES = import.meta.glob<string>('../ui/plain/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('plain mode source', () => {
  it('scans every plain-mode file', () => {
    const names = Object.keys(FILES).map((file) => file.split('/').pop());
    for (const name of ['PlainMode.tsx', 'PlainBoundary.tsx', 'PlainCreate.tsx', 'PlainDetail.tsx', 'PlainConfirm.tsx']) {
      expect(names, name).toContain(name);
    }
  });

  it('imports no 3D library and holds no light', () => {
    for (const [file, source] of Object.entries(FILES)) {
      const code = withoutComments(source);
      expect(code, file).not.toMatch(/from\s+['"](three|@react-three\/[^'"]*)['"]/);
      expect(code, file).not.toMatch(/<\w*[lL]ight\b/);
    }
  });

  it('does not touch the pointer or the input lock', () => {
    for (const [file, source] of Object.entries(FILES)) {
      const code = withoutComments(source);
      expect(code, file).not.toMatch(/requestPointer|releasePointer|pointerLock|inputLock|menuSession/);
    }
  });
});
