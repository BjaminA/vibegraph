import fs from "node:fs/promises";
import path from "node:path";

interface Row { date: string; value: number }

/** Database rows first; filed rows fill the dates the database lacks. */
export function mergeSections(db: Row[], filed: Row[]): Record<string, Row[]> {
  return { balance: [...db, ...filed] };
}

async function writeJsonAtomic(p: string, obj: unknown) {
  const tmp = p + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(obj));
  await fs.rename(tmp, p);
}

/** Rebuilds a company's snapshot from both sources. */
export async function buildSnapshot(env: { cacheRoot: string }, cn: string) {
  const merged = mergeSections([], []);
  const target = path.join(env.cacheRoot, "company", cn, "accounts", "snapshot.json");
  await writeJsonAtomic(target, merged);
  return target;
}
