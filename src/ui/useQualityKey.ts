import { useEffect } from 'react';
import { isTypingTarget } from '../interaction/typingTarget';

/** Developer key: F2 asks for the next quality level (Low, Medium, High). Typing in a field is left alone. */
export function useQualityKey(onCycleQuality: () => void): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'F2' || event.repeat || isTypingTarget(event.target)) return;
      event.preventDefault();
      onCycleQuality();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCycleQuality]);
}
