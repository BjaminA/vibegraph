import { codeFor } from "./door/ticket-code";
import { sendMail } from "./mail";
import { pounds } from "./money";
import type { Order } from "./orders";
import { getShow } from "./shows";

/** Emails the buyer what they paid and one code per seat. */
export async function sendReceipt(order: Order): Promise<void> {
  const show = getShow(order.show);
  const tickets = order.seats.map((seat) => `${seat}: ${codeFor(order.id, seat)}`);
  await sendMail(order.email, `Your tickets for ${show?.title}`, [
    `Paid: ${pounds(order.pence)}`,
    `Starts: ${show?.startsAt}`,
    ...tickets,
  ]);
}
