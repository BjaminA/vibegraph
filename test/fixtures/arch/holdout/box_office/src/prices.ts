import { one } from "./store";

const BOOKING_FEE = 150;

/** The price of one seat in pence, before the booking fee. */
export function priceOf(show: number, area: "stalls" | "circle"): number {
  const row = one<{ stalls_pence: number; circle_pence: number }>(
    "SELECT stalls_pence, circle_pence FROM shows WHERE id = ?", show,
  );
  if (!row) return 0;
  return area === "stalls" ? row.stalls_pence : row.circle_pence;
}

export function withFee(pence: number): number {
  return pence === 0 ? 0 : pence + BOOKING_FEE;
}
