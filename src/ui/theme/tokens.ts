/**
 * The only module with color literals, font stacks, spacing, radii and cursors.
 * Data only: no React, Three.js or DOM. `ember` is reserved for the resurrection embers.
 */

const color = {
  night900: '#0a1519',
  night800: '#0f1f25',
  night700: '#182e36',
  parchment: '#c3ccdb',
  parchmentAged: '#aeb9cc',
  /** Rim band of the paper only. Margin text still reads at 7:1 on it. */
  parchmentEdge: '#a6b2c7',
  ink: '#141c30',
  inkMuted: '#1c2640',
  /** Ink of a character just written; it dries to `ink`. A deep blue, so it reads at 7:1 on paper. */
  inkFresh: '#122266',
  mist: '#c4e0e4',
  focus: '#9ccbd0',
  dangerNight: '#ecb8c8',
  dangerParchment: '#4d182d',
  fieldFill: '#dde3ee',
  fieldBorder: '#5a6a84',
  buttonBorder: '#3b5a66',
  /** Wax of the seal button. Wine hue, never amber, never used as text. */
  wax: '#6b1d3a',
  waxHighlight: '#a33a5c',
  /** Specter smoke body (full black). Never used as text. */
  specterBody: '#000000',
  /** Pale blue-white of the burial reveal glow and the book tint. Never amber, never used as text. */
  revealGlow: '#e0f2f4',
  /** Colors of the rising page streams (see `magicColors.ts`). Never amber, never used as text. */
  magicBlue: '#6fa8ff',
  magicCyan: '#5fe0f0',
  magicViolet: '#a98bff',
  magicTeal: '#4fd6b0',
  /** Title-screen veil: a teal-green center, a blue-gray middle and a near-black edge. Never used as text. */
  veilCenter: '#1c4047',
  veilMid: '#14262d',
  veilEdge: '#04070a',
  /** Title-screen texts: a cold pale mist for the title, dimmer for the subtitle and the hint. */
  entranceTitle: '#d6e6ec',
  entranceMuted: '#b4c6cf',
  entranceDim: '#91a5b0',
  /** Ivory paper of the book pages, washed over the Paper006 photo, and its aged rim. Hue above the amber range. */
  bookPaper: '#e4e0c9',
  bookPaperEdge: '#c4bf9f',
} as const;

export const TOKENS = {
  color,
  /** Warm gold of the guardian orb of the intro (cinematics only): a pale gold core and a gold glow. Not a UI color and never used as text. */
  guardian: { core: '#fff1c2', glow: '#ffd27d' },
  /** Amber, for embers only (cinematics particles). */
  ember: { core: '#ffb347', glow: '#ff9f2e', spark: '#ffd27a' },
  /** Colors of the canvas pages of the book; `bookLook` re-exports them. */
  leaf: {
    leafPaper: color.bookPaper,
    leafInk: color.ink,
    leafMuted: color.inkMuted,
    fieldFill: color.fieldFill,
    fieldBorder: color.fieldBorder,
    buttonFill: color.night700,
    buttonText: color.mist,
    buttonBorder: color.buttonBorder,
  },
  font: {
    body: "'IM Fell English', 'Palatino Linotype', Palatino, Georgia, serif",
    /** Titles: Cinzel Decorative. */
    title: "'Cinzel Decorative', 'Palatino Linotype', Palatino, Georgia, serif",
    /** Buttons and prompts: Cinzel. */
    ui: "'Cinzel', 'Palatino Linotype', Palatino, Georgia, serif",
    /** The title-screen subtitle: a clean system sans, no font file. */
    sans: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    /** Book pages: Grenze Gotisch for headings, Fondamento for the text, Fondamento Italic (its own family) for hints. */
    bookTitle: "'Grenze Gotisch', 'Palatino Linotype', Palatino, Georgia, serif",
    bookBody: "'Fondamento', 'Palatino Linotype', Palatino, Georgia, serif",
    bookItalic: "'Fondamento Italic', 'Palatino Linotype', Palatino, Georgia, serif",
  },
  /** Ruled lines of an empty book field: faint at rest, darker with focus, and the clear gap between lines. */
  book: {
    rule: 'rgba(20, 28, 48, 0.16)',
    ruleFocus: 'rgba(20, 28, 48, 0.42)',
    ruleClear: 'rgba(20, 28, 48, 0)',
    /** The double ink frame of a summoned page, drawn inside its torn edge. */
    frame: 'rgba(20, 28, 48, 0.55)',
  },
  /** Pale blue halos for text and for boxes. */
  glow: {
    text: `0 0 8px ${color.focus}`,
    box: `0 0 12px ${color.focus}`,
    /** One small, faint halo for the title-screen texts. */
    soft: '0 0 5px rgba(156, 203, 208, 0.26)',
    /** The title: a tight cold halo, a wide faint bloom and a dark contact shadow for legibility. */
    title: '0 0 10px rgba(170, 225, 232, 0.45), 0 0 34px rgba(110, 185, 200, 0.28), 0 2px 4px rgba(0, 0, 0, 0.7)',
    /** The Enter button at rest, and brighter on hover or focus. */
    enter: '0 0 8px rgba(170, 225, 232, 0.25), 0 1px 3px rgba(0, 0, 0, 0.7)',
    enterHover: '0 0 12px rgba(190, 235, 240, 0.7), 0 0 28px rgba(120, 195, 210, 0.4), 0 1px 3px rgba(0, 0, 0, 0.7)',
  },
  /** Two drifting fog layers of the title screen: pale teal and blue-gray clouds that fade to nothing. */
  fog: {
    a: 'radial-gradient(ellipse 45% 40% at 30% 55%, rgba(70, 130, 125, 0.5), rgba(70, 130, 125, 0) 100%), radial-gradient(ellipse 35% 30% at 72% 38%, rgba(90, 120, 140, 0.4), rgba(90, 120, 140, 0) 100%)',
    b: 'radial-gradient(ellipse 40% 35% at 65% 62%, rgba(80, 140, 120, 0.42), rgba(80, 140, 120, 0) 100%), radial-gradient(ellipse 38% 32% at 24% 30%, rgba(100, 125, 150, 0.38), rgba(100, 125, 150, 0) 100%)',
    /** The ledger (menu): dark on the left where the text sits, open on the right where the night shows. */
    ledger: 'linear-gradient(90deg, rgba(4, 7, 10, 0.94) 0%, rgba(4, 7, 10, 0.86) 34%, rgba(4, 7, 10, 0.45) 62%, rgba(4, 7, 10, 0.12) 100%)',
    /** Fill of the selected row of the ledger: a faint teal that fades toward the column edge. */
    ledgerSelected: 'linear-gradient(90deg, rgba(156, 203, 208, 0.16) 0%, rgba(156, 203, 208, 0.04) 100%)',
    /** A soft dark band behind the title texts only, so they read while the green world shows around them. */
    scrim: 'radial-gradient(ellipse 55% 42% at 50% 46%, rgba(4, 10, 12, 0.6) 0%, rgba(4, 10, 12, 0.32) 55%, rgba(4, 10, 12, 0) 100%)',
  },
  /** Spacing steps in pixels. */
  space: [4, 8, 12, 16, 24, 32],
  /** Radii in pixels. */
  radius: { small: 3, medium: 4 },
  cursor: { grab: 'grab', grabbing: 'grabbing', pointer: 'pointer', text: 'text', default: 'default' },
} as const;

export type ColorToken = keyof typeof TOKENS.color;

/** Tokens used as text or as the focus ring. Every one of them must appear as `fg` in `CONTRAST_PAIRS`. */
export const TEXT_TOKENS: readonly ColorToken[] = ['ink', 'inkMuted', 'inkFresh', 'mist', 'focus', 'dangerNight', 'dangerParchment'];

/** Text and focus-ring pairs against every surface they can touch. Each needs a ratio of at least 7. */
export const CONTRAST_PAIRS: readonly { fg: ColorToken; bg: ColorToken; usage: string }[] = [
  { fg: 'ink', bg: 'parchment', usage: 'text on a page' },
  { fg: 'ink', bg: 'parchmentAged', usage: 'text on an aged page' },
  { fg: 'ink', bg: 'fieldFill', usage: 'text in a field' },
  { fg: 'ink', bg: 'parchment', usage: 'focus ring on a page' },
  { fg: 'ink', bg: 'parchmentAged', usage: 'focus ring on an aged page' },
  { fg: 'ink', bg: 'fieldFill', usage: 'focus ring on a field' },
  { fg: 'inkMuted', bg: 'parchment', usage: 'secondary text on a page' },
  { fg: 'inkMuted', bg: 'fieldFill', usage: 'secondary text in a field' },
  { fg: 'ink', bg: 'parchmentEdge', usage: 'margin numeral on the paper rim' },
  { fg: 'inkMuted', bg: 'parchmentEdge', usage: 'margin hint on the paper rim' },
  { fg: 'inkFresh', bg: 'parchment', usage: 'fresh ink on a page' },
  { fg: 'inkFresh', bg: 'parchmentAged', usage: 'fresh ink on an aged page' },
  { fg: 'inkFresh', bg: 'fieldFill', usage: 'fresh ink in a field' },
  { fg: 'mist', bg: 'night900', usage: 'text on the darkest night' },
  { fg: 'mist', bg: 'night800', usage: 'text on a panel' },
  { fg: 'mist', bg: 'night700', usage: 'text on a raised panel and a button' },
  { fg: 'focus', bg: 'night900', usage: 'focus ring on the darkest night' },
  { fg: 'focus', bg: 'night800', usage: 'focus ring on a panel' },
  { fg: 'focus', bg: 'night700', usage: 'focus ring on a raised panel and a button' },
  { fg: 'dangerNight', bg: 'night900', usage: 'error text on the darkest night' },
  { fg: 'dangerNight', bg: 'night800', usage: 'error text on a panel' },
  { fg: 'dangerNight', bg: 'night700', usage: 'error text on a raised panel' },
  { fg: 'dangerParchment', bg: 'parchment', usage: 'error text on a page' },
  { fg: 'dangerParchment', bg: 'fieldFill', usage: 'error text in a field' },
  { fg: 'ink', bg: 'bookPaper', usage: 'text on a book page' },
  { fg: 'ink', bg: 'bookPaperEdge', usage: 'text near the aged rim of a book page' },
  { fg: 'inkMuted', bg: 'bookPaper', usage: 'caption on a book page' },
  { fg: 'inkFresh', bg: 'bookPaper', usage: 'caret on a book page' },
  { fg: 'dangerParchment', bg: 'bookPaper', usage: 'error text on a book page' },
];
