import { testPool } from "./helpers/mockDb";

test("a lookup reads one row", async () => {
  const pool = testPool();
  await pool.query("select 1");
});
