import { Router, type Request, type Response } from "express";
import { logEvent } from "../lib/log";
import { monthlyTotals } from "./totals";

export const revenueRoutes = Router();

/** Net revenue for each month of a year. */
async function showRevenue(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year ?? new Date().getFullYear());
  const months = await monthlyTotals(year);
  logEvent("revenue_viewed", { year });
  res.json({ year, months });
}

revenueRoutes.get("/revenue", showRevenue);
