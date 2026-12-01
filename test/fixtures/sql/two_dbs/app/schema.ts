import { appRun } from "./appDb";
import { billingRun } from "./billingDb";

// One table name in two databases, with different columns.
const APP_ACCOUNTS = "CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT)";
const BILLING_ACCOUNTS = "CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT, balance INTEGER)";
// billing's ledger has a column the legacy one lacks
const BILLING_LEDGER = "CREATE TABLE IF NOT EXISTS ledger (id TEXT PRIMARY KEY, amount INTEGER, settled_at TEXT)";

export async function migrate() {
  await appRun([APP_ACCOUNTS]);
  await billingRun([BILLING_ACCOUNTS, BILLING_LEDGER]);
}
