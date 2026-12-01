import { BROWSER_DB } from "./naming";
import { client } from "./platform";

async function databaseFor(userId?: string): Promise<string> {
  if (!userId) return BROWSER_DB;
  return `@browser-db--${userId}`;
}

export async function bulkUpdate(statements: string[], userId?: string) {
  const dbId = await databaseFor(userId);
  return client().BulkUpdate({ database_id: dbId, statement: statements });
}

export async function queryOne(sql: string) {
  const dbId = await databaseFor();
  return client().Query({ database_id: dbId, statement: sql });
}
