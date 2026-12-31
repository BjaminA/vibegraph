import { readFile } from "node:fs/promises";
import { query } from "../support/db";

/** Loads the old spreadsheet, one "code,name,packs,weekly use" line each. */
export async function importSheet(path: string): Promise<number> {
  const text = await readFile(path, "utf-8");
  const lines = text.split("\n").slice(1).filter(Boolean);
  for (const line of lines) {
    const [code, name, packs, weeklyUse] = line.split(",");
    await query(
      "INSERT INTO medicines (code, name, packs, weekly_use) VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING",
      [code, name, Number(packs), Number(weeklyUse)],
    );
  }
  return lines.length;
}
