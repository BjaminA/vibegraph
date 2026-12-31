import { Router, type Request, type Response } from "express";
import { logEvent } from "../lib/log";
import { monthlyTotals } from "../revenue/totals";

export const downloadRoutes = Router();

/** The year's monthly totals as a CSV file. */
async function downloadRevenue(req: Request, res: Response): Promise<void> {
  const year = Number(req.params.year);
  const months = await monthlyTotals(year);
  const lines = ["month,net", ...months.map((m) => `${m.month},${m.net}`)];
  logEvent("revenue_downloaded", { year, rows: months.length });
  res.type("text/csv").send(lines.join("\n"));
}

downloadRoutes.get("/revenue/:year/download", downloadRevenue);
