import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAPER_SIZE, PAPER_VARIABLE, disposePaper, getPaperCanvas, installPaper } from '../ui/page/paperTexture';
import { FIBER_COUNT, paperPlan } from '../ui/page/paperPlan';
import { PAPER_SEED } from '../ui/page/paperTexture';
import { TOKENS } from '../ui/theme/tokens';
interface Rig {
  counts: Record<string, number>;
  styles: Set<string>;
  contexts: number;
  blobs: number;
}
let rig: Rig;
/** Records every 2D call. Every color the plan sets is kept in `styles`. */
function fakeContext(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(_object, name: string) {
      if (name in target) return target[name];
      return (..._args: unknown[]) => {
        rig.counts[name] = (rig.counts[name] ?? 0) + 1;
      };
    },
    set(_object, name: string, value: unknown) {
      target[name] = value;
      if ((name === 'fillStyle' || name === 'strokeStyle') && typeof value === 'string') rig.styles.add(value);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
const total = (): number => Object.values(rig.counts).reduce((sum, value) => sum + value, 0);
let revoke: ReturnType<typeof vi.fn>;
beforeEach(() => {
  rig = { counts: {}, styles: new Set(), contexts: 0, blobs: 0 };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => {
    rig.contexts += 1;
    return fakeContext();
  }) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(((callback: BlobCallback) => {
    rig.blobs += 1;
    callback(new Blob(['paper'], { type: 'image/png' }));
  }) as never);
  let id = 0;
  vi.stubGlobal('URL', { createObjectURL: () => `blob:paper-${(id += 1)}`, revokeObjectURL: (revoke = vi.fn()) });
});
afterEach(() => {
  disposePaper();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty(PAPER_VARIABLE);
});
describe('paper texture', () => {
  it('draws the plan once on one 512 by 512 canvas, however often it is asked', () => {
    const canvas = getPaperCanvas();
    expect(canvas).not.toBeNull();
    expect(canvas?.width).toBe(512);
    expect(canvas?.height).toBe(512);
    expect(PAPER_SIZE).toBe(512);
    const drawn = total();
    expect(drawn).toBeGreaterThan(FIBER_COUNT);
    expect(rig.contexts).toBe(1);
    expect(getPaperCanvas()).toBe(canvas);
    installPaper();
    expect(total()).toBe(drawn);
    expect(rig.contexts).toBe(1);
  });
  it('paints only token colors', () => {
    getPaperCanvas();
    const allowed = new Set<string>(Object.values(TOKENS.color));
    expect(rig.styles.size).toBeGreaterThan(0);
    for (const style of rig.styles) expect(allowed.has(style), style).toBe(true);
    // The plan of the one seed is what was drawn.
    expect(paperPlan(PAPER_SEED).ops.length).toBeGreaterThan(FIBER_COUNT);
  });
  it('sets --paper-image once from one blob URL', () => {
    installPaper();
    installPaper();
    expect(rig.blobs).toBe(1);
    expect(document.documentElement.style.getPropertyValue(PAPER_VARIABLE)).toBe('url("blob:paper-1")');
  });
  it('revokes the blob URL once on dispose, drops the canvas, and a second dispose does nothing', () => {
    installPaper();
    const canvas = getPaperCanvas();
    disposePaper();
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:paper-1');
    expect(canvas?.width).toBe(0);
    expect(document.documentElement.style.getPropertyValue(PAPER_VARIABLE)).toBe('');
    disposePaper();
    expect(revoke).toHaveBeenCalledTimes(1);
  });
  it('makes no URL when the paper is disposed before the blob arrives', () => {
    let late: BlobCallback | null = null;
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation(((callback: BlobCallback) => {
      late = callback;
    }) as never);
    installPaper();
    disposePaper();
    (late as BlobCallback | null)?.(new Blob(['paper']));
    expect(revoke).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue(PAPER_VARIABLE)).toBe('');
  });
  it('keeps flat colors, with no message and no console output, when there is no 2D context', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const info = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => null) as never);
    expect(getPaperCanvas()).toBeNull();
    installPaper();
    expect(rig.blobs).toBe(0);
    expect(document.documentElement.style.getPropertyValue(PAPER_VARIABLE)).toBe('');
    for (const spy of [log, warn, info]) expect(spy).not.toHaveBeenCalled();
  });
  it('keeps flat colors when the context cannot draw', () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((() => ({})) as never);
    expect(getPaperCanvas()).toBeNull();
  });
  it('keeps flat colors when toBlob is missing', () => {
    (HTMLCanvasElement.prototype as { toBlob?: unknown }).toBlob = undefined;
    installPaper();
    expect(getPaperCanvas()).not.toBeNull();
    expect(document.documentElement.style.getPropertyValue(PAPER_VARIABLE)).toBe('');
  });
});
