import { writeFile } from "node:fs/promises";
import { Router, type Request, type Response } from "express";
import { query } from "./db";

export const feedRoutes = Router();

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Writes a show's RSS file from its published episodes. */
async function writeFeed(req: Request, res: Response): Promise<void> {
  const show = Number(req.body.show);
  const rows = await query(
    "SELECT title, audio_file, seconds FROM episodes WHERE show_id = $1 AND status = 'published' ORDER BY published_at DESC",
    [show],
  );
  const items = rows.map((r) => `<item><title>${escape(r.title)}</title><enclosure url="/${r.audio_file}" type="audio/mpeg"/></item>`);
  await writeFile(`feeds/${show}.xml`, `<rss version="2.0"><channel>${items.join("")}</channel></rss>`);
  res.status(204).end();
}

feedRoutes.post("/feeds", writeFeed);
