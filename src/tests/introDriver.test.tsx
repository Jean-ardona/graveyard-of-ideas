/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';

const rig = vi.hoisted(() => ({
  frame: null as ((state: unknown, delta: number) => void) | null,
  scene: null as unknown,
  camera: null as unknown,
}));

vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    rig.frame = callback;
  },
  useThree: (selector: (state: { scene: unknown; camera: unknown }) => unknown) =>
    selector({ scene: rig.scene, camera: rig.camera }),
}));

import IntroDriver from '../cinematics/intro/IntroDriver';
import { INTRO_LINES, VOICE_WAIT_SECONDS, fallbackSeconds, voiceUrl } from '../cinematics/intro/introScript';
import { introVoice } from '../cinematics/intro/introVoice';
import { launchIntro } from '../cinematics/introLaunch';
import {
  consumeIntroSkip,
  endIntro,
  getIntroLine,
  getIntroPhase,
  isIntroActive,
  requestIntro,
  requestIntroSkip,
  setIntroLine,
  subscribeIntro,
} from '../cinematics/introSession';
import { currentUiMode } from '../cinematics/resurrectionSession';
import { isCameraClaimed, releaseCamera } from '../interaction/cameraOverride';
import { closeMenu, openMenu } from '../interaction/menuSession';
import { playerSession } from '../interaction/playerSession';
import { attachPointerTarget, getPointerMode } from '../interaction/pointerLock';
import { appStore } from '../store/appStore';
import { isMuted, resetAudioEngine, setMuted } from '../ui/audio/audioEngine';
import { COPY } from '../ui/copy';
import IntroOverlay from '../ui/intro/IntroOverlay';
import GameMenu from '../ui/menu/GameMenu';

const APP = import.meta.glob<string>(['../App.tsx'], { query: '?raw', import: 'default', eager: true });

let lockedElement: Element | null = null;
Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => lockedElement });
Object.defineProperty(document, 'exitPointerLock', {
  configurable: true,
  value: () => {
    lockedElement = null;
    document.dispatchEvent(new Event('pointerlockchange'));
  },
});

type FileMode = 'ready' | 'fail' | 'silent';

/**
 * A stand-in for the browser's audio element: it reports a length (or fails, or says nothing) as soon as
 * it is given a file, plays nothing, and keeps a record of what it was asked to do.
 */
class FakeAudio {
  static instances: FakeAudio[] = [];
  static plays: string[] = [];
  /** What each file does when it is loaded, by line index. */
  static modes: FileMode[] = [];
  /** The length each file reports, by line index. */
  static lengths: number[] = [];
  static playing(): number {
    return FakeAudio.instances.filter((instance) => !instance.paused && !instance.released).length;
  }
  static reset(): void {
    FakeAudio.instances = [];
    FakeAudio.plays = [];
    FakeAudio.modes = [];
    FakeAudio.lengths = [];
  }

  preload = '';
  currentTime = 0;
  paused = true;
  muted = false;
  released = false;
  duration = Number.NaN;
  private file = '';
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor() {
    FakeAudio.instances.push(this);
  }

  get src(): string {
    return this.file;
  }

  set src(value: string) {
    this.file = value;
    const index = Number(/guardian_(\d+)/.exec(value)?.[1] ?? '0') - 1;
    const mode = FakeAudio.modes[index] ?? 'ready';
    if (mode === 'ready') {
      this.duration = FakeAudio.lengths[index] ?? 3;
      this.emit('loadedmetadata');
    } else if (mode === 'fail') {
      this.emit('error');
    }
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  removeAttribute(name: string): void {
    if (name === 'src') {
      this.file = '';
      this.released = true;
    }
  }

  load(): void {
    // Nothing to fetch.
  }

  play(): Promise<void> {
    this.paused = false;
    FakeAudio.plays.push(this.file);
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }

  private emit(type: string): void {
    this.listeners.get(type)?.forEach((listener) => listener());
  }
}

interface FakePointer {
  request: ReturnType<typeof vi.fn>;
  grant: () => void;
  detach: () => void;
}

/** A canvas whose pointer lock works like a browser's. The player starts locked, as after the title screen. */
function fakePointer(): FakePointer {
  const target = document.createElement('div');
  const grant = (): void => {
    lockedElement = target;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  const request = vi.fn(grant);
  Object.assign(target, { requestPointerLock: request });
  const detach = attachPointerTarget(target);
  grant();
  request.mockClear();
  return {
    request,
    grant,
    detach: () => {
      detach();
      lockedElement = null;
    },
  };
}

const START = { x: 3, y: 1.7, z: 31, yaw: 0.4, pitch: -0.1 };

let pointer: FakePointer;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;

function frame(dt: number): void {
  rig.frame?.({}, dt);
}

/** Runs the cinematic frame by frame until it ends. Returns the number of frames it took. */
function playToEnd(): number {
  let frames = 0;
  while (isIntroActive() && frames < 3000) {
    act(() => frame(0.1));
    frames += 1;
  }
  return frames;
}

/** Lets the start-of-intro key guard (one event turn) pass, so the next key counts. */
async function nextTurn(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function key(name: string): void {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
  });
}

function mountDriver(): ReturnType<typeof render> {
  rig.scene = scene;
  rig.camera = camera;
  return render(<IntroDriver />);
}

function expectPlayerPose(): void {
  expect(camera.position.x).toBe(START.x);
  expect(camera.position.y).toBe(START.y);
  expect(camera.position.z).toBe(START.z);
  expect(camera.rotation.y).toBe(START.yaw);
  expect(camera.rotation.x).toBe(START.pitch);
}

interface Recording {
  /** Frame number at which each line started and ended. */
  starts: number[];
  ends: number[];
  frames: number;
  plays: string[];
  /** The largest number of voice files playing at once. */
  overlap: number;
}

/** Plays the whole intro with the driver mounted and records when each line is spoken and what played. */
async function recordFullPlay(): Promise<Recording> {
  const recording: Recording = { starts: [], ends: [], frames: 0, plays: [], overlap: 0 };
  FakeAudio.plays = [];
  const view = mountDriver();
  act(() => void launchIntro());
  await nextTurn();
  let previous = -1;
  for (let step = 0; isIntroActive() && step < 3000; step += 1) {
    act(() => frame(0.1));
    recording.frames += 1;
    recording.overlap = Math.max(recording.overlap, FakeAudio.playing());
    const line = getIntroLine();
    if (line !== previous) {
      if (previous >= 0) recording.ends[previous] = recording.frames;
      if (line >= 0) recording.starts[line] = recording.frames;
      previous = line;
    }
  }
  recording.plays = [...FakeAudio.plays];
  view.unmount();
  endIntro();
  return recording;
}

beforeEach(() => {
  FakeAudio.reset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera();
  camera.rotation.order = 'YXZ';
  camera.position.set(START.x, START.y, START.z);
  camera.rotation.set(START.pitch, START.yaw, 0);
  playerSession.yaw = START.yaw;
  playerSession.pitch = START.pitch;
  releaseCamera();
  endIntro();
  introVoice.dispose();
  resetAudioEngine();
  act(() => {
    appStore.getState().setReducedMotion(false);
    appStore.getState().setCalmMode(false);
    appStore.getState().setIntroSeen(false);
    appStore.getState().setMuted(false);
  });
  pointer = fakePointer();
});

afterEach(() => {
  cleanup();
  endIntro();
  introVoice.dispose();
  releaseCamera();
  pointer.detach();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('intro session and launch', () => {
  it('starts once, saves the seen flag at once and blocks every other mode while it runs', () => {
    expect(appStore.getState().data.prefs.introSeen).toBe(false);
    expect(launchIntro()).toBe(true);
    expect(appStore.getState().data.prefs.introSeen).toBe(true);
    expect(getIntroPhase()).toBe('playing');
    expect(currentUiMode()).toBe('intro');
    expect(launchIntro()).toBe(false);
    expect(openMenu()).toBe(false);
  });

  it('is refused while the menu is open, and does not mark the intro as seen then', () => {
    expect(openMenu()).toBe(true);
    expect(launchIntro()).toBe(false);
    expect(appStore.getState().data.prefs.introSeen).toBe(false);
    closeMenu();
  });

  it('drops a skip request when no intro is active', () => {
    requestIntroSkip();
    expect(consumeIntroSkip()).toBe(false);
    requestIntro();
    requestIntroSkip();
    expect(consumeIntroSkip()).toBe(true);
    expect(consumeIntroSkip()).toBe(false);
  });

  it('starts from the first visit only, and loads only the first voice line ahead', () => {
    const source = Object.values(APP)[0] ?? '';
    expect(source).toMatch(/entrance === 'gone' && !introSeen/);
    expect(source).toMatch(/introVoice\.preload\(0\)/);
    expect(source).not.toMatch(/introVoice\.preload\([1-9]/);
    expect(source).toMatch(/<IntroDriver \/>/);
    expect(source).toMatch(/<IntroOverlay \/>/);
  });
});

describe('IntroDriver', () => {
  it('frees the cursor, claims the camera and plays the seven lines in order to the end', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    mountDriver();
    const seen: number[] = [];
    const unsubscribe = subscribeIntro(() => {
      const line = getIntroLine();
      if (line >= 0 && seen[seen.length - 1] !== line) seen.push(line);
    });
    act(() => void launchIntro());
    expect(isCameraClaimed()).toBe(true);
    expect(getPointerMode()).toBe('released');
    expect(scene.children).toHaveLength(1);
    const orb = scene.children[0] as THREE.Object3D;
    expect(orb.children.some((child) => child instanceof THREE.Points)).toBe(true);
    expect(orb.children.filter((child) => child instanceof THREE.Sprite)).toHaveLength(2);
    await nextTurn();
    const frames = playToEnd();
    unsubscribe();
    expect(frames).toBeGreaterThan(250);
    expect(seen).toEqual(INTRO_LINES.map((_, index) => index));
    expect(getIntroPhase()).toBe('idle');
    expect(isCameraClaimed()).toBe(false);
    expect(scene.children).toHaveLength(0);
    expectPlayerPose();
    expect(pointer.request).toHaveBeenCalled();
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });

  it('moves the camera away from the player while it plays', () => {
    mountDriver();
    act(() => void launchIntro());
    for (let step = 0; step < 40; step += 1) act(() => frame(0.1));
    expect(camera.position.z).toBeLessThan(START.z - 1);
    expect(playerSession.yaw).toBe(START.yaw);
  });

  it.each(['Escape', 'Enter', ' '])('skips on %s from any moment and returns the camera to its start pose', async (name) => {
    for (const frames of [0, 7, 120, 400]) {
      mountDriver();
      act(() => void launchIntro());
      await nextTurn();
      for (let step = 0; step < frames && isIntroActive(); step += 1) act(() => frame(0.1));
      if (isIntroActive()) key(name);
      expect(getIntroPhase()).toBe('idle');
      expect(isCameraClaimed()).toBe(false);
      expect(scene.children).toHaveLength(0);
      expect(FakeAudio.playing()).toBe(0);
      expectPlayerPose();
      cleanup();
      pointer.detach();
      pointer = fakePointer();
      appStore.getState().setIntroSeen(false);
    }
  });

  it('ignores other keys', async () => {
    mountDriver();
    act(() => void launchIntro());
    await nextTurn();
    key('e');
    key('w');
    key('m');
    expect(getIntroPhase()).toBe('playing');
    expect(isCameraClaimed()).toBe(true);
  });

  it('does not let the key press that started it skip it', () => {
    mountDriver();
    act(() => void launchIntro());
    key('Enter');
    expect(getIntroPhase()).toBe('playing');
  });

  it('skips from the Skip button request and asks for the pointer again', async () => {
    mountDriver();
    act(() => void launchIntro());
    await nextTurn();
    for (let step = 0; step < 30; step += 1) act(() => frame(0.1));
    act(() => requestIntroSkip());
    expect(getIntroPhase()).toBe('idle');
    expect(isCameraClaimed()).toBe(false);
    expectPlayerPose();
    expect(pointer.request).toHaveBeenCalled();
  });

  it('keeps the cursor free when a lock that was requested before the intro started lands after it started', () => {
    mountDriver();
    act(() => void launchIntro());
    expect(getPointerMode()).toBe('released');
    act(() => pointer.grant());
    expect(getPointerMode()).toBe('released');
  });

  it('lands on the final state when the canvas goes away in the middle, and never replays', () => {
    const view = mountDriver();
    act(() => void launchIntro());
    for (let step = 0; step < 50; step += 1) act(() => frame(0.1));
    view.unmount();
    expect(getIntroPhase()).toBe('idle');
    expect(isCameraClaimed()).toBe(false);
    expect(scene.children).toHaveLength(0);
    expect(FakeAudio.playing()).toBe(0);
    expectPlayerPose();
    mountDriver();
    expect(getIntroPhase()).toBe('idle');
    expect(scene.children).toHaveLength(0);
  });

  it.each([
    ['reduced animations', () => appStore.getState().setReducedMotion(true)],
    ['calm mode', () => appStore.getState().setCalmMode(true)],
  ])('shows one static message instead of the cinematic with %s, then gives control back', async (_name, enable) => {
    act(() => enable());
    mountDriver();
    act(() => void launchIntro());
    expect(getIntroPhase()).toBe('message');
    expect(isCameraClaimed()).toBe(false);
    expect(scene.children).toHaveLength(0);
    expectPlayerPose();
    act(() => frame(0.1));
    expectPlayerPose();
    expect(FakeAudio.plays).toEqual([]);
    await nextTurn();
    key('Escape');
    expect(getIntroPhase()).toBe('idle');
    expect(pointer.request).toHaveBeenCalled();
  });
});

describe('the guardian voice', () => {
  it('plays each line from its own file, in order, one at a time, and leaves nothing playing', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const recording = await recordFullPlay();
    expect(recording.plays).toEqual(INTRO_LINES.map((_, index) => voiceUrl(index)));
    expect(recording.overlap).toBe(1);
    expect(FakeAudio.playing()).toBe(0);
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });

  it('follows the real length of each file: a line lasts as long as its recording', async () => {
    FakeAudio.lengths = [2, 5.5, 3.3, 4, 6.2, 2.8, 3.9];
    const recording = await recordFullPlay();
    FakeAudio.lengths.forEach((length, index) => {
      const frames = (recording.ends[index] ?? 0) - (recording.starts[index] ?? 0);
      expect(Math.abs(frames * 0.1 - length), `line ${index + 1}`).toBeLessThanOrEqual(0.25);
    });
    // The next line starts after the current one ends plus one breath (0.25 s): a pause, never dead air.
    for (let index = 1; index < INTRO_LINES.length; index += 1) {
      const gap = (recording.starts[index] ?? 0) - (recording.ends[index - 1] ?? 0);
      expect(gap, `before line ${index + 1}`).toBeGreaterThanOrEqual(2);
      expect(gap, `before line ${index + 1}`).toBeLessThanOrEqual(4);
    }
  });

  it('loads only the first file before the cinematic starts, and each other file as the line before it starts', async () => {
    introVoice.preload(0);
    expect(FakeAudio.instances).toHaveLength(1);
    mountDriver();
    act(() => void launchIntro());
    expect(FakeAudio.instances).toHaveLength(1);
    await nextTurn();
    // Up to the start of the first line (30 percent of the way to the gate, 0.78 s) nothing else is asked for.
    for (let step = 0; step < 7; step += 1) act(() => frame(0.1));
    expect(FakeAudio.instances).toHaveLength(1);
    for (let step = 0; step < 3; step += 1) act(() => frame(0.1));
    expect(getIntroLine()).toBe(0);
    expect(FakeAudio.instances).toHaveLength(2);
    expect(FakeAudio.instances[1]?.src).toBe(voiceUrl(1));
    for (let step = 0; step < 50; step += 1) act(() => frame(0.1));
    expect(FakeAudio.instances.length).toBeLessThan(INTRO_LINES.length);
  });

  it('goes on in silence, with a length from the text, when a file fails to load', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    FakeAudio.modes = ['ready', 'ready', 'fail'];
    const recording = await recordFullPlay();
    expect(recording.plays).toEqual(INTRO_LINES.map((_, index) => voiceUrl(index)).filter((_, index) => index !== 2));
    const text = INTRO_LINES[2]?.text ?? '';
    const frames = (recording.ends[2] ?? 0) - (recording.starts[2] ?? 0);
    expect(Math.abs(frames * 0.1 - fallbackSeconds(text))).toBeLessThanOrEqual(0.25);
    expect(recording.starts).toHaveLength(7);
    expect(FakeAudio.playing()).toBe(0);
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });

  it('does not hold the intro for ever when a file never reports a length', async () => {
    const baseline = await recordFullPlay();
    FakeAudio.reset();
    FakeAudio.modes = ['ready', 'silent'];
    const slow = await recordFullPlay();
    expect(slow.starts).toHaveLength(7);
    expect(slow.plays).not.toContain(voiceUrl(1));
    const extra = (slow.frames - baseline.frames) * 0.1;
    expect(extra).toBeGreaterThan(VOICE_WAIT_SECONDS - 0.3);
    expect(extra).toBeLessThan(VOICE_WAIT_SECONDS + 1);
  });

  it('Feature: guardian-voice, Property 6: mute changes the loudness only, never the timeline', async () => {
    const loud = await recordFullPlay();
    endIntro();
    FakeAudio.reset();
    act(() => setMuted(true));
    expect(isMuted()).toBe(true);
    const quiet = await recordFullPlay();
    expect(quiet.starts).toEqual(loud.starts);
    expect(quiet.ends).toEqual(loud.ends);
    expect(quiet.frames).toBe(loud.frames);
    expect(quiet.plays).toEqual(loud.plays);
    expect(FakeAudio.instances.every((instance) => instance.muted)).toBe(true);
  });

  it('stops the sound at once and hides the subtitle on a skip, from any moment', async () => {
    render(<IntroOverlay />);
    for (const name of ['Escape', 'Enter', ' ']) {
      mountDriver();
      act(() => void launchIntro());
      await nextTurn();
      for (let step = 0; step < 25; step += 1) act(() => frame(0.1));
      expect(getIntroLine()).toBe(0);
      expect(FakeAudio.playing()).toBe(1);
      expect(screen.getByText(INTRO_LINES[0]?.text ?? '')).toBeTruthy();
      key(name);
      expect(FakeAudio.playing()).toBe(0);
      expect(getIntroPhase()).toBe('idle');
      expect(screen.queryByText(INTRO_LINES[0]?.text ?? '')).toBeNull();
      cleanup();
      render(<IntroOverlay />);
      FakeAudio.reset();
      introVoice.dispose();
      appStore.getState().setIntroSeen(false);
    }
  });

  it('stops the sound at once on the Skip button and when the canvas goes away', async () => {
    const view = mountDriver();
    act(() => void launchIntro());
    await nextTurn();
    for (let step = 0; step < 25; step += 1) act(() => frame(0.1));
    expect(FakeAudio.playing()).toBe(1);
    act(() => requestIntroSkip());
    expect(FakeAudio.playing()).toBe(0);
    view.unmount();
    FakeAudio.reset();
    const second = mountDriver();
    act(() => void launchIntro());
    await nextTurn();
    for (let step = 0; step < 25; step += 1) act(() => frame(0.1));
    expect(FakeAudio.playing()).toBe(1);
    second.unmount();
    expect(FakeAudio.playing()).toBe(0);
  });

  it('releases every audio element when the intro ends', async () => {
    const recording = await recordFullPlay();
    expect(recording.frames).toBeGreaterThan(250);
    expect(FakeAudio.instances.length).toBeGreaterThan(0);
    expect(FakeAudio.instances.every((instance) => instance.released && instance.paused)).toBe(true);
  });
});

describe('IntroOverlay', () => {
  it('renders nothing while idle', () => {
    const { container } = render(<IntroOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it('shows the Skip and Mute buttons for the whole intro and the subtitle of the spoken line, which fades', () => {
    act(() => void requestIntro());
    render(<IntroOverlay />);
    const skip = screen.getByRole('button', { name: COPY.intro.skipLabel });
    expect(skip).toBeTruthy();
    expect(screen.getByRole('button', { name: COPY.intro.muteLabel })).toBeTruthy();
    expect(screen.queryByText(INTRO_LINES[0]?.text ?? '')).toBeNull();
    act(() => setIntroLine(0));
    const subtitle = screen.getByText(INTRO_LINES[0]?.text ?? '') as HTMLElement;
    expect(subtitle.style.opacity).toBe('1');
    expect(subtitle.style.transitionDuration).toBe('500ms');
    act(() => setIntroLine(-1));
    expect((screen.getByText(INTRO_LINES[0]?.text ?? '') as HTMLElement).style.opacity).toBe('0');
    expect(screen.getByRole('button', { name: COPY.intro.skipLabel })).toBe(skip);
    fireEvent.click(skip);
    expect(consumeIntroSkip()).toBe(true);
  });

  it('has no fade with reduced animations or calm mode', () => {
    act(() => appStore.getState().setReducedMotion(true));
    act(() => void requestIntro());
    render(<IntroOverlay />);
    act(() => setIntroLine(3));
    expect((screen.getByText(INTRO_LINES[3]?.text ?? '') as HTMLElement).style.transitionDuration).toBe('0ms');
  });

  it('mutes and unmutes from its button, and the choice is saved', () => {
    act(() => void requestIntro());
    render(<IntroOverlay />);
    fireEvent.click(screen.getByRole('button', { name: COPY.intro.muteLabel }));
    expect(isMuted()).toBe(true);
    expect(appStore.getState().data.prefs.muted).toBe(true);
    const unmute = screen.getByRole('button', { name: COPY.intro.unmuteLabel });
    expect(unmute.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(unmute);
    expect(isMuted()).toBe(false);
  });

  it('shows the static message with a Continue button for the reduced path', () => {
    act(() => appStore.getState().setReducedMotion(true));
    mountDriver();
    render(<IntroOverlay />);
    act(() => void launchIntro());
    expect(getIntroPhase()).toBe('message');
    expect(screen.getByText(COPY.intro.message)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: COPY.intro.continue }));
    expect(getIntroPhase()).toBe('idle');
  });
});

describe('the menu', () => {
  it('replays the intro: it closes the menu and starts again, even after it was seen', () => {
    act(() => appStore.getState().setIntroSeen(true));
    render(<GameMenu available onPlain={() => undefined} />);
    act(() => void openMenu());
    fireEvent.click(screen.getByRole('button', { name: COPY.menu.replayIntro }));
    expect(getIntroPhase()).toBe('playing');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('mutes the sound with a switch that keeps its state', () => {
    render(<GameMenu available onPlain={() => undefined} />);
    act(() => void openMenu());
    const mute = screen.getByRole('switch', { name: COPY.menu.mute });
    expect(mute.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(mute);
    expect(isMuted()).toBe(true);
    expect(screen.getByRole('switch', { name: COPY.menu.mute }).getAttribute('aria-checked')).toBe('true');
  });
});
