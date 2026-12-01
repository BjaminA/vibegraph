import { execSync } from "node:child_process";
import { findRow } from "../../../lib/caller";

export async function GET(req: Request) {
  const row = await findRow(new URL(req.url).searchParams.get("id"));
  if (!row.ok) return Response.json({ error: "missing" }, { status: row.status });
  return new Response(execSync("cat /tmp/rows").toString());
}
