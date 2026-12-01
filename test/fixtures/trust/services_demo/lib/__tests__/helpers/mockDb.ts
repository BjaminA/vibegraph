import { Pool } from "pg";

/** A pool the tests point at a throwaway database. */
export function testPool() {
  return new Pool({ connectionString: "postgres://localhost/test" });
}
