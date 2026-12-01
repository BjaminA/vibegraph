import { readFileSync } from "node:fs";
import * as path from "node:path";

const CACHE_ROOT = process.env.CACHE_ROOT ?? "/srv/cache";

export function report(cn: string) {
  return JSON.parse(readFileSync(path.join(CACHE_ROOT, "company", cn, "accounts", "report.json"), "utf-8"));
}
