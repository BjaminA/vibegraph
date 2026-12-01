import { readFile } from "node:fs/promises";
import path from "node:path";

/** A company's balance sheet, from its snapshot. */
export async function financials(cacheRoot: string, cn: string) {
  const snapshotFile = path.join(cacheRoot, "company", cn, "accounts", "snapshot.json");
  let rawData: unknown;
  rawData = JSON.parse(await readFile(snapshotFile, "utf8"));
  const rows = rawData as Array<{ date: string; value: number }>;
  return rows.map((r) => r.value);
}
