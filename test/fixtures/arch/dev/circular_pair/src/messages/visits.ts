import { Router, type Request, type Response } from "express";
import { addDays, previousOpenDay } from "../appointments/calendar";
import { query } from "../support/db";
import { sendText } from "./sms";

export const visitRoutes = Router();

/** Texts the owner of every animal due in on the next open day. */
async function sendVisitReminders(req: Request, res: Response): Promise<void> {
  const today: string = req.body.today;
  const rows = await query(
    "SELECT v.day::text AS day, v.starts_at, a.name, a.owner_id FROM visits v JOIN animals a ON a.id = v.animal_id WHERE v.day > $1 AND v.day <= $2 AND v.cancelled_at IS NULL",
    [today, addDays(today, 4)],
  );
  let sent = 0;
  for (const row of rows) {
    if (previousOpenDay(row.day) !== today) continue;
    if (await sendText(row.owner_id, `${row.name} is due in on ${row.day} at ${row.starts_at}.`)) sent++;
  }
  res.json({ sent });
}

visitRoutes.post("/texts/visits", sendVisitReminders);
