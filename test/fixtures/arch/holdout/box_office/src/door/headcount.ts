import { one } from "../store";

/** How many are in, and how many are still to arrive. */
export function headcount(show: number): { inside: number; expected: number } {
  const inside = one<{ n: number }>("SELECT count(*) AS n FROM admissions WHERE show_id = ?", show)!.n;
  const sold = one<{ n: number }>("SELECT count(*) AS n FROM allocations WHERE show_id = ? AND order_id IS NOT NULL", show)!.n;
  return { inside, expected: sold - inside };
}
