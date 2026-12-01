import type { AnimationEvent, ButtonHTMLAttributes, MouseEvent } from 'react';
import KeyCap from './KeyCap';
export type ButtonTone = 'ink' | 'quiet' | 'seal';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * The look inside a page: `ink` (words with a thin rule, the default there), `quiet` (plain words) and
   * `seal` (a wax disc that presses down). Outside a page every button keeps the night look.
   */
  tone?: ButtonTone;
  /** No press animation (reduced animations or calm mode). */
  still?: boolean;
  /** The key that does the same thing, shown as a key cap before the label (for example "Esc"). */
  keyHint?: string;
}
/** The one button of the haunted skin. */
export default function Button({ className, tone, still = false, keyHint, onClick, onAnimationEnd, children, ...rest }: ButtonProps) {
  const classes = ['kit-button', tone ? `kit-tone-${tone}` : '', keyHint ? 'kit-has-key' : '', className ?? ''].filter(Boolean).join(' ');
  const seal = tone === 'seal';
  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    // The flag is set on the element itself, before the handler runs, so the press shows in the same turn.
    if (seal && !still) event.currentTarget.dataset.pressed = 'true';
    onClick?.(event);
  };
  const handleAnimationEnd = (event: AnimationEvent<HTMLButtonElement>): void => {
    if (seal) delete event.currentTarget.dataset.pressed;
    onAnimationEnd?.(event);
  };
  return (
    <button type="button" {...rest} className={classes} onClick={handleClick} onAnimationEnd={handleAnimationEnd}>
      {seal ? <span className="kit-seal-disc" aria-hidden="true" /> : null}
      {keyHint ? <KeyCap label={keyHint} /> : null}
      {children}
    </button>
  );
}
