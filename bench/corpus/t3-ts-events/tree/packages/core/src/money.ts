import { ValidationError } from "./errors.ts";

/** Throws unless `value` is a whole, non-negative number of cents. */
export function assertCents(value: number, what = "amount"): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(`${what} must be a whole number of cents, got ${value}`);
  }
}

/** As assertCents, and more than zero. */
export function assertPositiveCents(value: number, what = "amount"): void {
  assertCents(value, what);
  if (value === 0) throw new ValidationError(`${what} must be more than zero`);
}

export function sumCents(values: readonly number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

/** For people only: `1234` is `12.34 EUR`. Never parse it back. */
export function formatCents(cents: number, currency = "EUR"): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")} ${currency}`;
}
