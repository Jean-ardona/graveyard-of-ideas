/** Roman numerals for the margin of a page. Pure: no React, DOM or timers. */
const NUMERALS: readonly (readonly [number, string])[] = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];
export const ROMAN_MAX = 3999;
/** The numeral of an integer from 1 to 3999. Any other input gives an empty string. It never throws. */
export function toRoman(n: number): string {
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > ROMAN_MAX) return '';
  let rest = n;
  let out = '';
  for (const [value, symbol] of NUMERALS) {
    while (rest >= value) {
      out += symbol;
      rest -= value;
    }
  }
  return out;
}
