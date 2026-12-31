import { Router, type Request, type Response } from "express";
import { query } from "../support/db";
import { sendText } from "./sms";

export const vaccineRoutes = Router();

/** Texts the owner of every animal whose booster falls due this month. */
async function sendVaccineNotices(_req: Request, res: Response): Promise<void> {
  const rows = await query(
    "SELECT name, owner_id FROM animals WHERE date_trunc('month', booster_due) = date_trunc('month', now())",
  );
  let sent = 0;
  for (const row of rows) {
    if (await sendText(row.owner_id, `${row.name}'s booster is due this month. Please ring to arrange it.`)) sent++;
  }
  res.json({ sent });
}

vaccineRoutes.post("/texts/vaccines", sendVaccineNotices);
