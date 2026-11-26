import type { QualityLevel } from '../../domain/types';
import { MAX_FRAME_DELTA } from '../../interaction/sceneFreeze';
import { createMagicSprites, MAGIC_CELL } from './magicSprites';
import type { MagicSprites } from './magicSprites';
import { createMagicBuffer, createStreamState, magicCount, streamState, writeMagic } from './pageMagic';
import type { StreamPhase } from './pageMagic';
import { setPageOpen } from './pageOpenSignal';
import { summonDurations, writePagePose } from './pageSummon';
import type { PagePose } from './pageSummon';
import { STREAM_LOOK, SUMMON_TIMINGS } from './summonTimings';
import type { SummonDirection, SummonKind } from './summonTimings';

/**
 * The one animation loop of the page summon. It owns the clock (one `performance.now()` read per frame),
 * the page streams of a session and the single 2D canvas they are drawn on, and writes only two strings per
 * page and frame: `transform` and `opacity`. Presentation only: nothing here reads or writes the store or
 * the ritual machine.
 *
 * A session starts at the first full summon of a group of pages, keeps its streams flowing across page turns
 * (a short summon or dismissal only moves a page), and ends when the full dismissal lands. The loop runs
 * while a page animates or a session draws, pauses while the tab is hidden and stops when neither is true.
 */
const MAX_SLOTS = 4;
const MAX_PIXEL_RATIO = 1.5;
/** A page rectangle that moved less than this many pixels is the same rectangle. */
const RECT_EPSILON = 0.5;

export interface SummonStartOptions {
  /** Seconds to wait before the animation clock starts (a summoned page stays hidden meanwhile). */
  delaySeconds?: number;
  /** Called once when the animation ends or is landed. Not called by `cancel`. */
  onDone?: () => void;
}

export interface SummonController {
  /** Starts animating `element` and writes its first pose at once. Restarts it if it already animates. */
  start(
    element: HTMLElement,
    kind: SummonKind,
    direction: SummonDirection,
    quality: QualityLevel,
    options?: SummonStartOptions,
  ): void;
  /** Jumps `element` to the end of its animation and calls its `onDone`. Does nothing for an idle element. */
  land(element: HTMLElement): void;
  /** Stops animating `element` and removes its inline pose, without calling `onDone`. */
  cancel(element: HTMLElement): void;
  /** True while at least one page pose animates. */
  isAnimating(): boolean;
  /** True from the start of the intro to the end of the outro. */
  isSessionOpen(): boolean;
  /** Ends the session at once (the page group went away). Does nothing when none is open. */
  closeSession(): void;
  /** Registers the layer canvas. Without one, pages still animate and no particles are drawn. */
  attachLayer(canvas: HTMLCanvasElement): void;
  /** Lands every page, ends the session, then releases the layer canvas, its context and the sprites. */
  detachLayer(): void;
}

interface Slot {
  active: boolean;
  element: HTMLElement | null;
  kind: SummonKind;
  direction: SummonDirection;
  quality: QualityLevel;
  startMs: number;
  durationSeconds: number;
  /** Page rectangle in viewport pixels, measured when the animation starts. */
  left: number;
  top: number;
  width: number;
  height: number;
  onDone: (() => void) | null;
}

function createSlot(): Slot {
  return {
    active: false,
    element: null,
    kind: 'full',
    direction: 'summon',
    quality: 'low',
    startMs: 0,
    durationSeconds: 0,
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    onDone: null,
  };
}

export function createSummonController(): SummonController {
  const slots: Slot[] = [];
  for (let i = 0; i < MAX_SLOTS; i++) slots.push(createSlot());
  const pose: PagePose = { opacity: 1, offsetY: 0, tilt: 0, scale: 1 };
  const buffer = createMagicBuffer();
  const state = createStreamState();
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;
  let sprites: MagicSprites | null = null;
  let frameId = 0;
  let resizeListening = false;
  let visibilityListening = false;
  let hiddenPaused = false;
  let dirty = false;
  let originX = 0;
  let originY = 0;
  let cssWidth = 0;
  let cssHeight = 0;
  // The session.
  let sessionOpen = false;
  let phase: StreamPhase = 'reading';
  let phaseClock = 0;
  let streamClock = 0;
  let lastNow = 0;
  /** Particles of the session pool, read from the budget once when the session starts, and those drawn. */
  let pool = 0;
  let particles = 0;
  let sessionQuality: QualityLevel = 'low';
  let liveElement: HTMLElement | null = null;
  let pageLeft = 0;
  let pageTop = 0;
  let pageWidth = 1;
  let pageHeight = 1;

  function anyActive(): boolean {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i]?.active) return true;
    }
    return false;
  }

  function loopNeeded(): boolean {
    return anyActive() || (sessionOpen && sprites !== null);
  }

  function slotOf(element: HTMLElement): Slot | null {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot !== undefined && slot.active && slot.element === element) return slot;
    }
    return null;
  }

  function request(): void {
    if (frameId === 0 && !hiddenPaused) frameId = requestAnimationFrame(frame);
  }

  /** The two per-frame style writes. */
  function applyPose(element: HTMLElement): void {
    element.style.transform = `translateY(${pose.offsetY}px) rotateX(${pose.tilt}deg) scale(${pose.scale})`;
    element.style.opacity = `${pose.opacity}`;
  }

  function clearCanvas(): void {
    if (context === null || !dirty) return;
    context.clearRect(0, 0, cssWidth, cssHeight);
    dirty = false;
  }

  /** One aura `drawImage`, then one `drawImage` per active particle, each with its own `globalAlpha`. */
  function drawMagic(): void {
    if (context === null || sprites === null) return;
    const shiftX = pageLeft - originX;
    const shiftY = pageTop - originY;
    if (state.aura > 0) {
      const auraWidth = pageWidth * STREAM_LOOK.auraScale;
      const auraHeight = pageHeight * STREAM_LOOK.auraScale;
      context.globalAlpha = state.aura * STREAM_LOOK.auraAlpha;
      context.drawImage(sprites.aura, shiftX + (pageWidth - auraWidth) / 2, shiftY + (pageHeight - auraHeight) / 2, auraWidth, auraHeight);
      dirty = true;
    }
    const count = particles;
    const active = writeMagic(streamClock, state, pageWidth, pageHeight, count, buffer);
    if (active === 0) return;
    for (let i = 0; i < count; i++) {
      const alpha = buffer.alpha[i] ?? 0;
      if (!(alpha > 0)) continue;
      const size = buffer.size[i] ?? 0;
      context.globalAlpha = alpha;
      context.drawImage(
        sprites.sheet,
        sprites.cellX(buffer.variant[i] ?? 0),
        0,
        MAGIC_CELL,
        MAGIC_CELL,
        shiftX + (buffer.x[i] ?? 0) - size / 2,
        shiftY + (buffer.y[i] ?? 0) - size / 2,
        size,
        size,
      );
    }
    dirty = true;
  }

  /** Moves the session from the intro to the reading level, and ends it when the outro is over. */
  function advancePhase(): void {
    if (phase === 'intro' && phaseClock >= SUMMON_TIMINGS.full.inSeconds) {
      phase = 'reading';
      phaseClock = 0;
    } else if (phase === 'outro' && phaseClock >= SUMMON_TIMINGS.full.outSeconds) {
      endSession();
    }
  }

  /**
   * Ends a slot: a summon drops its inline pose, a dismissal keeps the invisible final pose. Then `onDone`.
   * A skip of the full summon puts the streams at the reading level; a landed full dismissal ends the session.
   */
  function finish(slot: Slot, skipped: boolean): void {
    const element = slot.element;
    const done = slot.onDone;
    slot.active = false;
    slot.element = null;
    slot.onDone = null;
    if (element !== null) {
      if (slot.direction === 'summon') {
        element.style.removeProperty('transform');
        element.style.removeProperty('opacity');
      } else {
        writePagePose('dismiss', slot.kind, slot.durationSeconds, false, pose);
        applyPose(element);
      }
    }
    if (sessionOpen && slot.kind === 'full') {
      if (slot.direction === 'dismiss') endSession();
      else if (skipped && phase === 'intro') {
        phase = 'reading';
        phaseClock = 0;
      }
    }
    if (done !== null) done();
  }

  function step(slot: Slot, now: number): void {
    const t = (now - slot.startMs) / 1000;
    if (t >= slot.durationSeconds) {
      finish(slot, false);
      return;
    }
    const element = slot.element;
    if (element === null) return;
    writePagePose(slot.direction, slot.kind, t, false, pose);
    applyPose(element);
  }

  function frame(): void {
    frameId = 0;
    const now = performance.now();
    clearCanvas();
    if (sessionOpen) {
      let delta = (now - lastNow) / 1000;
      if (!(delta > 0)) delta = 0;
      else if (delta > MAX_FRAME_DELTA) delta = MAX_FRAME_DELTA;
      phaseClock += delta;
      advancePhase();
      if (sessionOpen) {
        streamState(phase, phaseClock, false, state);
        streamClock += delta * state.speed;
      }
    }
    lastNow = now;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot !== undefined && slot.active) step(slot, now);
    }
    if (sessionOpen) drawMagic();
    if (loopNeeded()) request();
    else settle();
  }

  /** Measures the page rectangle. `offsetY` is the vertical shift of the pose currently applied. */
  function measure(slot: Slot, element: HTMLElement, offsetY: number): void {
    const rect = element.getBoundingClientRect();
    slot.width = element.offsetWidth || rect.width;
    slot.height = element.offsetHeight || rect.height;
    slot.left = rect.left + (rect.width - slot.width) / 2;
    slot.top = rect.bottom - slot.height - offsetY;
  }

  /** Sizes and places the canvas over the page rectangle plus the margins of the streams. */
  function layout(): void {
    if (canvas === null || context === null || sprites === null) return;
    originX = pageLeft - STREAM_LOOK.marginSide * pageWidth;
    originY = pageTop - STREAM_LOOK.marginTop * pageHeight;
    cssWidth = pageWidth * (1 + 2 * STREAM_LOOK.marginSide);
    cssHeight = pageHeight * (1 + STREAM_LOOK.marginTop + STREAM_LOOK.marginBottom);
    const ratio = sessionQuality === 'low' ? 1 : Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    canvas.style.left = `${originX}px`;
    canvas.style.top = `${originY}px`;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    canvas.width = Math.ceil(cssWidth * ratio);
    canvas.height = Math.ceil(cssHeight * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Resizing a canvas resets its context state, so the blend mode is set here, once per layout.
    context.globalCompositeOperation = 'lighter';
    canvas.style.display = 'block';
    dirty = false;
  }

  /** Takes the rectangle of a measured slot as the page rectangle of the session and re-lays the canvas if it moved. */
  function adoptRect(slot: Slot): void {
    const moved =
      Math.abs(slot.left - pageLeft) > RECT_EPSILON ||
      Math.abs(slot.top - pageTop) > RECT_EPSILON ||
      Math.abs(slot.width - pageWidth) > RECT_EPSILON ||
      Math.abs(slot.height - pageHeight) > RECT_EPSILON;
    if (!moved) return;
    pageLeft = slot.left;
    pageTop = slot.top;
    pageWidth = slot.width;
    pageHeight = slot.height;
    layout();
  }

  function onResize(): void {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot !== undefined && slot.active && slot.element !== null) measure(slot, slot.element, 0);
    }
    if (sessionOpen && liveElement !== null) {
      const live = slotOf(liveElement);
      if (live !== null) adoptRect(live);
      else {
        const rect = liveElement.getBoundingClientRect();
        const width = liveElement.offsetWidth || rect.width;
        const height = liveElement.offsetHeight || rect.height;
        pageLeft = rect.left + (rect.width - width) / 2;
        pageTop = rect.bottom - height;
        pageWidth = width;
        pageHeight = height;
        layout();
      }
    }
  }

  /** Pauses the loop while the tab is hidden (the clock is kept) and resumes it, with a fresh frame time, when visible. */
  function onVisibility(): void {
    if (document.hidden) {
      hiddenPaused = true;
      if (frameId !== 0) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      return;
    }
    hiddenPaused = false;
    lastNow = performance.now();
    if (loopNeeded()) request();
  }

  /** The resize listener lives while a page animates or a session is open. */
  function syncResizeListener(): void {
    const needed = sessionOpen || anyActive();
    if (needed && !resizeListening) {
      window.addEventListener('resize', onResize);
      resizeListening = true;
    } else if (!needed && resizeListening) {
      window.removeEventListener('resize', onResize);
      resizeListening = false;
    }
  }

  /** Idle: no frame request, and the canvas is cleared once and hidden. */
  function settle(): void {
    if (frameId !== 0) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
    syncResizeListener();
    if (!sessionOpen && context !== null && canvas !== null) {
      context.clearRect(0, 0, cssWidth, cssHeight);
      canvas.style.display = 'none';
      dirty = false;
    }
  }

  function beginSession(slot: Slot, first: StreamPhase): void {
    sessionOpen = true;
    phase = first;
    phaseClock = 0;
    streamClock = 0;
    lastNow = performance.now();
    sessionQuality = slot.quality;
    liveElement = slot.element;
    pageLeft = slot.left;
    pageTop = slot.top;
    pageWidth = slot.width;
    pageHeight = slot.height;
    hiddenPaused = typeof document !== 'undefined' && document.hidden === true;
    pool = magicCount(slot.quality, false);
    sprites = context === null ? null : createMagicSprites();
    particles = sprites === null ? 0 : pool;
    streamState(phase, 0, false, state);
    if (!visibilityListening) {
      document.addEventListener('visibilitychange', onVisibility);
      visibilityListening = true;
    }
    setPageOpen(first !== 'outro');
    layout();
  }

  /** Releases the sprites, the listeners and the canvas pixels. A second call does nothing. */
  function endSession(): void {
    if (!sessionOpen) return;
    sessionOpen = false;
    setPageOpen(false);
    liveElement = null;
    phase = 'reading';
    phaseClock = 0;
    streamClock = 0;
    streamState('reading', 0, true, state);
    if (visibilityListening) {
      document.removeEventListener('visibilitychange', onVisibility);
      visibilityListening = false;
    }
    sprites?.dispose();
    sprites = null;
    particles = 0;
    pool = 0;
    if (context !== null && canvas !== null) {
      context.clearRect(0, 0, cssWidth, cssHeight);
      canvas.style.display = 'none';
      canvas.width = 0;
      canvas.height = 0;
    }
    dirty = false;
    if (!anyActive() && frameId !== 0) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
    syncResizeListener();
  }

  /** Applies the session effect of a start: the intro of a full summon, the outro of a full dismissal. */
  function sessionStart(slot: Slot, element: HTMLElement, kind: SummonKind, direction: SummonDirection): void {
    if (kind === 'full' && direction === 'dismiss') {
      if (!sessionOpen) beginSession(slot, 'outro');
      else {
        // Closing during the intro takes the skip first, so the outro starts from the reading level.
        phase = 'outro';
        phaseClock = 0;
        setPageOpen(false);
        adoptRect(slot);
      }
      return;
    }
    if (direction !== 'summon') return;
    if (kind === 'full' && (!sessionOpen || phase === 'outro')) {
      if (sessionOpen && phase === 'outro') {
        phase = 'intro';
        phaseClock = 0;
        setPageOpen(true);
        liveElement = element;
        adoptRect(slot);
      } else {
        beginSession(slot, 'intro');
      }
      return;
    }
    if (sessionOpen) {
      // A page turn: the page moves, the streams and the aura do not. Only the rectangle is read again.
      liveElement = element;
      adoptRect(slot);
    }
  }

  function start(
    element: HTMLElement,
    kind: SummonKind,
    direction: SummonDirection,
    quality: QualityLevel,
    options?: SummonStartOptions,
  ): void {
    const previous = slotOf(element);
    if (previous !== null) {
      previous.active = false;
      previous.element = null;
      previous.onDone = null;
    }
    let slot = slots.find((candidate) => !candidate.active);
    if (slot === undefined) {
      slot = slots[0] as Slot;
      finish(slot, true);
    }
    const delay = options?.delaySeconds ?? 0;
    const durations = summonDurations(kind, false);
    slot.active = true;
    slot.element = element;
    slot.kind = kind;
    slot.direction = direction;
    slot.quality = quality;
    slot.startMs = performance.now() + (delay > 0 ? delay * 1000 : 0);
    slot.durationSeconds = direction === 'summon' ? durations.inSeconds : durations.outSeconds;
    slot.onDone = options?.onDone ?? null;
    writePagePose(direction, kind, delay > 0 ? -delay : 0, false, pose);
    applyPose(element);
    measure(slot, element, pose.offsetY);
    sessionStart(slot, element, kind, direction);
    syncResizeListener();
    if (loopNeeded()) request();
  }

  function land(element: HTMLElement): void {
    const slot = slotOf(element);
    if (slot === null) return;
    finish(slot, true);
    if (!loopNeeded()) settle();
    else syncResizeListener();
  }

  function cancel(element: HTMLElement): void {
    const slot = slotOf(element);
    if (slot === null) return;
    slot.active = false;
    slot.element = null;
    slot.onDone = null;
    element.style.removeProperty('transform');
    element.style.removeProperty('opacity');
    if (!loopNeeded()) settle();
    else syncResizeListener();
  }

  function closeSession(): void {
    endSession();
    if (!loopNeeded()) settle();
  }

  function attachLayer(next: HTMLCanvasElement): void {
    canvas = next;
    context = next.getContext('2d');
    next.style.display = 'none';
    if (sessionOpen && context !== null) {
      sprites = createMagicSprites();
      particles = sprites === null ? 0 : pool;
      layout();
      if (loopNeeded()) request();
    }
  }

  function detachLayer(): void {
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot !== undefined && slot.active) finish(slot, true);
    }
    endSession();
    settle();
    if (canvas !== null && canvas.width !== 0) {
      canvas.width = 0;
      canvas.height = 0;
    }
    canvas = null;
    context = null;
    sprites = null;
  }

  return {
    start,
    land,
    cancel,
    isAnimating: anyActive,
    isSessionOpen: () => sessionOpen,
    closeSession,
    attachLayer,
    detachLayer,
  };
}

export const summonController: SummonController = createSummonController();
