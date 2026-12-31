import { Router, type Request, type Response } from "express";
import { needsReorder } from "../cupboard/reorder";
import { query } from "../support/db";
import { logEvent } from "../support/log";

export const dispenseRoutes = Router();

/** Takes packs off the shelf and says whether more should be ordered. */
async function dispenseMedicine(req: Request, res: Response): Promise<void> {
  const { packs } = req.body;
  const rows = await query(
    "UPDATE medicines SET packs = packs - $1 WHERE code = $2 AND packs >= $1 RETURNING packs, weekly_use",
    [packs, req.params.code],
  );
  if (!rows.length) {
    res.status(409).json({ error: "not enough on the shelf" });
    return;
  }
  logEvent("medicine_dispensed", { code: req.params.code, packs });
  res.json({ left: rows[0].packs, reorder: needsReorder(rows[0].packs, rows[0].weekly_use) });
}

dispenseRoutes.post("/medicines/:code/dispense", dispenseMedicine);
