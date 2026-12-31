import { Router, type Request, type Response } from "express";
import { nextDayWithSpace } from "../appointments/calendar";
import { query } from "../support/db";
import { logEvent } from "../support/log";

export const cancelRoutes = Router();

/** Frees the time a visit held and offers the next day with space. */
async function cancelAppointment(req: Request, res: Response): Promise<void> {
  const rows = await query(
    "UPDATE visits SET cancelled_at = now() WHERE id = $1 AND cancelled_at IS NULL RETURNING vet, day",
    [req.params.id],
  );
  if (!rows.length) {
    res.status(404).end();
    return;
  }
  const offer = await nextDayWithSpace(rows[0].vet, rows[0].day);
  logEvent("visit_cancelled", { id: req.params.id });
  res.json({ offer });
}

cancelRoutes.post("/visits/:id/cancel", cancelAppointment);
