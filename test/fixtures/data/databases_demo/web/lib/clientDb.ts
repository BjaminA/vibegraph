import { APP_DB } from "./naming";
import { client } from "./platform";

export async function bulkUpdate(statements: string[]) {
  const dbId = APP_DB;
  return client().BulkUpdate({ database_id: dbId, statement: statements });
}
