/**
 * Whether the pause menu is out. A tiny state of its own: the menu is neither a cinematic nor a book,
 * and it reads `paused` in the UI mode while it is open.
 */
export interface MenuMachine {
  isOpen(): boolean;
  /** Opens the menu. Returns false when it was already open. */
  open(): boolean;
  /** Closes the menu. Returns false when it was already closed. */
  close(): boolean;
  subscribe(listener: () => void): () => void;
}

export function createMenuMachine(): MenuMachine {
  let open = false;
  const listeners = new Set<() => void>();

  function set(next: boolean): boolean {
    if (open === next) return false;
    open = next;
    listeners.forEach((listener) => listener());
    return true;
  }

  return {
    isOpen: () => open,
    open: () => set(true),
    close: () => set(false),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The one menu of the app. */
export const menuMachine: MenuMachine = createMenuMachine();
