/**
 * Whether a summoned page is open, as a tiny external store. The summon controller writes it (true from the
 * start of the intro, or the mount of an instant page, until the dismissal begins or the session ends) and
 * the 3D canvas reads it to pause its render loop. False at module load and never persisted, so a reload
 * never starts paused.
 */
let open = false;
const listeners = new Set<() => void>();

export function getPageOpen(): boolean {
  return open;
}

export function setPageOpen(next: boolean): void {
  if (next === open) return;
  open = next;
  listeners.forEach((listener) => listener());
}

export function subscribePageOpen(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
