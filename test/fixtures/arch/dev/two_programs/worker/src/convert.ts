import { Router, type Request, type Response } from "express";
import { canMove } from "../../shared/status";
import { lengthInSeconds, toMp3 } from "./audio";
import { query } from "./db";

export const convertRoutes = Router();

/** Converts one uploaded recording and records how it went. */
async function convertEpisode(req: Request, res: Response): Promise<void> {
  const { id } = req.body;
  const rows = await query("SELECT source_file, status FROM episodes WHERE id = $1", [id]);
  if (!rows.length || !canMove(rows[0].status, "converting")) {
    res.status(409).end();
    return;
  }
  await query("UPDATE episodes SET status = 'converting' WHERE id = $1", [id]);
  res.status(202).end();
  const target = `media/${id}.mp3`;
  try {
    await toMp3(rows[0].source_file, target);
    const seconds = await lengthInSeconds(target);
    await query("UPDATE episodes SET status = 'ready', audio_file = $1, seconds = $2 WHERE id = $3", [target, seconds, id]);
  } catch (error) {
    console.error("conversion failed", id, error);
    await query("UPDATE episodes SET status = 'failed' WHERE id = $1", [id]);
  }
}

convertRoutes.post("/conversions", convertEpisode);
