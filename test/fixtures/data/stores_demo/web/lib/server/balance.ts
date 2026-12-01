import type { ServerDb } from "./db";
import { RESET_LEDGER } from "./schema";

export async function balanceOf(db: ServerDb, id: string) {
  return db.queryMany(`SELECT amount FROM ledger WHERE id = '${id}'`);
}

export async function notesOf(db: ServerDb) {
  return db.queryMany(`SELECT text FROM notes`);
}

// Statements built in one function and run by another.
function settleStatements(id: string): string[] {
  const release = `DELETE FROM holds WHERE id = '${id}'`;
  return [release];
}

export async function settle(db: ServerDb, id: string) {
  return db.bulk(settleStatements(id));
}

export async function reset(db: ServerDb) {
  return db.bulk(RESET_LEDGER);
}
