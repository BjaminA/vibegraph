import { Pool } from "pg";

const pool = new Pool({
  host: process.env.WORKER_DB_HOST ?? "localhost",
  user: process.env.WORKER_DB_USER ?? "podcast_worker",
  max: 2,
});

/** Runs one parameterised statement and returns its rows. */
export async function query(text: string, values: unknown[] = []): Promise<any[]> {
  const result = await pool.query(text, values);
  return result.rows;
}
