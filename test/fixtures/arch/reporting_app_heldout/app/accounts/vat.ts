const STANDARD_RATE = 0.2;

/** The tax due on a net amount in pence, to the nearest penny. */
export function taxOn(net: number): number {
  return Math.round(net * STANDARD_RATE);
}
