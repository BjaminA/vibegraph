import { Router, type Request, type Response } from "express";
import { pricePence } from "../billing/plans";
import { nextRenewal } from "../billing/renewal";
import { query } from "../db";
import { logEvent } from "../log";

export const memberRoutes = Router();

/** Starts a listener's paid support of a show. */
async function joinShow(req: Request, res: Response): Promise<void> {
  const { listener, plan } = req.body;
  const renews = nextRenewal(new Date(), plan);
  const rows = await query(
    "INSERT INTO memberships (listener_id, show_id, plan, pence, renews_on) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [listener, req.params.show, plan, pricePence(plan), renews],
  );
  logEvent("membership_started", { id: rows[0].id, plan });
  res.status(201).json({ id: rows[0].id, renews });
}

/** Stops a membership at the end of the time already paid for. */
async function leaveShow(req: Request, res: Response): Promise<void> {
  await query("UPDATE memberships SET ends_on = renews_on WHERE id = $1", [req.params.id]);
  logEvent("membership_ended", { id: req.params.id });
  res.status(204).end();
}

memberRoutes.post("/shows/:show/members", joinShow);
memberRoutes.delete("/memberships/:id", leaveShow);
