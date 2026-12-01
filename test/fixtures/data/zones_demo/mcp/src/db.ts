import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/** Keep one company row, the newest name winning. */
export async function upsertCompany(cn: string, name: string) {
  await pool.query("insert into md.company (company_number, name) values ($1, $2) on conflict (company_number) do update set name = excluded.name", [cn, name]);
}

/** A company's past states; the table is named past where the parser cuts the text. */
export async function history(cn: string) {
  const r = await pool.query("select h.company_number, h.name, h.status, h.incorporated_on, h.dissolved_on from md.company_history h where h.company_number = $1", [cn]);
  return r.rows;
}

/** Who controls a company. */
export async function controllers(cn: string) {
  const r = await pool.query(`select p.name from md.company c join md.psc p on p.company_number = c.company_number where c.company_number = $1`, [cn]);
  return r.rows;
}
