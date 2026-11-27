import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { COPY } from '../ui/copy';
import {
  ENTRANCE_FADE_MS,
  enterGraveyard,
  fadeMs,
  finishLeaving,
  holdsWorld,
  initialEntrance,
  isEnterKey,
  type EntrancePhase,
} from '../ui/entrance/entranceState';
import EntranceScreen from '../ui/entrance/EntranceScreen';
import { tokenMap } from '../ui/theme/themeCss';

const phaseArb = fc.constantFrom<EntrancePhase>('title', 'leaving', 'gone');

describe('entranceState', () => {
  it('starts on the title and holds the world only there', () => {
    expect(initialEntrance()).toBe('title');
    expect(holdsWorld('title')).toBe(true);
    expect(holdsWorld('leaving')).toBe(false);
    expect(holdsWorld('gone')).toBe(false);
  });

  it('fades out, or is instant with reduced motion', () => {
    expect(enterGraveyard('title', false)).toBe('leaving');
    expect(enterGraveyard('title', true)).toBe('gone');
    expect(finishLeaving('leaving')).toBe('gone');
    expect(fadeMs(false)).toBe(ENTRANCE_FADE_MS);
    expect(fadeMs(true)).toBe(0);
  });

  it('never goes back: entering and finishing leave later phases alone', () => {
    fc.assert(
      fc.property(phaseArb, fc.boolean(), (phase, reduced) => {
        if (phase !== 'title') expect(enterGraveyard(phase, reduced)).toBe(phase);
        if (phase !== 'leaving') expect(finishLeaving(phase)).toBe(phase);
      }),
    );
  });

  it('takes Enter and Space only', () => {
    expect(isEnterKey('Enter')).toBe(true);
    expect(isEnterKey(' ')).toBe(true);
    expect(isEnterKey('e')).toBe(false);
  });
});

describe('theme variables for the shared UI style', () => {
  it('has the two new font stacks with a serif fallback, and the glows', () => {
    const map = tokenMap();
    expect(map['font-title']).toMatch(/^'Cinzel Decorative'.*serif$/);
    expect(map['font-ui']).toMatch(/^'Cinzel'.*serif$/);
    expect(map['font-body']).toMatch(/^'IM Fell English'/);
    expect(map['glow-text']).toContain('#');
    expect(map['glow-box']).toContain('#');
  });
});

describe('EntranceScreen', () => {
  afterEach(cleanup);

  function setup(phase: EntrancePhase = 'title', reducedMotion = false) {
    const onEnter = vi.fn();
    const onGone = vi.fn();
    const view = render(<EntranceScreen phase={phase} reducedMotion={reducedMotion} onEnter={onEnter} onGone={onGone} />);
    return { onEnter, onGone, ...view };
  }

  it('shows the title, subtitle, button and one hint, and focuses the button', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Graveyard of Ideas' })).toBeTruthy();
    expect(screen.getByText('Where unfinished projects rest.')).toBeTruthy();
    expect(screen.getByText('mouse look · wasd move · esc release')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: COPY.entrance.enter }));
  });

  it('enters on a click anywhere, once', () => {
    const { onEnter } = setup();
    fireEvent.click(screen.getByRole('dialog'));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('enters once when the button is clicked (the click bubbles to the screen)', () => {
    const { onEnter } = setup();
    fireEvent.click(screen.getByRole('button'));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('enters on Enter and Space when no button has focus, and ignores other keys', () => {
    const { onEnter } = setup();
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(window, { key: 'w' });
    expect(onEnter).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: ' ' });
    expect(onEnter).toHaveBeenCalledTimes(2);
  });

  it('fades while leaving, then reports it is gone', () => {
    vi.useFakeTimers();
    try {
      const { onGone } = setup('leaving');
      expect(screen.getByRole('dialog').getAttribute('data-leaving')).toBe('true');
      vi.advanceTimersByTime(ENTRANCE_FADE_MS);
      expect(onGone).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders nothing once gone', () => {
    setup('gone');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
