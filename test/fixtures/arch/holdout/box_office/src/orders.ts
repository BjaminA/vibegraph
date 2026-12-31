import { randomUUID } from "node:crypto";
import { chargeCard, refundCard } from "./card";
import { giveBack, heldSeats, keep } from "./holds";
import { priceOf, withFee } from "./prices";
import { areaOf } from "./seat-map";
import { all, change, one } from "./store";

export interface Order {
  id: string;
  show: number;
  email: string;
  pence: number;
  seats: string[];
  state: "paid" | "refunded";
}

export async function placeOrder(holdId: string, email: string, cardToken: string): Promise<Order | null> {
  const held = heldSeats(holdId);
  if (!held) return null;
  const pence = withFee(held.seats.reduce((sum, seat) => sum + priceOf(held.show, areaOf(seat)), 0));
  const charge = await chargeCard(cardToken, pence);
  if (!charge) return null;
  const id = randomUUID();
  change(
    "INSERT INTO orders (id, show_id, email, pence, charge, state) VALUES (?, ?, ?, ?, ?, 'paid')",
    id, held.show, email, pence, charge,
  );
  keep(holdId, id);
  return { id, show: held.show, email, pence, seats: held.seats, state: "paid" };
}

export function findOrder(id: string): Order | null {
  const row = one<Omit<Order, "seats">>("SELECT id, show_id AS show, email, pence, state FROM orders WHERE id = ?", id);
  if (!row) return null;
  const seats = all<{ seat: string }>("SELECT seat FROM allocations WHERE order_id = ?", id).map((s) => s.seat);
  return { ...row, seats };
}

/** Pays the customer back, unless somebody has already come in on the ticket. */
export async function refund(id: string): Promise<boolean> {
  const order = findOrder(id);
  if (!order || order.state === "refunded") return false;
  if (one("SELECT 1 FROM admissions WHERE order_id = ?", id)) return false;
  const { charge } = one<{ charge: string }>("SELECT charge FROM orders WHERE id = ?", id)!;
  await refundCard(charge, order.pence);
  change("UPDATE orders SET state = 'refunded' WHERE id = ?", id);
  giveBack(id);
  return true;
}

export function buyersOf(show: number): string[] {
  return all<{ email: string }>("SELECT DISTINCT email FROM orders WHERE show_id = ? AND state = 'paid'", show)
    .map((r) => r.email);
}
