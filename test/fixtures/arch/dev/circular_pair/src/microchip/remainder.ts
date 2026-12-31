/** The number's remainder when divided by 97, taken one digit at a time. */
export function remainder(digits: string): number {
  return [...digits].reduce((left, d) => (left * 10 + Number(d)) % 97, 0);
}
