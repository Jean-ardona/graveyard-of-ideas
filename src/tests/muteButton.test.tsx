import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { appStore } from '../store/appStore';
import { isMuted } from '../ui/audio/audioEngine';
import MuteButton from '../ui/audio/MuteButton';
import { COPY } from '../ui/copy';

beforeEach(() => {
  act(() => appStore.getState().setMuted(false));
});

afterEach(() => {
  cleanup();
  act(() => appStore.getState().setMuted(false));
});

describe('the mute button', () => {
  it('shows the state and toggles the saved mute', () => {
    render(<MuteButton />);
    const mute = screen.getByRole('button', { name: COPY.audio.muteLabel });
    expect(mute.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mute);
    expect(isMuted()).toBe(true);
    expect(appStore.getState().data.prefs.muted).toBe(true);
    const unmute = screen.getByRole('button', { name: COPY.audio.unmuteLabel });
    expect(unmute.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(unmute);
    expect(isMuted()).toBe(false);
    expect(screen.getByRole('button', { name: COPY.audio.muteLabel })).toBeTruthy();
  });

  it('follows a mute that was changed elsewhere, such as the menu', () => {
    render(<MuteButton />);
    act(() => appStore.getState().setMuted(true));
    expect(screen.getByRole('button', { name: COPY.audio.unmuteLabel })).toBeTruthy();
  });
});
