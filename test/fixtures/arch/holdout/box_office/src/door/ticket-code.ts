import { createHash } from "node:crypto";

const check = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 6);

/** The text printed as a square code on each ticket. */
export function codeFor(order: string, seat: string): string {
  return `${order}.${seat}.${check(`${order}.${seat}`)}`;
}

/** The order and seat in a code, or null when its check does not match. */
export function readCode(code: string): { order: string; seat: string } | null {
  const [order, seat, sum] = code.split(".");
  if (!order || !seat || sum !== check(`${order}.${seat}`)) return null;
  return { order, seat };
}
