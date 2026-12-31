import { priceOf } from "./prices";
import { all } from "./store";

export interface Seat {
  name: string;
  area: "stalls" | "circle";
  state: "free" | "held" | "sold";
  pence: number;
}

const ROWS = { stalls: ["A", "B", "C", "D", "E", "F"], circle: ["AA", "BB", "CC"] } as const;
const PER_ROW = 14;

export function areaOf(seat: string): Seat["area"] {
  return /^([A-Z])\1/.test(seat) ? "circle" : "stalls";
}

export function exists(seat: string): boolean {
  const [, row, number] = /^([A-Z]+)(\d+)$/.exec(seat) ?? [];
  const rows: readonly string[] = [...ROWS.stalls, ...ROWS.circle];
  return rows.includes(row) && Number(number) >= 1 && Number(number) <= PER_ROW;
}

export function seatsFor(show: number): Seat[] {
  const taken = new Map(
    all<{ seat: string; order_id: string | null }>("SELECT seat, order_id FROM allocations WHERE show_id = ?", show)
      .map((t) => [t.seat, t.order_id ? "sold" : "held"] as const),
  );
  const out: Seat[] = [];
  for (const row of [...ROWS.stalls, ...ROWS.circle]) {
    for (let n = 1; n <= PER_ROW; n++) {
      const name = `${row}${n}`;
      out.push({ name, area: areaOf(name), state: taken.get(name) ?? "free", pence: priceOf(show, areaOf(name)) });
    }
  }
  return out;
}
