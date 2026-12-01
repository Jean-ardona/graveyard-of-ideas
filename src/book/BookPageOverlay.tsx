import { useEffect, useRef, useState } from 'react';
import type { AnimationEvent, CSSProperties, TransitionEvent } from 'react';
import type { Project, ResurrectInput } from '../domain';
import { useAppStore } from '../store/appStore';
import { COPY, errorMessage } from '../ui/copy';
import { Button } from '../ui/kit';
import { BOOK_BODY_STACK, BOOK_FONT_STACK, BOOK_ITALIC_STACK } from './bookFonts';
import { BOOK_LOOK } from './bookLook';
import { layoutPages } from './bookPageLayout';
import FieldEditor from './FieldEditor';
import { PAGE_METRICS, PAGE_REFERENCE_WIDTH_PX, captionTop, pageCaption } from './leafFaces';
import { reportOverlayOpaque } from './leafTextureLayer';
import { crossfadeSeconds } from './pageCrossfade';
import { mirrorPageRect, usePageRect } from './pageRect';
import type { PageRect } from './pageRect';
import { END_INDEX, PAGE_COUNT, zoneAction } from './pageTurn';
import { closeBook } from './readingBook';
import ResurrectConfirm from './ResurrectConfirm';
import { checkResurrectRequest } from './resurrectRequest';
import { usePageTurnView } from './useReadingPhase';
import { usePageDrag } from './useReadingInput';

const LAYER_STYLE: CSSProperties = { position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 200 };

/** Used until the driver has projected the page: the right half of the window. */
const FALLBACK_RECT: CSSProperties = { left: '50%', top: '7vh', width: 'min(480px, 46vw)', height: '86vh' };

const M = PAGE_METRICS;

/** `value` in page widths as CSS pixels, for a page `width` pixels wide. */
function scaled(value: number, width: number): string {
  return `${value * width}px`;
}

function contentStyle(width: number, fadeSeconds: number): CSSProperties {
  return {
    position: 'relative',
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    overflowY: 'auto',
    padding: `${scaled(M.paddingTop, width)} ${scaled(M.paddingX, width)}`,
    /** No paper of its own: the leaf under it (texture, then blank paper) is the paper, so there is no second sheet. */
    background: 'transparent',
    border: 'none',
    borderRadius: 0,
    boxShadow: 'none',
    outline: 'none',
    color: BOOK_LOOK.leafInk,
    fontFamily: BOOK_BODY_STACK,
    fontSize: scaled(M.bodySize, width),
    lineHeight: M.bodyLineHeight,
    /** Fades the page in the moment it mounts, as soon as the cover is open (see index.html). */
    animation: fadeSeconds === 0 ? 'none' : `book-page-fade-in ${fadeSeconds}s ease-out`,
  };
}

function titleStyle(width: number): CSSProperties {
  return {
    margin: `${scaled(M.titleMarginTop, width)} 0 ${scaled(M.titleMarginBottom, width)}`,
    fontFamily: BOOK_FONT_STACK,
    fontWeight: 'normal',
    fontSize: scaled(M.titleSize, width),
    lineHeight: M.titleLineHeight,
    textAlign: 'center',
    overflowWrap: 'anywhere',
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: M.titleMaxLines,
    overflow: 'hidden',
  };
}

/** The resurrection button: a double ink rule around words in the title font, centered (see `.book-button`). */
function buttonStyle(width: number): CSSProperties {
  return {
    display: 'block',
    margin: '0 auto',
    maxWidth: '100%',
    padding: `${scaled(M.buttonPaddingY, width)} ${scaled(M.buttonPaddingX, width)}`,
    borderWidth: scaled(3 * M.buttonBorder, width),
    fontFamily: BOOK_FONT_STACK,
    fontSize: scaled(M.buttonSize, width),
    lineHeight: M.bodyLineHeight,
  };
}

function captionStyle(width: number): CSSProperties {
  return {
    position: 'absolute',
    left: 0,
    right: 0,
    top: scaled(captionTop(), width),
    margin: 0,
    textAlign: 'center',
    fontFamily: BOOK_ITALIC_STACK,
    fontSize: scaled(M.captionSize, width),
    lineHeight: M.bodyLineHeight,
    color: BOOK_LOOK.leafMuted,
  };
}

/** The Close button is window furniture, not part of the page, so its size does not follow the page. */
const CLOSE_STYLE: CSSProperties = {
  position: 'fixed',
  top: '16px',
  right: '16px',
  pointerEvents: 'auto',
};

/** Used until the driver has projected the page: the left half of the window. */
const FALLBACK_LEFT_RECT: CSSProperties = { right: '50%', top: '7vh', width: 'min(480px, 46vw)', height: '86vh' };

function rectStyle(rect: PageRect | null): CSSProperties {
  if (rect === null) return FALLBACK_RECT;
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** The left zone is the projected page mirrored around the spine. */
function leftRectStyle(rect: PageRect | null): CSSProperties {
  if (rect === null) return FALLBACK_LEFT_RECT;
  return rectStyle(mirrorPageRect(rect));
}

interface BookPageOverlayProps {
  project: Project;
  /** Called once the user confirms the resurrection, with the validated next action. Without one the button stays disabled. */
  onResurrect?: (input: ResurrectInput) => void;
}

/**
 * The page layer over the open book: three pages from `layoutPages` as ordinary HTML, so text
 * stays crisp and editable. It sits on the right-hand page, turns pages when dragged, and hides
 * its content while a leaf is turning. Edits go to the saved store; only typed text is kept here.
 */
export default function BookPageOverlay({ project, onResurrect }: BookPageOverlayProps) {
  const rect = usePageRect();
  const pageWidth = rect === null ? PAGE_REFERENCE_WIDTH_PX : rect.width;
  const { index, status, turning, backDrag } = usePageTurnView();
  const surface = useRef<HTMLDivElement>(null);
  const leftSurface = useRef<HTMLDivElement>(null);
  const reducedMotion = useAppStore((state) => state.data.prefs.reducedMotion);
  const fadeSeconds = crossfadeSeconds(reducedMotion);
  const rightDrag = usePageDrag(() => surface.current?.getBoundingClientRect().width ?? 0, 'right');
  const leftDrag = usePageDrag(() => leftSurface.current?.getBoundingClientRect().width ?? 0, 'left');
  const [asked, setAsked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // The dialog stays mounted while it dissolves, after confirming has gone back to false.
  const [confirmPresent, setConfirmPresent] = useState(false);
  const request = checkResurrectRequest(project);
  // The "needed" message disappears as soon as a next action is saved; the confirm view follows the saved text.
  const needsNextAction = asked && !request.ok;
  const showConfirm = confirming && request.ok;
  useEffect(() => {
    if (showConfirm) setConfirmPresent(true);
  }, [showConfirm]);
  const pressResurrect = (): void => {
    setAsked(true);
    setConfirming(request.ok);
  };

  const pages = layoutPages(project, onResurrect !== undefined);
  // In the end position the last page stays the one shown in the indicator, but no content is drawn.
  const pageIndex = Math.min(index, PAGE_COUNT - 1);
  const page = pages[pageIndex] ?? pages[0];
  const resting = status === 'idle';
  const atEnd = index === END_INDEX;
  // The page content hides while a leaf is moving (not for a drag that turns nothing) and in the end position.
  const contentVisible = !turning && !atEnd;
  const dragging = status === 'dragging' ? 'true' : undefined;
  const grab = resting ? 'true' : undefined;

  // The page reached full opacity: the leaf texture may give way to the blank paper under it.
  const reportOpaque = (event: { target: unknown; currentTarget: unknown }): void => {
    if (contentVisible && event.target === event.currentTarget) reportOverlayOpaque();
  };
  const onTransitionEnd = (event: TransitionEvent<HTMLDivElement>): void => {
    if (event.propertyName === 'opacity') reportOpaque(event);
  };
  const onAnimationEnd = (event: AnimationEvent<HTMLDivElement>): void => reportOpaque(event);

  return (
    <section role="dialog" aria-label={project.title} style={LAYER_STYLE}>
      <div
        ref={leftSurface}
        className="book-page-surface"
        data-testid="book-left-zone"
        data-zone-action={zoneAction(index, 'left')}
        data-grab={grab}
        data-dragging={dragging}
        style={{ position: 'fixed', pointerEvents: 'auto', touchAction: 'none', ...leftRectStyle(rect) }}
        {...leftDrag}
      />
      <div
        ref={surface}
        className="book-page-surface"
        data-testid="book-right-zone"
        data-zone-action={zoneAction(index, 'right')}
        data-grab={grab}
        data-dragging={dragging}
        style={{ position: 'fixed', pointerEvents: 'auto', touchAction: 'none', ...rectStyle(rect) }}
        {...rightDrag}
      >
        <div
          data-testid="book-page-content"
          aria-hidden={atEnd ? 'true' : undefined}
          onTransitionEnd={onTransitionEnd}
          onAnimationEnd={onAnimationEnd}
          style={{
            ...contentStyle(pageWidth, fadeSeconds),
            opacity: contentVisible ? 1 : 0,
            pointerEvents: contentVisible ? 'auto' : 'none',
            visibility: atEnd ? 'hidden' : 'visible',
            transition: contentVisible && fadeSeconds > 0 ? `opacity ${fadeSeconds}s ease-out` : 'none',
          }}
        >
          {page.title !== undefined && <h2 style={titleStyle(pageWidth)}>{page.title}</h2>}
          {page.subtitle !== undefined && (
            <p style={{ textAlign: 'center', margin: 0, fontFamily: BOOK_ITALIC_STACK, color: BOOK_LOOK.leafMuted }}>{page.subtitle}</p>
          )}
          {page.fields.map((spec) => (
            <FieldEditor
              key={`${project.id}-${spec.field}`}
              projectId={project.id}
              spec={spec}
              saved={spec.value}
              pageWidth={pageWidth}
            />
          ))}
          {page.resurrectButton !== undefined && (
            <Button
              className="book-button"
              disabled={page.resurrectButton.disabled}
              onClick={pressResurrect}
              style={buttonStyle(pageWidth)}
            >
              {page.resurrectButton.label}
            </Button>
          )}
          {page.resurrectButton !== undefined && needsNextAction && (
            <p className="resurrect-error" role="alert" data-testid="resurrect-needs-action">
              {errorMessage('invalid_next_action')}
            </p>
          )}
          <p style={captionStyle(pageWidth)}>{pageCaption(pageIndex)}</p>
        </div>
      </div>
      <Button
        onClick={closeBook}
        keyHint={COPY.keys.back}
        data-testid="book-close-button"
        style={{ ...CLOSE_STYLE, opacity: backDrag ? 0 : 1, pointerEvents: backDrag ? 'none' : 'auto' }}
      >
        {COPY.book.close}
      </Button>
      {(showConfirm || confirmPresent) && (
        <ResurrectConfirm
          request={showConfirm && request.ok ? request : null}
          open={showConfirm}
          onBack={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            if (request.ok) onResurrect?.(request.input);
          }}
          onDismissed={() => setConfirmPresent(false)}
        />
      )}
    </section>
  );
}
