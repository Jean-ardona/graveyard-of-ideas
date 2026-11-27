type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;

function constructorOrNull(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const legacy = (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

/**
 * Creates the shared audio context on first use and resumes it. Call it from a user gesture:
 * browsers keep a context suspended until then. No sound plays yet. Never throws.
 */
export function resumeAudio(): void {
  try {
    if (context === null) {
      const Context = constructorOrNull();
      if (Context === null) return;
      context = new Context();
    }
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
  } catch {
    context = null;
  }
}
