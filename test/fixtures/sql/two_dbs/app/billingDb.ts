import { client } from "./platform";

// Billing keeps its own database.
export async function billingQuery(sql: string) {
  return client().Query({ database_id: "@billing-db", statement: sql });
}

export async function billingRun(statements: string[]) {
  return client().BulkUpdate({ database_id: "@billing-db", statement: statements });
}
