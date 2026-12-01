import { bulkUpdate } from "./clientDb";

const CREATE = `CREATE TABLE IF NOT EXISTS ledger (id TEXT PRIMARY KEY, amount INTEGER)`;

export async function record(id: string, amount: number) {
  const insert = `INSERT INTO ledger (id, amount) VALUES ('${id}', ${amount})`;
  const later: string[] = [];
  later.push(`UPDATE ledger SET amount = ${amount} WHERE id = '${id}'`);
  return bulkUpdate([CREATE, insert, ...later]);
}

export async function saveNote(text: string) {
  return bulkUpdate([`INSERT INTO notes (text) VALUES ('${text}')`]);
}
