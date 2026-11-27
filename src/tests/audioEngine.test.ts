import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeGain {
  gain = { value: 1 };
  connect = vi.fn();
}

class FakeSource {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeContext {
  static created = 0;
  state = 'suspended';
  destination = { name: 'destination' };
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  constructor() {
    FakeContext.created += 1;
  }
  resume = vi.fn(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createMediaElementSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
}

/** The modules are loaded again for every test, so the shared audio context and the master gain start fresh. */
async function load() {
  vi.resetModules();
  const context = await import('../ui/audio/audioContext');
  const engine = await import('../ui/audio/audioEngine');
  const { appStore } = await import('../store/appStore');
  return { ...context, ...engine, appStore };
}

function element(): HTMLMediaElement {
  return document.createElement('audio');
}

beforeEach(() => {
  FakeContext.created = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the audio engine with an audio context', () => {
  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeContext);
  });

  it('creates the shared context once and resumes it from the gesture', async () => {
    const { getAudioContext, resumeAudio } = await load();
    resumeAudio();
    resumeAudio();
    expect(FakeContext.created).toBe(1);
    const context = getAudioContext() as unknown as FakeContext;
    expect(context.state).toBe('running');
    expect(context.resume).toHaveBeenCalledTimes(1);
  });

  it('has one master gain, wired to the output, that follows the saved mute', async () => {
    const { getAudioContext, getMasterGain, setMuted, isMuted, appStore } = await load();
    const gain = getMasterGain() as unknown as FakeGain;
    expect(gain).not.toBeNull();
    expect(getMasterGain()).toBe(gain);
    const context = getAudioContext() as unknown as FakeContext;
    expect(gain.connect).toHaveBeenCalledWith(context.destination);
    expect(gain.gain.value).toBe(1);
    setMuted(true);
    expect(isMuted()).toBe(true);
    expect(appStore.getState().data.prefs.muted).toBe(true);
    expect(gain.gain.value).toBe(0);
    setMuted(false);
    expect(gain.gain.value).toBe(1);
  });

  it('starts silent when the saved preference is muted', async () => {
    const { getMasterGain, appStore } = await load();
    appStore.getState().setMuted(true);
    const gain = getMasterGain() as unknown as FakeGain;
    expect(gain.gain.value).toBe(0);
  });

  it('routes an element through the master gain and lets go of it', async () => {
    const { getAudioContext, getMasterGain, routeElement, releaseElement } = await load();
    const target = element();
    const source = routeElement(target);
    const context = getAudioContext() as unknown as FakeContext;
    expect(source).not.toBeNull();
    expect(context.sources).toHaveLength(1);
    expect((source as unknown as FakeSource).connect).toHaveBeenCalledWith(getMasterGain());
    releaseElement(target, source);
    releaseElement(target, source);
    expect((source as unknown as FakeSource).disconnect).toHaveBeenCalled();
  });
});

describe('the audio engine without an audio context', () => {
  it('plays an element on its own and mutes it with its own flag, at once and later', async () => {
    const { getMasterGain, routeElement, releaseElement, setMuted } = await load();
    expect(getMasterGain()).toBeNull();
    const target = element();
    expect(routeElement(target)).toBeNull();
    expect(target.muted).toBe(false);
    setMuted(true);
    expect(target.muted).toBe(true);
    setMuted(false);
    expect(target.muted).toBe(false);
    releaseElement(target, null);
    setMuted(true);
    expect(target.muted).toBe(false);
  });

  it('never throws when the browser refuses an audio context', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('refused');
        }
      },
    );
    const { getAudioContext, resumeAudio, getMasterGain, routeElement } = await load();
    expect(() => resumeAudio()).not.toThrow();
    expect(getAudioContext()).toBeNull();
    expect(getMasterGain()).toBeNull();
    expect(routeElement(element())).toBeNull();
  });
});
