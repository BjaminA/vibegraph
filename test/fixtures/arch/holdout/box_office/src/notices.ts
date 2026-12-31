import { sendMail } from "./mail";
import { buyersOf } from "./orders";

/** Writes to everyone who bought a seat. Returns how many were told. */
export async function tellOfMove(show: { id: number; title: string }, startsAt: Date): Promise<number> {
  const buyers = buyersOf(show.id);
  for (const email of buyers) {
    await sendMail(email, `${show.title} has moved`, [`It now starts at ${startsAt.toUTCString()}.`]);
  }
  return buyers.length;
}
