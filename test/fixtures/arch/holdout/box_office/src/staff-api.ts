import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { admit } from "./door/admission";
import { headcount } from "./door/headcount";
import { refund } from "./orders";
import { settings } from "./settings";
import { createShow, moveTo } from "./shows";

type Req = FastifyRequest<{ Params: Record<string, string>; Body: any }>;

async function checkPin(req: FastifyRequest, reply: FastifyReply) {
  if (!settings.staffPin || req.headers["x-pin"] !== settings.staffPin) {
    return reply.code(401).send();
  }
}

async function addShow(req: Req, reply: FastifyReply) {
  const { title, startsAt, stallsPence, circlePence } = req.body;
  return reply.code(201).send({ id: createShow(title, new Date(startsAt), stallsPence, circlePence) });
}

/** Changes a show's date and tells everyone who has a ticket. */
async function moveShow(req: Req, reply: FastifyReply) {
  const told = await moveTo(Number(req.params.show), new Date(req.body.startsAt));
  return reply.send({ told });
}

async function refundOrder(req: Req, reply: FastifyReply) {
  const done = await refund(req.params.order);
  return done ? reply.code(204).send() : reply.code(409).send({ error: "already used or refunded" });
}

/** Reads the code on a ticket and lets its holder in once. */
async function admitTicket(req: Req, reply: FastifyReply) {
  const result = admit(req.body.code, Number(req.params.show));
  return reply.code(result.ok ? 200 : 409).send(result);
}

async function showHeadcount(req: Req, reply: FastifyReply) {
  return reply.send(headcount(Number(req.params.show)));
}

export async function staffApi(app: FastifyInstance) {
  app.addHook("preHandler", checkPin);
  app.post("/shows", addShow);
  app.patch("/shows/:show", moveShow);
  app.post("/orders/:order/refund", refundOrder);
  app.post("/shows/:show/admissions", admitTicket);
  app.get("/shows/:show/headcount", showHeadcount);
}
