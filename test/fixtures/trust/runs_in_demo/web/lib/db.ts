import "server-only";
import { Pool } from "pg";
import type { Order } from "./types";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export async function listOrders(): Promise<Order[]> {
  const r = await pool.query("select id, total from orders");
  return r.rows;
}

export async function refund(id: string) {
  await pool.query("update orders set refunded = true where id = $1", [id]);
}
