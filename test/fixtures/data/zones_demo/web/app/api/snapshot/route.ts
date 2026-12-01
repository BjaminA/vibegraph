import fs from "node:fs/promises";
import path from "node:path";
import { CACHE_DIR } from "../../../lib/cacheRoot";
import { validateRows } from "../../../lib/validate";

/** The single writer of a company's snapshot, its docstring says. */
export async function POST(req: Request) {
  const { cn, data } = await req.json();
  const valid = validateRows(data);
  if (!valid.ok) return Response.json({ error: valid.error }, { status: 400 });
  const dir = path.join(CACHE_DIR(), "company", cn, "accounts");
  const serialized = JSON.stringify(data, null, 2);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "snapshot.json"), serialized, "utf8");
  await fs.writeFile(path.join(dir, "snapshot.meta.json"), JSON.stringify({ at: Date.now(), rows: data.length }));
  return Response.json({ ok: true });
}
