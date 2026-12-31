import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://localhost/parcels" });

export async function rows<T = any>(sql: string, values: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, values)).rows;
}

export async function first<T = any>(sql: string, values: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(sql, values))[0];
}

export const closePool = () => pool.end();
