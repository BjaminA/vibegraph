export const SERVER_DB = process.env.SERVER_DB_ID ?? "@server-db";

export interface ServerDb {
  queryMany(sql: string): Promise<unknown[]>;
  bulk(statements: string[]): Promise<void>;
}

export function serverDbFor(platform: any, databaseId: string = SERVER_DB): ServerDb {
  return {
    queryMany(sql: string) {
      return platform.Query({ database_id: databaseId, statement: sql });
    },
    bulk(statements: string[]) {
      return platform.BulkUpdate({ database_id: databaseId, statement: statements });
    },
  };
}
