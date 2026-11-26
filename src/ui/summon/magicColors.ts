import type { ColorToken } from '../theme/tokens';

/**
 * The colors of the rising page streams, in one place. Each entry is a token name and the share of the
 * particles that use it (the weights sum to 1). White specks use the existing pale blue-white `revealGlow`.
 * Never amber: amber belongs to the resurrection embers.
 */
export interface MagicColor {
  readonly token: ColorToken;
  readonly weight: number;
}

export const MAGIC_COLORS: readonly MagicColor[] = Object.freeze([
  { token: 'magicBlue', weight: 0.32 },
  { token: 'magicCyan', weight: 0.28 },
  { token: 'magicViolet', weight: 0.14 },
  { token: 'magicTeal', weight: 0.12 },
  { token: 'revealGlow', weight: 0.14 },
]);

/** The color of the soft glow along the page edges. */
export const AURA_TOKEN: ColorToken = 'magicBlue';
