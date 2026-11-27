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
  /** Specter particle body (near-black). Never used as text. */
  specterBody: '#07070b',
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
  /** Title-screen texts: desaturated pale blue-gray, dimmer for the subtitle and the hint. */
  entranceTitle: '#b6c4d3',
  entranceMuted: '#9dafc0',
  entranceDim: '#8394a6',} as const;

export const TOKENS = {
  color,
  /** Warm gold of the guardian orb of the intro (cinematics only): a pale gold core and a gold glow. Not a UI color and never used as text. */
  guardian: { core: '#fff1c2', glow: '#ffd27d' },
  /** Amber, for embers only (cinematics particles). */
  ember: { core: '#ffb347', glow: '#ff9f2e', spark: '#ffd27a' },
  /** Colors of the canvas pages of the book; `bookLook` re-exports them. */
  leaf: {
    leafPaper: color.parchment,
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
  },
  /** Pale blue halos for text and for boxes. */
  glow: {
    text: `0 0 8px ${color.focus}`,
    box: `0 0 12px ${color.focus}`,
    /** One small, faint halo for the title-screen texts. */
    soft: '0 0 5px rgba(156, 203, 208, 0.26)',
  },
  /** Two drifting fog layers of the title screen: pale teal and blue-gray clouds that fade to nothing. */
  fog: {
    a: 'radial-gradient(ellipse 45% 40% at 30% 55%, rgba(70, 130, 125, 0.5), rgba(70, 130, 125, 0) 100%), radial-gradient(ellipse 35% 30% at 72% 38%, rgba(90, 120, 140, 0.4), rgba(90, 120, 140, 0) 100%)',
    b: 'radial-gradient(ellipse 40% 35% at 65% 62%, rgba(80, 140, 120, 0.42), rgba(80, 140, 120, 0) 100%), radial-gradient(ellipse 38% 32% at 24% 30%, rgba(100, 125, 150, 0.38), rgba(100, 125, 150, 0) 100%)',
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
];
