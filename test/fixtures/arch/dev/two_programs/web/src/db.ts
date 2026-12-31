import { Pool } from "pg";

const pool = new Pool({
  host: process.env.WEB_DB_HOST ?? "localhost",
  user: process.env.WEB_DB_USER ?? "podcast_web",
});

/** Runs one parameterised statement and returns its rows. */
export async function query(text: string, values: unknown[] = []): Promise<any[]> {
  const result = await pool.query(text, values);
  return result.rows;
}
