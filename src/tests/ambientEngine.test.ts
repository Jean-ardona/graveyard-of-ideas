import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeParam {
  value = 1;
  setTargetAtTime = vi.fn((target: number) => {
    this.value = target;
  });
}

class FakeGainNode {
  gain = new FakeParam();
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeSource {
  buffer: { length: number; id?: string } | null = null;
  loop = false;
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stopped = false;
  stop = vi.fn(() => {
    this.stopped = true;
  });
}

class FakeContext {
  static created = 0;
  state = 'suspended';
  sampleRate = 22050;
  currentTime = 0;
  destination = { name: 'destination' };
  gains: FakeGainNode[] = [];
  sources: FakeSource[] = [];
  buffersMade = 0;
  constructor() {
    FakeContext.created += 1;
  }
  resume = vi.fn(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  createGain(): FakeGainNode {
    const gain = new FakeGainNode();
    this.gains.push(gain);
    return gain;
  }
  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createBuffer(_channels: number, length: number): { length: number; getChannelData: () => Float32Array } {
    this.buffersMade += 1;
    const data = new Float32Array(length);
    return { length, getChannelData: () => data };
  }
  decodeAudioData = vi.fn();
}

/** Lets every pending promise settle. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** The modules are loaded again for every test, so the context, the master gain and the engine start fresh. */
async function load() {
  vi.resetModules();
  const context = await import('../ui/audio/audioContext');
  const engine = await import('../ui/audio/audioEngine');
  const ambient = await import('../ui/audio/ambientEngine');
  const cues = await import('../world/atmosphere/cues');
  const catalog = await import('../ui/audio/audioCatalog');
  const synthesis = await import('../ui/audio/soundSynthesis');
  const { appStore } = await import('../store/appStore');
  return { ...context, ...engine, ...ambient, ...cues, ...catalog, ...synthesis, appStore };
}

function context(loaded: { getAudioContext: () => AudioContext | null }): FakeContext {
  return loaded.getAudioContext() as unknown as FakeContext;
}

beforeEach(() => {
  FakeContext.created = 0;
  vi.stubGlobal('AudioContext', FakeContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('../ui/audio/audioCatalog');
  vi.restoreAllMocks();
});

describe('the ambient engine', () => {
  it('is silent and builds nothing before the first click', async () => {
    const { emitCue, getAudioContext } = await load();
    emitCue('thunder');
    await settle();
    expect(FakeContext.created).toBe(0);
    expect(getAudioContext).toBeDefined();
    expect(FakeContext.created).toBe(0);
  });

  it('starts one looping wind at the wind gain when the first click arrives, and resumes the context', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    expect(FakeContext.created).toBe(1);
    expect(fake.state).toBe('running');
    const looping = fake.sources.filter((source) => source.loop);
    expect(looping).toHaveLength(1);
    expect(looping[0]?.start).toHaveBeenCalledTimes(1);
    const windSpec = loaded.soundSpec('wind');
    expect(looping[0]?.buffer?.length).toBe(loaded.sampleCount(windSpec?.synth.seconds ?? 0, fake.sampleRate));
    // The wind rises to 0.3 times its default strength, through its own gain into the master gain.
    const gain = fake.gains[fake.gains.length - 1] as FakeGainNode;
    expect(gain.gain.value).toBeCloseTo(0.3 * 0.6, 12);
    expect(gain.connect).toHaveBeenCalledWith(fake.gains[0]);
  });

  it('starts only once, however many clicks, and builds the wind buffer once', async () => {
    const loaded = await load();
    loaded.startAmbient();
    loaded.startAmbient();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    expect(fake.sources.filter((source) => source.loop)).toHaveLength(1);
    expect(fake.buffersMade).toBe(1);
    expect(loaded.cueListenerCount()).toBe(1);
  });

  it('plays a cue as one sound at its own loudness, alternating the variants', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const before = fake.sources.length;
    loaded.emitCue('thunder');
    await settle();
    loaded.emitCue('thunder');
    await settle();
    loaded.emitCue('thunder');
    await settle();
    const clips = fake.sources.slice(before);
    expect(clips).toHaveLength(3);
    for (const clip of clips) {
      expect(clip.loop).toBe(false);
      expect(clip.start).toHaveBeenCalledTimes(1);
    }
    const first = loaded.soundSpec('thunder-1');
    const second = loaded.soundSpec('thunder-2');
    expect(clips[0]?.buffer?.length).toBe(loaded.sampleCount(first?.synth.seconds ?? 0, fake.sampleRate));
    expect(clips[1]?.buffer?.length).toBe(loaded.sampleCount(second?.synth.seconds ?? 0, fake.sampleRate));
    expect(clips[2]?.buffer).toBe(clips[0]?.buffer);
    // Three clips, two buffers built (plus the wind): each variant is built once.
    expect(fake.buffersMade).toBe(3);
  });

  it('plays a cue quieter in calm mode and with reduced animations', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    loaded.emitCue('thunder');
    await settle();
    const normal = fake.gains[fake.gains.length - 1] as FakeGainNode;
    expect(normal.gain.value).toBeCloseTo(0.7, 12);
    loaded.appStore.getState().setCalmMode(true);
    loaded.emitCue('whisper');
    await settle();
    const calm = fake.gains[fake.gains.length - 1] as FakeGainNode;
    expect(calm.gain.value).toBeCloseTo(0.35 * 0.6, 12);
    loaded.appStore.getState().setCalmMode(false);
    loaded.appStore.getState().setReducedMotion(true);
    loaded.emitCue('thunder');
    await settle();
    expect((fake.gains[fake.gains.length - 1] as FakeGainNode).gain.value).toBeCloseTo(0.35, 12);
  });

  it('follows the mute through the master gain with a short ramp, and the mute never changes what is scheduled', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const master = fake.gains[0] as FakeGainNode;
    expect(master.gain.value).toBe(1);
    loaded.setMuted(true);
    expect(master.gain.setTargetAtTime).toHaveBeenCalledWith(0, fake.currentTime, expect.any(Number));
    expect(master.gain.value).toBe(0);
    const before = fake.sources.length;
    loaded.emitCue('whisper');
    await settle();
    expect(fake.sources).toHaveLength(before + 1);
    loaded.setMuted(false);
    expect(master.gain.value).toBe(1);
  });

  it('starts silent and at once when the saved mute is on', async () => {
    const loaded = await load();
    loaded.appStore.getState().setMuted(true);
    loaded.startAmbient();
    await settle();
    const master = context(loaded).gains[0] as FakeGainNode;
    expect(master.gain.value).toBe(0);
    expect(master.gain.setTargetAtTime).not.toHaveBeenCalled();
  });

  it('sets the wind strength, clamped, and takes a bad number as no wind', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const wind = fake.gains[fake.gains.length - 1] as FakeGainNode;
    loaded.setWindStrength(1);
    expect(wind.gain.value).toBeCloseTo(0.3, 12);
    loaded.setWindStrength(7);
    expect(wind.gain.value).toBeCloseTo(0.3, 12);
    loaded.setWindStrength(Number.NaN);
    expect(wind.gain.value).toBe(0);
    loaded.setWindStrength(0.5);
    expect(wind.gain.value).toBeCloseTo(0.15, 12);
  });

  it('stops everything at once and forgets its listeners, and can start again', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    loaded.emitCue('thunder');
    await settle();
    const fake = context(loaded);
    const sources = [...fake.sources];
    expect(sources.length).toBe(2);
    loaded.stopAmbient();
    for (const source of sources) {
      expect(source.stopped).toBe(true);
      expect(source.disconnect).toHaveBeenCalled();
    }
    expect(loaded.cueListenerCount()).toBe(0);
    loaded.emitCue('thunder');
    await settle();
    expect(fake.sources).toHaveLength(2);
    loaded.startAmbient();
    await settle();
    expect(fake.sources.filter((source) => source.loop && !source.stopped)).toHaveLength(1);
  });

  it('drops a cue that arrives while it is being stopped, and a sound stopped before it loaded stays silent', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const before = fake.sources.length;
    loaded.emitCue('whisper');
    loaded.stopAmbient();
    await settle();
    expect(fake.sources.length).toBe(before);
  });

  it('does nothing, silently, without an audio context or when the browser refuses one', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const without = await load();
    expect(() => without.startAmbient()).not.toThrow();
    without.emitCue('thunder');
    await settle();
    expect(without.cueListenerCount()).toBe(0);
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('refused');
        }
      },
    );
    const refused = await load();
    expect(() => refused.startAmbient()).not.toThrow();
    expect(refused.cueListenerCount()).toBe(0);
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });

  it('survives a context that refuses to make a buffer or a source, with no message', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    const loaded = await load();
    loaded.getAudioContext();
    const fake = context(loaded);
    fake.createBuffer = () => {
      throw new Error('no memory');
    };
    loaded.startAmbient();
    loaded.emitCue('thunder');
    await settle();
    expect(fake.sources).toHaveLength(0);
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });
});

describe('a recorded file in place of a generated sound', () => {
  async function loadWithFile() {
    vi.resetModules();
    vi.doMock('../ui/audio/audioCatalog', async (original) => {
      const real = await original<typeof import('../ui/audio/audioCatalog')>();
      return {
        ...real,
        soundSpec: (id: string) => {
          const spec = real.soundSpec(id as never);
          return id === 'thunder-1' && spec !== undefined ? { ...spec, file: '/audio/fx/thunder_1.ogg' } : spec;
        },
      };
    });
    const ambient = await import('../ui/audio/ambientEngine');
    const audio = await import('../ui/audio/audioContext');
    const cues = await import('../world/atmosphere/cues');
    return { ...ambient, ...audio, ...cues };
  }

  it('plays the decoded file when it can be decoded', async () => {
    const loaded = await loadWithFile();
    const decoded = { length: 4, id: 'decoded' };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
    loaded.getAudioContext();
    const fake = loaded.getAudioContext() as unknown as FakeContext;
    fake.decodeAudioData = vi.fn(async () => decoded);
    loaded.startAmbient();
    await settle();
    loaded.emitCue('thunder');
    await settle();
    expect(fake.sources[fake.sources.length - 1]?.buffer).toBe(decoded);
    expect(fake.decodeAudioData).toHaveBeenCalledTimes(1);
  });

  it('falls back to the generated sound, silently, when the file is missing or cannot be decoded', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
    for (const failure of ['missing', 'rejected', 'undecodable'] as const) {
      const loaded = await loadWithFile();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          if (failure === 'rejected') throw new Error('network');
          return { ok: failure !== 'missing', arrayBuffer: async () => new ArrayBuffer(8) };
        }),
      );
      const fake = loaded.getAudioContext() as unknown as FakeContext;
      fake.decodeAudioData = vi.fn(async () => {
        throw new Error('bad data');
      });
      loaded.startAmbient();
      await settle();
      loaded.emitCue('thunder');
      await settle();
      const clip = fake.sources[fake.sources.length - 1];
      expect(clip?.loop, failure).toBe(false);
      expect(clip?.buffer?.length, failure).toBeGreaterThan(1000);
      loaded.stopAmbient();
    }
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
  });
});
