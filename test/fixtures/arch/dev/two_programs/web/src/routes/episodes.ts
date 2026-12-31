import { Router, type Request, type Response } from "express";
import { isReady } from "../../../shared/status";
import { query } from "../db";
import { refusal } from "../media/recording";
import { requestConversion } from "../media/worker";

export const episodeRoutes = Router();

/** Records an uploaded recording and has it converted. */
async function createEpisode(req: Request, res: Response): Promise<void> {
  const { show, title, file, type, bytes } = req.body;
  const reason = refusal(type, bytes);
  if (reason) {
    res.status(415).json({ error: reason });
    return;
  }
  const rows = await query(
    "INSERT INTO episodes (show_id, title, source_file, status) VALUES ($1, $2, $3, 'uploaded') RETURNING id",
    [show, title, file],
  );
  await requestConversion(rows[0].id);
  res.status(202).json({ id: rows[0].id });
}

/** One episode, and whether it can be published yet. */
async function showEpisode(req: Request, res: Response): Promise<void> {
  const rows = await query("SELECT id, title, status, seconds FROM episodes WHERE id = $1", [req.params.id]);
  if (!rows.length) {
    res.status(404).end();
    return;
  }
  res.json({ ...rows[0], ready: isReady(rows[0].status) });
}

episodeRoutes.post("/episodes", createEpisode);
episodeRoutes.get("/episodes/:id", showEpisode);
