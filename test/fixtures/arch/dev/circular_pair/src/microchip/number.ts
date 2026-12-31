import { remainder } from "./remainder";

export interface Chip {
  country: string;
  serial: string;
}

/** Splits a fifteen-digit chip number, or returns null when it was misread. */
export function readChip(scanned: string, check: number): Chip | null {
  const digits = scanned.replace(/\s/g, "");
  if (!/^\d{15}$/.test(digits)) return null;
  if (remainder(digits) !== check) return null;
  return { country: digits.slice(0, 3), serial: digits.slice(3) };
}
