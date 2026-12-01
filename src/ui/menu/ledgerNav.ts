/** The sections of the ledger (the menu), in the order of its left column. Pure: no React or DOM. */
export const LEDGER_SECTIONS = ['comfort', 'controls', 'data'] as const;
export type LedgerSection = (typeof LEDGER_SECTIONS)[number];

/** How far a key moves the focus in the left column: -1 up, 1 down, 0 for any other key. */
export function nextIndex(key: string): -1 | 0 | 1 {
  if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === 'z' || key === 'Z') return -1;
  if (key === 'ArrowDown' || key === 's' || key === 'S') return 1;
  return 0;
}
