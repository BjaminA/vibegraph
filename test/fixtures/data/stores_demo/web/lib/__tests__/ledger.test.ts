import { bulkUpdate } from "../clientDb";

export async function seedLedger() {
  await bulkUpdate([`INSERT INTO ledger (id, amount) VALUES ('t', 0)`]);
}
