import type { LedgerDb } from "./db";

export async function pointsOf(db: LedgerDb, id: string) {
  return db.queryMany(`SELECT amount FROM points_ledger WHERE id = '${id}'`);
}
