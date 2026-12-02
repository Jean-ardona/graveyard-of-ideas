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
  buffer: { id?: string } | null = null;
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

class FakeElementSource {
  connect = vi.fn();
  disconnect = vi.fn();
}

/** A stand-in for `Audio`: records its file and whether it plays. */
class FakeAudio {
  static made: FakeAudio[] = [];
  loop = false;
  preload = '';
  playing = false;
  constructor(public src: string) {
    FakeAudio.made.push(this);
  }
  play = vi.fn(() => {
    this.playing = true;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.playing = false;
  });
  removeAttribute = vi.fn();
  load = vi.fn();
}

class FakeContext {
  static created = 0;
  state = 'suspended';
  sampleRate = 22050;
  currentTime = 0;
  destination = { name: 'destination' };
  gains: FakeGainNode[] = [];
  sources: FakeSource[] = [];
  elementSources: FakeElementSource[] = [];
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
  createMediaElementSource(): FakeElementSource {
    const source = new FakeElementSource();
    this.elementSources.push(source);
    return source;
  }
  /** Decodes to a buffer named after the file, so a test can tell which recording played. */
  decodeAudioData = vi.fn(async (data: ArrayBuffer & { url?: string }) => ({ id: data.url }));
}

/** A fetch that answers every file under /audio/sfx/ with bytes that remember their URL. */
function fakeFetch(failing: readonly string[] = []) {
  return vi.fn(async (url: string) => {
    if (failing.includes(url)) return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, arrayBuffer: async () => Object.assign(new ArrayBuffer(8), { url }) };
  });
}

/** Lets every pending promise settle. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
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
  const { appStore } = await import('../store/appStore');
  return { ...context, ...engine, ...ambient, ...cues, ...catalog, appStore };
}

function context(loaded: { getAudioContext: () => AudioContext | null }): FakeContext {
  return loaded.getAudioContext() as unknown as FakeContext;
}

/** The one-shot clips played so far (the background is an element, not a buffer source). */
function clips(fake: FakeContext): FakeSource[] {
  return fake.sources;
}

beforeEach(() => {
  FakeContext.created = 0;
  FakeAudio.made = [];
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('fetch', fakeFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the sound engine', () => {
  it('is silent, loads nothing and builds nothing before the first click', async () => {
    const { emitCue } = await load();
    emitCue('thunder');
    await settle();
    expect(FakeContext.created).toBe(0);
    expect(FakeAudio.made).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('streams the background loop from the first click through its own low gain, and loads every recording once', async () => {
    const loaded = await load();
    loaded.startAmbient();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    expect(fake.state).toBe('running');
    expect(FakeAudio.made).toHaveLength(1);
    const element = FakeAudio.made[0] as FakeAudio;
    expect(element.src).toBe(loaded.BACKGROUND.file);
    expect(element.loop).toBe(true);
    expect(element.playing).toBe(true);
    expect(fake.elementSources).toHaveLength(1);
    const backgroundGain = fake.gains[1] as FakeGainNode;
    expect(backgroundGain.gain.value).toBeCloseTo(loaded.BACKGROUND.baseGain, 12);
    expect(backgroundGain.connect).toHaveBeenCalledWith(fake.gains[0]);
    // Every one-shot recording is fetched once, ahead, and nothing is generated.
    expect(fetch).toHaveBeenCalledTimes(loaded.SOUNDS.length);
    for (const sound of loaded.SOUNDS) expect(fetch).toHaveBeenCalledWith(sound.file);
    expect(clips(fake)).toHaveLength(0);
    expect(loaded.cueListenerCount()).toBe(1);
  });

  it('plays each cue as its own recording, once per cue, at its own loudness', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const cases = [
      ['thunder', 'thunder'],
      ['ghosts', 'ghosts'],
      ['ghostReleased', 'ghostReleased'],
      ['bookClose', 'bookClose'],
      ['footstepGrass', 'footstepGrass'],
      ['footstepPath', 'footstepPath'],
    ] as const;
    for (const [cue, id] of cases) {
      const before = clips(fake).length;
      loaded.emitCue(cue);
      await settle();
      const clip = clips(fake)[before];
      const spec = loaded.soundSpec(id);
      expect(clips(fake), cue).toHaveLength(before + 1);
      expect(clip?.buffer?.id, cue).toBe(spec?.file);
      expect(clip?.loop, cue).toBe(false);
      expect((fake.gains[fake.gains.length - 1] as FakeGainNode).gain.value, cue).toBeCloseTo(spec?.baseGain ?? -1, 12);
    }
    // Decoded once each, however often they play.
    loaded.emitCue('footstepGrass');
    await settle();
    expect(fetch).toHaveBeenCalledTimes(loaded.SOUNDS.length);
  });

  it('plays nothing for a whisper: it has no recording', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    loaded.emitCue('whisper');
    await settle();
    expect(clips(fake)).toHaveLength(0);
    expect(loaded.CUE_SOUNDS.whisper).toBeNull();
  });

  it('keeps the distant ghosts low, well under the other sounds', async () => {
    const loaded = await load();
    const ghosts = loaded.soundSpec('ghosts')?.baseGain ?? 1;
    expect(ghosts).toBeLessThanOrEqual(0.2);
    for (const sound of loaded.SOUNDS) if (!sound.id.startsWith('footstep') && sound.id !== 'ghosts') expect(sound.baseGain).toBeGreaterThan(ghosts);
  });

  it('plays the sudden sounds quieter in calm mode and with reduced animations, and scales a thunder by its distance', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const thunder = loaded.soundSpec('thunder');
    loaded.emitCue('thunder', 0.5);
    await settle();
    expect((fake.gains[fake.gains.length - 1] as FakeGainNode).gain.value).toBeCloseTo((thunder?.baseGain ?? 0) * 0.5, 12);
    loaded.appStore.getState().setCalmMode(true);
    loaded.emitCue('thunder');
    await settle();
    expect((fake.gains[fake.gains.length - 1] as FakeGainNode).gain.value).toBeCloseTo((thunder?.baseGain ?? 0) * (thunder?.gentleScale ?? 0), 12);
    loaded.appStore.getState().setCalmMode(false);
  });

  it('cuts a cancelled sound at once, and a sound cancelled before it loaded stays silent', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    loaded.emitCue('ghostReleased');
    await settle();
    const clip = clips(fake)[0] as FakeSource;
    loaded.cancelCue('ghostReleased');
    expect(clip.stop).toHaveBeenCalled();
    const before = clips(fake).length;
    loaded.emitCue('ghostReleased');
    loaded.cancelCue('ghostReleased');
    await settle();
    expect(clips(fake)).toHaveLength(before);
  });

  it('follows the mute through the master gain, and the mute never changes what is scheduled', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    const fake = context(loaded);
    const master = fake.gains[0] as FakeGainNode;
    loaded.setMuted(true);
    expect(master.gain.value).toBe(0);
    loaded.emitCue('footstepPath');
    await settle();
    expect(clips(fake)).toHaveLength(1);
    loaded.setMuted(false);
    expect(master.gain.value).toBe(1);
  });

  it('stops everything at once, the background included, forgets its listeners, and can start again', async () => {
    const loaded = await load();
    loaded.startAmbient();
    await settle();
    loaded.emitCue('thunder');
    await settle();
    const fake = context(loaded);
    const playing = [...clips(fake)];
    loaded.stopAmbient();
    for (const source of playing) expect(source.stopped).toBe(true);
    expect((FakeAudio.made[0] as FakeAudio).playing).toBe(false);
    expect(loaded.cueListenerCount()).toBe(0);
    loaded.emitCue('thunder');
    await settle();
    expect(clips(fake)).toHaveLength(playing.length);
    loaded.startAmbient();
    await settle();
    expect(FakeAudio.made).toHaveLength(2);
    expect((FakeAudio.made[1] as FakeAudio).playing).toBe(true);
  });

  it('is silent, with no message, when a file is missing or cannot be decoded', async () => {
    const complaints = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    const loaded = await load();
    vi.stubGlobal('fetch', fakeFetch([loaded.soundSpec('thunder')?.file ?? '']));
    loaded.getAudioContext();
    const fake = context(loaded);
    loaded.startAmbient();
    await settle();
    loaded.emitCue('thunder');
    await settle();
    expect(clips(fake)).toHaveLength(0);
    fake.decodeAudioData = vi.fn(async () => {
      throw new Error('bad data');
    });
    loaded.stopAmbient();
    loaded.startAmbient();
    await settle();
    loaded.emitCue('bookClose');
    await settle();
    expect(clips(fake)).toHaveLength(0);
    for (const complaint of complaints) expect(complaint).not.toHaveBeenCalled();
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
});
