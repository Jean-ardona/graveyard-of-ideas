type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;

function constructorOrNull(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const legacy = (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

/** The shared audio context, created on first use. `null` when the browser has none or refuses one. Never throws. */
export function getAudioContext(): AudioContext | null {
  try {
    if (context === null) {
      const Context = constructorOrNull();
      if (Context === null) return null;
      context = new Context();
    }
    return context;
  } catch {
    context = null;
    return null;
  }
}

/**
 * Creates the shared audio context on first use and resumes it. Call it from a user gesture:
 * browsers keep a context suspended until then. Never throws.
 */
export function resumeAudio(): void {
  const shared = getAudioContext();
  if (shared !== null && shared.state === 'suspended') void shared.resume().catch(() => undefined);
}
