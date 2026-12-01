import { run } from "./warehouse";

export async function salesFor(region: string) {
  return run(region, `SELECT total FROM sales.orders WHERE region = '${region}'`);
}

export async function customers(region: string) {
  return run(region, "SELECT name FROM sales.customers");
}

export async function regions() {
  return run("east", "SELECT id, name FROM geo.regions");
}

// A client the code does not type: which database, the code does not say.
export async function audit(db: any) {
  return db.query("SELECT at, who FROM audit_log");
}
