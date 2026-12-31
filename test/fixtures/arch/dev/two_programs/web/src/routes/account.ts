import { Router, type Request, type Response } from "express";
import { pricePence } from "../billing/plans";
import { query } from "../db";

export const accountRoutes = Router();

/** What a listener pays for, and what each will cost when it renews. */
async function showAccount(req: Request, res: Response): Promise<void> {
  const rows = await query(
    "SELECT id, show_id, plan, renews_on, ends_on FROM memberships WHERE listener_id = $1 ORDER BY renews_on",
    [req.params.listener],
  );
  res.json(rows.map((r) => ({ ...r, nextPence: r.ends_on ? 0 : pricePence(r.plan) })));
}

accountRoutes.get("/listeners/:listener/account", showAccount);
