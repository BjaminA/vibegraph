/** Pounds and pence, for both halves of the app. */
export function money(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}
