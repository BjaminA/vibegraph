// The server reading through the browser's own funnel: the same store.
import { queryOne } from "../clientDb";

export async function lastNote() {
  return queryOne(`SELECT text FROM notes ORDER BY rowid DESC LIMIT 1`);
}
