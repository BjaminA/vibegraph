import { Pool } from "pg";

const pool = new Pool({
  host: process.env.LEDGER_HOST ?? "localhost",
  user: process.env.LEDGER_USER ?? "ledger_app",
});

/** Runs one parameterised statement and returns its rows. */
export async function query(text: string, values: unknown[] = []): Promise<any[]> {
  const result = await pool.query(text, values);
  return result.rows;
}
