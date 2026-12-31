import { Router, type Request, type Response } from "express";
import { isReady } from "../../../shared/status";
import { query } from "../db";
import { requestFeed } from "../media/worker";

export const publishRoutes = Router();

/** Lets listeners have an episode that has finished converting. */
async function publishEpisode(req: Request, res: Response): Promise<void> {
  const rows = await query("SELECT show_id, status FROM episodes WHERE id = $1", [req.params.id]);
  if (!rows.length || !isReady(rows[0].status)) {
    res.status(409).json({ error: "the episode is not ready" });
    return;
  }
  await query("UPDATE episodes SET status = 'published', published_at = now() WHERE id = $1", [req.params.id]);
  await requestFeed(rows[0].show_id);
  res.status(204).end();
}

publishRoutes.post("/episodes/:id/publish", publishEpisode);
