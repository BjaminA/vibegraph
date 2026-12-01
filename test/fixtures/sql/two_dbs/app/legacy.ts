// An older setup that creates `ledger` through a connection the code does not
// name: it cannot be told apart from billing's database, nor joined to it.
const LEGACY_LEDGER = "CREATE TABLE IF NOT EXISTS ledger (id TEXT PRIMARY KEY, amount INTEGER)";

export async function setupLegacy(conn: any) {
  return conn.exec(LEGACY_LEDGER);
}
