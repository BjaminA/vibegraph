import { Pool } from "pg";

// One pool per region; which database a region is, the deploy says.
function urlFor(region: string) {
  if (region === "north") return process.env.NORTH_DATABASE_URL;
  if (region === "south") return process.env.SOUTH_DATABASE_URL;
  return process.env.EAST_DATABASE_URL;
}

export async function run(region: string, sql: string) {
  const pool = new Pool({ connectionString: urlFor(region) });
  return pool.query(sql);
}
