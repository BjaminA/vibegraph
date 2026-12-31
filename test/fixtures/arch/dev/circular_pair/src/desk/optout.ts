import { Router, type Request, type Response } from "express";
import { query } from "../support/db";
import { logEvent } from "../support/log";

export const optOutRoutes = Router();

/** Records that an owner wants no more texts. */
async function optOut(req: Request, res: Response): Promise<void> {
  await query("UPDATE owners SET texts_allowed = false WHERE id = $1", [req.params.id]);
  logEvent("owner_opted_out", { id: req.params.id });
  res.status(204).end();
}

optOutRoutes.post("/owners/:id/opt-out", optOut);
