import { client } from "./platform";

// The app's own database.
export async function appQuery(sql: string) {
  return client().Query({ database_id: "@app-db", statement: sql });
}

export async function appRun(statements: string[]) {
  return client().BulkUpdate({ database_id: "@app-db", statement: statements });
}
