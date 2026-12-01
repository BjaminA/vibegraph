import { appQuery } from "./appDb";
import { billingQuery } from "./billingDb";

// billing's accounts has a balance: no finding
export async function balanceOf(id: string) {
  return billingQuery(`SELECT balance FROM accounts WHERE id = '${id}'`);
}

// the app's accounts has no nickname: a finding
export async function nicknameOf(id: string) {
  return appQuery(`SELECT nickname FROM accounts WHERE id = '${id}'`);
}

// no DDL for the app's database defines orders: a finding
export async function ordersOf(id: string) {
  return appQuery(`SELECT total FROM orders WHERE account_id = '${id}'`);
}

// a schema the DDL never names is another database's: no finding
export async function areas() {
  return appQuery(`SELECT name FROM geo.areas`);
}

// billing's ledger has settled_at, though the legacy one does not: no finding
export async function settledAt(id: string) {
  return billingQuery(`SELECT settled_at FROM ledger WHERE id = '${id}'`);
}
