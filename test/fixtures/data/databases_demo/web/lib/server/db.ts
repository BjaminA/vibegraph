export const LEDGER_DB = process.env.LEDGER_DB_ID ?? "@ledger-db";

export interface LedgerDb {
  queryMany(sql: string): Promise<unknown[]>;
}

export function ledgerDbFor(platform: any, databaseId: string = LEDGER_DB): LedgerDb {
  return {
    queryMany(sql: string) {
      return platform.Query({ database_id: databaseId, statement: sql });
    },
  };
}
