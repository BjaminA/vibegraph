import { Router, type Request, type Response } from "express";
import { query } from "../lib/db";

export const healthRoutes = Router();

/** Answers the load balancer once the database answers. */
async function showHealth(_req: Request, res: Response): Promise<void> {
  await query("SELECT 1");
  res.json({ ok: true });
}

healthRoutes.get("/health", showHealth);
