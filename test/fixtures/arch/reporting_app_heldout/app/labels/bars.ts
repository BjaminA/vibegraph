import { checkDigit } from "./parity";

const PATTERNS = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];

/** The bar pattern for a twelve-digit code, its check digit appended. */
export function encodeBars(code: string): string {
  const digits = [...code, String(checkDigit(code))];
  return digits.map((d) => PATTERNS[Number(d)]).join("");
}
