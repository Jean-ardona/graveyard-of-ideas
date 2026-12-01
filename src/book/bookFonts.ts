import { TOKENS } from '../ui/theme/tokens';

/** Families declared by the `@font-face` rules in `index.html` for the book pages. */
export const BOOK_FONT_FAMILIES = ['Grenze Gotisch', 'Fondamento', 'Fondamento Italic'] as const;

/** The heading family: the project title and the field headings. */
export const BOOK_FONT_FAMILY = BOOK_FONT_FAMILIES[0];

/** Headings. The fallback is used while the font loads, and for characters outside its Latin subset. */
export const BOOK_FONT_STACK = TOKENS.font.bookTitle;

/** Legible calligraphic text for the fields, used by the page overlay and the leaf textures alike. */
export const BOOK_BODY_STACK = TOKENS.font.bookBody;

/** Hints: empty-field placeholders, the burial date and the page caption. */
export const BOOK_ITALIC_STACK = TOKENS.font.bookItalic;

/**
 * Starts loading the book fonts. Never blocks anything: callers do not need to wait, and the
 * promise always resolves, also when `document.fonts` is missing or a load fails.
 */
export function ensureBookFont(): Promise<void> {
  try {
    if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
    const fonts = document.fonts;
    return Promise.all(
      BOOK_FONT_FAMILIES.map((family) => {
        try {
          return fonts.load(`1em "${family}"`).then(
            () => undefined,
            () => undefined,
          );
        } catch {
          return Promise.resolve(undefined);
        }
      }),
    ).then(() => undefined);
  } catch {
    return Promise.resolve();
  }
}
