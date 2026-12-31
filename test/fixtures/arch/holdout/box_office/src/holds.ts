import { randomUUID } from "node:crypto";
import { exists } from "./seat-map";
import { all, change, one, together } from "./store";

const KEEP_MS = 10 * 60 * 1000;

export interface Hold {
  id: string;
  show: number;
  seats: string[];
  until: number;
}

/** Holds every seat asked for, or none of them. */
export function hold(show: number, seats: string[]): Hold | null {
  if (!seats.length || !seats.every(exists)) return null;
  const id = randomUUID();
  const until = Date.now() + KEEP_MS;
  return together(() => {
    for (const seat of seats) {
      if (one("SELECT 1 FROM allocations WHERE show_id = ? AND seat = ?", show, seat)) return null;
    }
    for (const seat of seats) {
      change("INSERT INTO allocations (hold_id, show_id, seat, until) VALUES (?, ?, ?, ?)", id, show, seat, until);
    }
    return { id, show, seats, until };
  });
}

export function release(id: string): void {
  change("DELETE FROM allocations WHERE hold_id = ? AND order_id IS NULL", id);
}

export function heldSeats(id: string): Hold | null {
  const rows = all<{ show_id: number; seat: string; until: number }>(
    "SELECT show_id, seat, until FROM allocations WHERE hold_id = ? AND order_id IS NULL AND until > ?",
    id, Date.now(),
  );
  if (!rows.length) return null;
  return { id, show: rows[0].show_id, seats: rows.map((r) => r.seat), until: rows[0].until };
}

/** Marks held seats as sold, so they no longer run out. */
export function keep(id: string, order: string): void {
  change("UPDATE allocations SET order_id = ?, until = NULL WHERE hold_id = ?", order, id);
}

/** Puts sold seats back on sale. */
export function giveBack(order: string): void {
  change("DELETE FROM allocations WHERE order_id = ?", order);
}

export function dropExpired(now: number): number {
  return change("DELETE FROM allocations WHERE order_id IS NULL AND until <= ?", now);
}
