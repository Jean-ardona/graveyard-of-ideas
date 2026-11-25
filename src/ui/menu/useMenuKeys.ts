import { useEffect } from 'react';
import { closeMenu, toggleMenu } from '../../interaction/menuSession';
import { isTypingTarget } from '../../interaction/typingTarget';

/** M opens and closes the menu; Escape closes it. Typing in a field is never taken over.
 * Does nothing when enabled is false. */
export function useMenuKeys(enabled = true): void {
  useEffect(() => {
    if (!enabled) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        if (closeMenu()) event.preventDefault();
        return;
      }
      if (event.key.toLowerCase() !== 'm' || isTypingTarget(event.target)) return;
      toggleMenu();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
