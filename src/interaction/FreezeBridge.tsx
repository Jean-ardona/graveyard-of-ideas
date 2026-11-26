import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { clampFrameDelta, renderRequests } from './sceneFreeze';

/**
 * Lives inside the R3F canvas while its `frameloop` follows the freeze gate. It keeps the scene clock still
 * while the scene is paused (R3F restarts the clock whenever the loop mode changes, which would make mist and
 * trees jump), continues it with a clamped first step at the thaw, and asks for exactly one render at a thaw
 * and at a resize while paused. It must be the first child of the canvas, so its frame callback runs first.
 */
export default function FreezeBridge({ frozen }: { frozen: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  const size = useThree((state) => state.size);
  const hold = useRef({ elapsed: 0, frozen, restore: false });
  const wasFrozen = useRef(frozen);
  const lastSize = useRef(size);

  // Written during render so the next frame callback already sees the new gate.
  if (hold.current.frozen !== frozen) {
    hold.current.frozen = frozen;
    hold.current.restore = true;
  }

  useFrame(({ clock }, delta) => {
    const state = hold.current;
    if (state.frozen) {
      if (state.restore || clock.elapsedTime !== state.elapsed) clock.elapsedTime = state.elapsed;
      return;
    }
    if (state.restore) {
      clock.elapsedTime = state.elapsed + clampFrameDelta(delta);
      state.restore = false;
    }
    state.elapsed = clock.elapsedTime;
  });

  useEffect(() => {
    const resized = lastSize.current !== size;
    lastSize.current = size;
    const requests = renderRequests(wasFrozen.current, frozen, resized);
    wasFrozen.current = frozen;
    if (requests > 0) invalidate();
  }, [frozen, size, invalidate]);

  return null;
}
