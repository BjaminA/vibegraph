import { findOrder } from "../orders";
import { change } from "../store";
import { readCode } from "./ticket-code";

export interface Admission {
  ok: boolean;
  seat?: string;
  reason?: string;
}

export function admit(code: string, show: number): Admission {
  const ticket = readCode(code);
  if (!ticket) return { ok: false, reason: "not one of our tickets" };
  const order = findOrder(ticket.order);
  if (!order || order.state !== "paid" || !order.seats.includes(ticket.seat)) {
    return { ok: false, reason: "this ticket was refunded" };
  }
  if (order.show !== show) return { ok: false, reason: "this ticket is for another show" };
  const added = change(
    "INSERT OR IGNORE INTO admissions (order_id, show_id, seat, at) VALUES (?, ?, ?, ?)",
    order.id, show, ticket.seat, Date.now(),
  );
  return added ? { ok: true, seat: ticket.seat } : { ok: false, reason: "already inside" };
}
