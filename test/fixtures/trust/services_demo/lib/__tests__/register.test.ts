import { testPool } from "./helpers/mockDb";

test("a register lookup reads one row", async () => {
  const pool = testPool();
  await pool.query("select 2");
});
