import { bulkUpdate } from "./clientDb";

export async function award(id: string, amount: number) {
  return bulkUpdate([`INSERT INTO points_ledger (id, amount) VALUES ('${id}', ${amount})`]);
}
