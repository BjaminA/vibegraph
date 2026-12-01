// Statements another module runs: an exported array of them.
export const RESET_LEDGER: string[] = [
  "DELETE FROM ledger",
  "INSERT INTO ledger (id, amount)" +
    " SELECT id, 0 FROM ledger_archive",
];
