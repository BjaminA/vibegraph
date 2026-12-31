import { monthlyTotals } from "./sums";
import { logEvent } from "../util/logger";
import { Router, type Request, type Response } from "express";

export const revenueRoutes = Router();

/** Net revenue for each month of a year. */
async function showRevenue(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year ?? new Date().getFullYear());
  const months = await monthlyTotals(year);
  logEvent("revenue_viewed", { year });
  res.json({ year, months });
}

revenueRoutes.get("/revenue", showRevenue);
