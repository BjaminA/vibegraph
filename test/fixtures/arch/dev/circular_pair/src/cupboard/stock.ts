import { Router, type Request, type Response } from "express";
import { query } from "../support/db";
import { logEvent } from "../support/log";
import { needsReorder } from "./reorder";

export const stockRoutes = Router();

/** Every medicine on the shelf, with those to reorder marked. */
async function showStock(_req: Request, res: Response): Promise<void> {
  const rows = await query("SELECT code, name, packs, weekly_use FROM medicines ORDER BY name");
  res.json(rows.map((r) => ({ ...r, reorder: needsReorder(r.packs, r.weekly_use) })));
}

/** Adds the packs in a supplier's delivery. */
async function receiveDelivery(req: Request, res: Response): Promise<void> {
  const lines: { code: string; packs: number }[] = req.body.lines;
  for (const line of lines) {
    await query("UPDATE medicines SET packs = packs + $1 WHERE code = $2", [line.packs, line.code]);
  }
  logEvent("delivery_received", { lines: lines.length });
  res.status(204).end();
}

stockRoutes.get("/medicines", showStock);
stockRoutes.post("/deliveries", receiveDelivery);
