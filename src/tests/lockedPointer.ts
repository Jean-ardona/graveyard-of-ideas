import { attachPointerTarget } from '../interaction/pointerLock';

/**
 * Puts the real pointer state in `locked`, as a browser would after a click: walking and opening
 * a book need it, because a fresh `idle` pointer no longer allows movement. Returns a cleanup function.
 */
export function lockPointerForTest(): () => void {
  const canvas = document.createElement('canvas');
  const lockApi = document as unknown as { exitPointerLock?: () => void };
  const hadExit = typeof lockApi.exitPointerLock === 'function';
  if (!hadExit) lockApi.exitPointerLock = () => undefined;
  const detach = attachPointerTarget(canvas);
  Object.defineProperty(document, 'pointerLockElement', { value: canvas, configurable: true });
  document.dispatchEvent(new Event('pointerlockchange'));
  return () => {
    detach();
    Object.defineProperty(document, 'pointerLockElement', { value: null, configurable: true });
    if (!hadExit) delete lockApi.exitPointerLock;
  };
}
