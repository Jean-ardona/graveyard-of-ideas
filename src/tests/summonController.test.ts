/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import ts from 'typescript';
import { magicCount } from '../ui/summon/pageMagic';
import { getPageOpen, setPageOpen } from '../ui/summon/pageOpenSignal';
import { createSummonController } from '../ui/summon/summonController';
import type { SummonController } from '../ui/summon/summonController';
import { installFrameClock } from './summonHarness';
import type { FrameClock } from './summonHarness';
import { SUMMON_MS } from './summonHarness';
import { SUMMON_TIMINGS } from '../ui/summon/summonTimings';

const SOURCES = import.meta.glob<string>(
  ['../ui/summon/summonController.ts', '../ui/summon/SummonLayer.tsx', '../ui/summon/SummonedPage.tsx'],
  { query: '?raw', import: 'default', eager: true },
);
const sourceOf = (name: string): string => Object.entries(SOURCES).find(([file]) => file.endsWith(name))?.[1] ?? '';
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const INTRO_MS = SUMMON_TIMINGS.full.inSeconds * 1000;
const OUTRO_MS = SUMMON_TIMINGS.full.outSeconds * 1000;
const PAGE = { width: 600, height: 400 };

let clock: FrameClock;
let element: HTMLElement;

/** A page element with a fixed rectangle, as a laid-out page would have. */
function page(): HTMLElement {
  const node = document.createElement('div');
  Object.defineProperty(node, 'offsetWidth', { configurable: true, value: PAGE.width });
  Object.defineProperty(node, 'offsetHeight', { configurable: true, value: PAGE.height });
  node.getBoundingClientRect = () => {
    // A laid-out page moves with its inline translate, as in a browser.
    const shift = Number(/translateY\((-?[\d.]+)px\)/.exec(node.style.transform)?.[1] ?? 0);
    const top = 50 + shift;
    return { left: 100, top, right: 100 + PAGE.width, bottom: top + PAGE.height, width: PAGE.width, height: PAGE.height, x: 100, y: top } as DOMRect;
  };
  document.body.appendChild(node);
  return node;
}

/** Runs frames of `stepMs` until `totalMs` has passed. */
function run(totalMs: number, stepMs = 50): void {
  for (let spent = 0; spent < totalMs; spent += stepMs) clock.advance(stepMs);
}

/** drawImage calls of the last frame, without the sprite argument (canvases differ between sessions). */
function frameCalls(): number[][] {
  return clock.context.drawImage.mock.calls.map((call) => (call as unknown[]).slice(1) as number[]);
}

/** A deterministic digest of a frame's draw calls: the same calls in the same order give the same number. */
function checksum(calls: readonly number[][]): number {
  let sum = calls.length;
  for (const call of calls) {
    for (let i = 0; i < call.length; i++) sum = (sum * 31 + (call[i] as number) * (i + 1)) % 1e15;
  }
  return sum;
}

/** Records every write of a property of the fake context. */
function record(name: 'globalAlpha' | 'globalCompositeOperation'): (string | number)[] {
  const writes: (string | number)[] = [];
  let value: string | number = clock.context[name];
  Object.defineProperty(clock.context, name, {
    configurable: true,
    get: () => value,
    set: (next: string | number) => {
      writes.push(next);
      value = next;
    },
  });
  return writes;
}

function withLayer(): { controller: SummonController; layer: HTMLCanvasElement } {
  const controller = createSummonController();
  const layer = document.createElement('canvas');
  controller.attachLayer(layer);
  return { controller, layer };
}

beforeEach(() => {
  clock = installFrameClock();
  element = page();
  setPageOpen(false);
});

afterEach(() => {
  clock.restore();
  document.body.replaceChildren();
  setPageOpen(false);
  vi.restoreAllMocks();
});

describe('summonController loop', () => {
  it('asks for no frame until a page animates, and without a layer stops when the last one lands', () => {
    const controller = createSummonController();
    expect(clock.requests()).toBe(0);
    expect(controller.isAnimating()).toBe(false);
    controller.start(element, 'full', 'summon', 'low');
    expect(clock.requests()).toBe(1);
    expect(controller.isAnimating()).toBe(true);
    clock.advance(SUMMON_MS.during('full', 0.3));
    expect(clock.requests()).toBe(2);
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(controller.isAnimating()).toBe(false);
    expect(clock.pending()).toBe(0);
    const total = clock.requests();
    clock.advance(SUMMON_MS.afterIn('full'));
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(clock.requests()).toBe(total);
  });

  it('keeps one request per frame with several pages and ends after the last one', () => {
    const controller = createSummonController();
    const other = page();
    controller.start(element, 'short', 'summon', 'low');
    controller.start(other, 'short', 'dismiss', 'low');
    expect(clock.pending()).toBe(1);
    clock.advance(SUMMON_MS.afterIn('short'));
    expect(controller.isAnimating()).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  it('adds the resize listener only while animating when no session is open', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const controller = createSummonController();
    controller.start(element, 'short', 'summon', 'low');
    expect(add.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
    clock.advance(SUMMON_MS.afterIn('short'));
    expect(remove.mock.calls.filter(([type]) => type === 'resize')).toHaveLength(1);
  });

  it('keeps the loop running while a page is open, and stops everything when the outro lands', () => {
    const { controller } = withLayer();
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    controller.start(element, 'full', 'summon', 'low');
    expect(controller.isSessionOpen()).toBe(true);
    expect(add.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(1);
    run(INTRO_MS + 1000);
    expect(controller.isAnimating()).toBe(false);
    expect(controller.isSessionOpen()).toBe(true);
    expect(clock.pending()).toBe(1);
    const before = clock.requests();
    run(500);
    expect(clock.requests()).toBeGreaterThan(before);
    controller.start(element, 'full', 'dismiss', 'low');
    run(OUTRO_MS + 100);
    expect(controller.isSessionOpen()).toBe(false);
    expect(clock.pending()).toBe(0);
    expect(remove.mock.calls.filter(([type]) => type === 'visibilitychange')).toHaveLength(1);
    const total = clock.requests();
    run(500);
    expect(clock.requests()).toBe(total);
  });

  it('pauses on visibilitychange to hidden, keeps its clock and resumes when visible', () => {
    const { controller } = withLayer();
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS + 200);
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clock.pending()).toBe(0);
    const total = clock.requests();
    clock.advance(5000);
    expect(clock.requests()).toBe(total);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clock.pending()).toBe(1);
    clock.context.drawImage.mockClear();
    clock.advance(50);
    expect(clock.context.drawImage).toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });
});

describe('summonController pose', () => {
  it('writes the first pose at once, with the page hidden, and removes the inline pose on landing', () => {
    const controller = createSummonController();
    const done = vi.fn();
    controller.start(element, 'full', 'summon', 'low', { onDone: done });
    expect(element.style.opacity).toBe('0');
    expect(element.style.transform).toContain('translateY(16px)');
    clock.advance(SUMMON_MS.during('full', 0.6));
    expect(Number(element.style.opacity)).toBeGreaterThan(0);
    expect(done).not.toHaveBeenCalled();
    clock.advance(SUMMON_MS.afterIn('full'));
    expect(element.style.transform).toBe('');
    expect(element.style.opacity).toBe('');
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('keeps the page hidden until 0.45 of the full summon and shows it fully at 0.8', () => {
    const controller = createSummonController();
    controller.start(element, 'full', 'summon', 'low');
    clock.advance(SUMMON_MS.during('full', 0.4));
    expect(Number(element.style.opacity)).toBe(0);
    clock.advance(SUMMON_MS.during('full', 0.45));
    expect(Number(element.style.opacity)).toBe(1);
  });

  it('ends a dismissal at opacity 0 and calls onDone once', () => {
    const controller = createSummonController();
    const done = vi.fn();
    controller.start(element, 'full', 'dismiss', 'low', { onDone: done });
    expect(element.style.opacity).toBe('1');
    clock.advance(SUMMON_MS.afterOut('full'));
    expect(element.style.opacity).toBe('0');
    expect(done).toHaveBeenCalledTimes(1);
    expect(controller.isAnimating()).toBe(false);
    expect(controller.isSessionOpen()).toBe(false);
  });

  it('keeps a delayed page hidden until its delay has passed', () => {
    const controller = createSummonController();
    const delaySeconds = SUMMON_TIMINGS.short.outSeconds;
    controller.start(element, 'short', 'summon', 'low', { delaySeconds });
    clock.advance(delaySeconds * 500);
    expect(element.style.opacity).toBe('0');
    clock.advance(delaySeconds * 500 + SUMMON_MS.during('short', 0.8));
    expect(Number(element.style.opacity)).toBeGreaterThan(0);
  });

  it('lands at once on land(), cancels the pending frame and calls onDone once', () => {
    const controller = createSummonController();
    const done = vi.fn();
    controller.start(element, 'full', 'summon', 'low', { onDone: done });
    controller.land(element);
    expect(element.style.opacity).toBe('');
    expect(element.style.transform).toBe('');
    expect(done).toHaveBeenCalledTimes(1);
    expect(clock.pending()).toBe(0);
    controller.land(element);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('cancels without a callback and leaves no inline pose', () => {
    const controller = createSummonController();
    const done = vi.fn();
    controller.start(element, 'full', 'summon', 'low', { onDone: done });
    controller.cancel(element);
    expect(done).not.toHaveBeenCalled();
    expect(element.style.opacity).toBe('');
    expect(clock.pending()).toBe(0);
    expect(controller.isAnimating()).toBe(false);
  });
});

describe('summonController canvas', () => {
  it('draws nothing at the first frame of the intro, then the aura and the particles, and hides the canvas at the end', () => {
    const { controller, layer } = withLayer();
    expect(layer.style.display).toBe('none');
    controller.start(element, 'full', 'summon', 'low');
    expect(layer.style.display).toBe('block');
    clock.advance(0);
    expect(clock.context.drawImage).not.toHaveBeenCalled();
    clock.advance(SUMMON_MS.during('full', 0.3));
    expect(clock.context.drawImage).toHaveBeenCalled();
    run(INTRO_MS);
    expect(layer.style.display).toBe('block');
    clock.context.clearRect.mockClear();
    controller.start(element, 'full', 'dismiss', 'low');
    run(OUTRO_MS + 100);
    expect(layer.style.display).toBe('none');
    expect(layer.width).toBe(0);
    expect(clock.context.clearRect.mock.calls.length).toBeGreaterThanOrEqual(1);
    clock.context.drawImage.mockClear();
    clock.advance(1000);
    expect(clock.context.drawImage).not.toHaveBeenCalled();
  });

  it('covers only the page rectangle plus the margins, and uses pixel ratio 1 on Low and at most 1.5 otherwise', () => {
    const original = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 3 });
    const { controller, layer } = withLayer();
    controller.start(element, 'full', 'summon', 'low');
    expect(clock.context.setTransform).toHaveBeenLastCalledWith(1, 0, 0, 1, 0, 0);
    expect(parseFloat(layer.style.width)).toBeCloseTo(PAGE.width * 1.36, 6);
    expect(parseFloat(layer.style.height)).toBeCloseTo(PAGE.height * 1.7, 6);
    controller.land(element);
    controller.closeSession();
    controller.start(element, 'full', 'summon', 'high');
    expect(clock.context.setTransform).toHaveBeenLastCalledWith(1.5, 0, 0, 1.5, 0, 0);
    controller.closeSession();
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: original });
  });

  it('lands every page, ends the session and stops drawing when the layer is detached', () => {
    const { controller } = withLayer();
    const done = vi.fn();
    controller.start(element, 'full', 'summon', 'low', { onDone: done });
    controller.detachLayer();
    expect(done).toHaveBeenCalledTimes(1);
    expect(controller.isAnimating()).toBe(false);
    expect(controller.isSessionOpen()).toBe(false);
    expect(element.style.opacity).toBe('');
    clock.context.drawImage.mockClear();
    controller.start(element, 'full', 'summon', 'low');
    run(1000);
    expect(clock.context.drawImage).not.toHaveBeenCalled();
  });

  it('animates the page without a canvas and without a 2D context', () => {
    const controller = createSummonController();
    controller.start(element, 'short', 'summon', 'low');
    clock.advance(SUMMON_MS.during('short', 0.8));
    expect(Number(element.style.opacity)).toBeGreaterThan(0);
    clock.advance(SUMMON_MS.afterIn('short'));
    expect(element.style.opacity).toBe('');
  });
});

describe('summonController source', () => {
  const FRAME_PATH = ['frame', 'step', 'finish', 'applyPose', 'drawMagic', 'clearCanvas', 'anyActive', 'advancePhase', 'loopNeeded', 'request'];

  function frameBodies(): Map<string, ts.Node> {
    const tree = ts.createSourceFile('c.ts', sourceOf('summonController.ts'), ts.ScriptTarget.Latest, true);
    const found = new Map<string, ts.Node>();
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name && FRAME_PATH.includes(node.name.text) && node.body) {
        found.set(node.name.text, node.body);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
  }

  it('finds every function on the frame path', () => {
    expect([...frameBodies().keys()].sort()).toEqual([...FRAME_PATH].sort());
  });

  it('allocates nothing and creates no canvas, gradient or path on the frame path (the two style writes are strings)', () => {
    for (const [name, body] of frameBodies()) {
      const visit = (node: ts.Node): void => {
        expect(ts.isNewExpression(node), `${name}: new`).toBe(false);
        expect(ts.isArrayLiteralExpression(node), `${name}: array`).toBe(false);
        expect(ts.isObjectLiteralExpression(node), `${name}: object`).toBe(false);
        expect(ts.isArrowFunction(node) || ts.isFunctionExpression(node), `${name}: closure`).toBe(false);
        if (ts.isCallExpression(node)) {
          expect(node.expression.getText(), `${name}: call`).not.toMatch(/createElement|getBoundingClientRect|getContext|Gradient|beginPath|Path2D/);
        }
        ts.forEachChild(node, visit);
      };
      visit(body);
    }
  });

  it('reads the clock once per frame', () => {
    const tree = ts.createSourceFile('c.ts', sourceOf('summonController.ts'), ts.ScriptTarget.Latest, true);
    let reads = 0;
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'frame') {
        const inner = (child: ts.Node): void => {
          if (ts.isCallExpression(child) && child.expression.getText() === 'performance.now') reads += 1;
          ts.forEachChild(child, inner);
        };
        inner(node);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    expect(reads).toBe(1);
  });

  it('has no color literal, no amber and no light in the three UI files', () => {
    for (const name of ['summonController.ts', 'SummonLayer.tsx', 'SummonedPage.tsx']) {
      const code = withoutComments(sourceOf(name));
      expect(code, name).not.toBe('');
      expect(code, name).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(code, name).not.toMatch(/\b(rgba?|hsla?)\(/i);
      expect(code, name).not.toMatch(/TOKENS|amber|PointLight|SpotLight|DirectionalLight|castShadow|EffectComposer/i);
      expect(code, name).not.toMatch(/\bember\b/i);
    }
  });

  it('reads the particle budget once per session, outside the frame path', () => {
    const code = withoutComments(sourceOf('summonController.ts'));
    expect(code.match(/\bmagicCount\(/g)).toHaveLength(1);
    for (const [name, body] of frameBodies()) expect(body.getText(), name).not.toMatch(/magicCount|atmosphereBudget/);
  });

  it('uses no timer and keeps the canvas creation out of SummonLayer', () => {
    const controller = withoutComments(sourceOf('summonController.ts'));
    expect(controller).not.toMatch(/setTimeout|setInterval/);
    expect(withoutComments(sourceOf('SummonLayer.tsx'))).not.toMatch(/createElement\(/);
  });
});

describe('summonController streams', () => {
  it('makes one sheet and one aura canvas per session, and draws at most one aura plus one image per particle per frame', () => {
    const made: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = create(tag);
      if (tag === 'canvas') made.push(node as HTMLCanvasElement);
      return node;
    }) as typeof document.createElement);
    const controller = createSummonController();
    const layer = document.createElement('canvas');
    controller.attachLayer(layer);
    expect(made.filter((canvas) => canvas !== layer)).toHaveLength(0);
    controller.start(element, 'full', 'summon', 'low');
    expect(made.filter((canvas) => canvas !== layer)).toHaveLength(2);
    let most = 0;
    for (let i = 0; i < 40; i++) {
      clock.context.drawImage.mockClear();
      clock.advance(50);
      most = Math.max(most, clock.context.drawImage.mock.calls.length);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(magicCount('low', false) + 1);
    controller.start(page(), 'short', 'summon', 'low');
    run(SUMMON_MS.afterIn('short'));
    expect(made.filter((canvas) => canvas !== layer)).toHaveLength(2);
  });

  it('draws one aura image and writes globalAlpha per particle, unquantized, and sets the blend mode once', () => {
    const { controller } = withLayer();
    const alphas = record('globalAlpha');
    const modes = record('globalCompositeOperation');
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS * 0.6);
    clock.context.drawImage.mockClear();
    alphas.length = 0;
    clock.advance(50);
    const calls = clock.context.drawImage.mock.calls;
    expect(calls.length).toBeGreaterThan(1);
    expect(alphas).toHaveLength(calls.length);
    expect(calls.filter((call) => call.length === 5)).toHaveLength(1);
    expect(calls[0]).toHaveLength(5);
    expect(alphas.every((value) => Number(value) > 0 && Number(value) <= 1)).toBe(true);
    expect(alphas.some((value) => Number(value) * 8 !== Math.round(Number(value) * 8))).toBe(true);
    run(INTRO_MS + 500);
    expect(modes).toEqual(['lighter']);
  });

  it('builds to the full pool in the intro, settles to about half and keeps drawing while open', () => {
    const { controller } = withLayer();
    const count = magicCount('low', false);
    controller.start(element, 'full', 'summon', 'low');
    let peak = 0;
    for (let spent = 0; spent < INTRO_MS; spent += 50) {
      clock.context.drawImage.mockClear();
      clock.advance(50);
      peak = Math.max(peak, clock.context.drawImage.mock.calls.length - 1);
    }
    expect(peak).toBeGreaterThanOrEqual(count * 0.85);
    run(1500);
    for (let i = 0; i < 20; i++) {
      clock.context.drawImage.mockClear();
      clock.advance(50);
      const drawn = clock.context.drawImage.mock.calls.length - 1;
      expect(drawn).toBeGreaterThanOrEqual(count * 0.4);
      expect(drawn).toBeLessThanOrEqual(count * 0.6);
    }
  });

  it('skips the intro to the reading level at once, with no replay', () => {
    const { controller } = withLayer();
    const count = magicCount('low', false);
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS * 0.5);
    controller.land(element);
    clock.context.drawImage.mockClear();
    clock.advance(50);
    const drawn = clock.context.drawImage.mock.calls.length - 1;
    expect(drawn).toBeGreaterThanOrEqual(count * 0.4);
    expect(drawn).toBeLessThanOrEqual(count * 0.6);
  });

  it('Feature: graveyard-core, Property 119: A swap starts no burst and no glow', () => {
    const step = fc.integer({ min: 16, max: 90 });
    function session(steps: readonly number[], swaps: ReadonlySet<number>): { frames: string; alphas: (string | number)[] } {
      const { controller } = withLayer();
      const alphas = record('globalAlpha');
      let live = page();
      controller.start(live, 'full', 'summon', 'low');
      const frames: number[] = [];
      steps.forEach((ms, index) => {
        if (swaps.has(index) && index > 0) {
          const retiring = page();
          controller.cancel(live);
          controller.start(retiring, 'short', 'dismiss', 'low');
          live = page();
          controller.start(live, 'short', 'summon', 'low');
        }
        clock.context.drawImage.mockClear();
        clock.advance(ms);
        frames.push(checksum(frameCalls()));
      });
      controller.detachLayer();
      return { frames: JSON.stringify(frames), alphas: [...alphas] };
    }
    fc.assert(
      fc.property(fc.array(step, { minLength: 30, maxLength: 70 }), fc.array(fc.integer({ min: 0, max: 69 }), { maxLength: 8 }), (steps, swapAt) => {
        const plain = session(steps, new Set());
        const swapped = session(steps, new Set(swapAt));
        expect(swapped.frames).toBe(plain.frames);
        expect(swapped.alphas).toEqual(plain.alphas);
      }),
      { numRuns: 100 },
    );
  });

  it('breaks the streams apart in the outro and releases everything once, a second close does nothing', () => {
    const made: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = create(tag);
      if (tag === 'canvas') made.push(node as HTMLCanvasElement);
      return node;
    }) as typeof document.createElement);
    const controller = createSummonController();
    const layer = document.createElement('canvas');
    controller.attachLayer(layer);
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS + 500);
    const sprites = made.filter((canvas) => canvas !== layer);
    expect(sprites).toHaveLength(2);
    const widthWrites: number[] = [];
    for (const canvas of [...sprites, layer]) {
      let width = canvas.width;
      Object.defineProperty(canvas, 'width', {
        configurable: true,
        get: () => width,
        set: (next: number) => {
          widthWrites.push(next);
          width = next;
        },
      });
    }
    controller.start(element, 'full', 'dismiss', 'low');
    clock.context.drawImage.mockClear();
    clock.advance(OUTRO_MS * 0.3);
    expect(clock.context.drawImage).toHaveBeenCalled();
    run(OUTRO_MS + 100);
    expect(widthWrites).toEqual([0, 0, 0]);
    for (const canvas of [...sprites, layer]) expect(canvas.width).toBe(0);
    controller.closeSession();
    controller.detachLayer();
    expect(widthWrites).toEqual([0, 0, 0]);
    expect(clock.pending()).toBe(0);
  });

  it('closes the session on closeSession and makes no sprites without a layer', () => {
    const controller = createSummonController();
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS + 200);
    expect(controller.isSessionOpen()).toBe(true);
    expect(clock.context.drawImage).not.toHaveBeenCalled();
    expect(clock.context.createRadialGradient).not.toHaveBeenCalled();
    controller.closeSession();
    expect(controller.isSessionOpen()).toBe(false);
    expect(clock.pending()).toBe(0);
    controller.closeSession();
  });

  it('writes the page-open signal: true from the intro, false when the outro begins and at the end', () => {
    const { controller } = withLayer();
    expect(getPageOpen()).toBe(false);
    controller.start(element, 'full', 'summon', 'low');
    expect(getPageOpen()).toBe(true);
    run(INTRO_MS + 300);
    expect(getPageOpen()).toBe(true);
    controller.start(element, 'full', 'dismiss', 'low');
    expect(getPageOpen()).toBe(false);
    run(OUTRO_MS + 100);
    expect(getPageOpen()).toBe(false);
    controller.start(element, 'full', 'summon', 'low');
    expect(getPageOpen()).toBe(true);
    controller.closeSession();
    expect(getPageOpen()).toBe(false);
  });

  it('takes the skip first when closing during the intro, so the outro starts from the reading level', () => {
    const { controller } = withLayer();
    const count = magicCount('low', false);
    controller.start(element, 'full', 'summon', 'low');
    run(INTRO_MS * 0.4);
    controller.land(element);
    controller.start(element, 'full', 'dismiss', 'low');
    clock.context.drawImage.mockClear();
    clock.advance(16);
    expect(clock.context.drawImage.mock.calls.length - 1).toBeLessThanOrEqual(count * 0.6);
  });
});
