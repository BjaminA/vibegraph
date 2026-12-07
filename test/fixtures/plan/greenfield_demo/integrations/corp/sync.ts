// An unrelated integration: it syncs company records from a partner's
// platform. It is NOT the planned portal; it only shares a client package
// with the planned command host.
import { OrbitClient } from "@acme/orbit-client";
import { createClient } from "@supabase/supabase-js";

export async function syncCorp(token: string): Promise<number> {
  const orbit = new OrbitClient(token);
  const rows = await orbit.listCompanies();
  const db = createClient("https://example.invalid", token);
  await db.from("companies").upsert(rows);
  return rows.length;
}
