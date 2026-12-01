import type { ServerDb } from "./db";

// Filled by an import job that is not in this repository.
export async function imported(db: ServerDb) {
  return db.queryMany(`SELECT * FROM imports`);
}
