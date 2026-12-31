import { Router, type Request, type Response } from "express";
import { needsReorder } from "../cupboard/reorder";
import { query } from "../support/db";

export const todayRoutes = Router();

/** The sheet printed each morning: who is coming in and what is running out. */
async function showToday(_req: Request, res: Response): Promise<void> {
  const visits = await query("SELECT starts_at, vet, animal_id FROM visits WHERE day = current_date AND cancelled_at IS NULL ORDER BY starts_at");
  const medicines = await query("SELECT code, packs, weekly_use FROM medicines ORDER BY code");
  const runningOut = medicines.filter((m) => needsReorder(m.packs, m.weekly_use)).map((m) => m.code);
  res.json({ visits, runningOut });
}

todayRoutes.get("/today", showToday);
