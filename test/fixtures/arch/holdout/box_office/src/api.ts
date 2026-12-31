import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { hold, release } from "./holds";
import { findOrder, placeOrder } from "./orders";
import { sendReceipt } from "./receipts";
import { seatsFor } from "./seat-map";
import { listShows } from "./shows";

type Req = FastifyRequest<{ Params: Record<string, string>; Body: any }>;

/** Shows still to come, soonest first. */
async function whatsOn(_req: Req, reply: FastifyReply) {
  return reply.send(listShows(new Date()));
}

/** Every seat for a show, marked free, held or sold. */
async function showSeats(req: Req, reply: FastifyReply) {
  return reply.send(seatsFor(Number(req.params.show)));
}

/** Keeps seats for ten minutes while the customer pays. */
async function holdSeats(req: Req, reply: FastifyReply) {
  const held = hold(Number(req.params.show), req.body.seats);
  if (!held) return reply.code(409).send({ error: "one of those seats has gone" });
  return reply.code(201).send(held);
}

async function releaseSeats(req: Req, reply: FastifyReply) {
  release(req.params.hold);
  return reply.code(204).send();
}

/** Charges the card for the held seats and emails the tickets. */
async function payOrder(req: Req, reply: FastifyReply) {
  const order = await placeOrder(req.body.hold, req.body.email, req.body.cardToken);
  if (!order) return reply.code(402).send({ error: "the payment did not go through" });
  await sendReceipt(order);
  return reply.code(201).send({ order: order.id, pence: order.pence });
}

async function showOrder(req: Req, reply: FastifyReply) {
  const order = findOrder(req.params.order);
  return order ? reply.send(order) : reply.code(404).send();
}

async function resendReceipt(req: Req, reply: FastifyReply) {
  const order = findOrder(req.params.order);
  if (!order) return reply.code(404).send();
  await sendReceipt(order);
  return reply.code(202).send();
}

export async function publicApi(app: FastifyInstance) {
  app.get("/shows", whatsOn);
  app.get("/shows/:show/seats", showSeats);
  app.post("/shows/:show/holds", holdSeats);
  app.delete("/holds/:hold", releaseSeats);
  app.post("/orders", payOrder);
  app.get("/orders/:order", showOrder);
  app.post("/orders/:order/receipt", resendReceipt);
}
