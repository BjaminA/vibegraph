import { Pool } from "pg";
import Database from "better-sqlite3";

const pool = new Pool();
const db = new Database("shop.db");

export async function addAudit(who: string) {
  await pool.query("INSERT INTO audit_log (actor, action, created_at) VALUES ($1, $2, now()) RETURNING id", [who, "login"]);
}

export async function dropSession(id: string) {
  await pool.query(`DELETE FROM sessions WHERE user_id = ${id}`);
}

export function findUser(id: number) {
  return db.prepare("SELECT id, email FROM users WHERE id = ?").get(id);
}

export async function tagged(sql: any, id: number) {
  return sql`SELECT id FROM orders WHERE customer_id = ${id}`;
}

export function fail() {
  throw new Error("insert returned nothing");
}
