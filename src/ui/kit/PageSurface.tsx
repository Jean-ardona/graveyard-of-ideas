import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { COPY } from '../copy';
import { TORN_VARIANTS, restingTilt, tornClipPath } from '../page/tornEdge';
export type PageKind = keyof typeof COPY.page.marginHint;
interface PageSurfaceProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  kind: PageKind;
  /** Picks one of the `TORN_VARIANTS` torn edges. Any integer works. */
  variant?: number;
  /** The page title, drawn larger with a flourish and a thin rule under it. */
  title: ReactNode;
  /** A short mark in the outer margin (a Roman numeral). Decorative: it is `aria-hidden`. */
  numeral?: string;
  children?: ReactNode;
}
function variantSeed(variant: number): number {
  const whole = Number.isFinite(variant) ? Math.trunc(variant) : 0;
  return ((whole % TORN_VARIANTS) + TORN_VARIANTS) % TORN_VARIANTS;
}
/** A small flourish drawn in code. Colors come from the stylesheet. */
function Flourish() {
  return (
    <svg className="page-flourish" viewBox="0 0 120 12" width="120" height="12" aria-hidden="true" focusable="false">
      <path className="page-flourish-line" d="M2 6h36M82 6h36" />
      <path className="page-flourish-leaf" d="M60 1c5 2 8 4 10 5-2 1-5 3-10 5-5-2-8-4-10-5 2-1 5-3 10-5z" />
    </svg>
  );
}
/**
 * One sheet of aged paper with a torn edge. The wrapper carries the soft shadow, because a clip would cut a
 * `box-shadow`; the inner paper layer carries the clip and the resting tilt. The wrapper takes the props of the
 * page (role, label, test id), so the summon controller can move it without touching the clip or the tilt.
 * The content sits in the ordinary layout, inside the page padding: the edge never clips a control.
 * The paper itself is the `page-sheet` layer behind the content, so that the text and the controls never sit on the paper layer.
 */
export default function PageSurface({ kind, variant = 0, title, numeral, className, children, ...rest }: PageSurfaceProps) {
  const seed = variantSeed(variant);
  const paperStyle: CSSProperties = { clipPath: tornClipPath(seed), transform: `rotate(${restingTilt(seed)}deg)` };
  return (
    <section {...rest} className={className ? `page-surface ${className}` : 'page-surface'} data-page-kind={kind}>
      <div className="page-paper" style={paperStyle}>
        <div className="page-sheet" aria-hidden="true" />
        {numeral ? (
          <span className="page-numeral" aria-hidden="true">
            {numeral}
          </span>
        ) : null}
        <div className="page-scroll">
          <header className="page-head">
            <h2 className="page-title">{title}</h2>
            <Flourish />
            <hr className="page-rule" />
          </header>
          {children}
        </div>
        <p className="page-margin-hint">{COPY.page.marginHint[kind]}</p>
      </div>
    </section>
  );
}
