import { COPY } from '../copy';
import { Button } from '../kit';
import { setMuted, useMuted } from './audioEngine';

/** The always-visible mute button. The mute is saved, and it is also in the menu. */
export default function MuteButton() {
  const muted = useMuted();
  return (
    <Button
      className="mute-button"
      aria-pressed={muted}
      aria-label={muted ? COPY.audio.unmuteLabel : COPY.audio.muteLabel}
      onClick={() => setMuted(!muted)}
    >
      {muted ? COPY.audio.unmute : COPY.audio.mute}
    </Button>
  );
}
