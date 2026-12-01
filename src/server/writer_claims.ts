// "THE SINGLE WRITER IS X" AS A CHECK (2026-10-28, from a field review: a module
// header said "the single writer is `POST /api/accounts/snapshot`" while a second
// component wrote the same cache file). For a harvested sentence that claims a
// writer, the `writers-only` clause it maps to: the writer is what it names (a
// route's handler file, a file); the zone is the one the sentence names by its
// file or table name, else the one of the writer's zones that the code shows
// another writer for (the zone the claim is about), else the writer's only zone.
// A suggestion for a reader to state, never stored here.

import type { FileZone } from "./file_zones.ts";
import type { SqlZone } from "./sql_zones.ts";

const WRITER_CLAIM = /\b(single|only|sole|one)\s+writer\b|\bwritten\s+only\s+by\b|\bonly\s+\S+(\s+\S+)?\s+(writes|may write|should write)\b/i;

export function isWriterClaim(text: string): boolean { return WRITER_CLAIM.test(text); }

export function suggestWritersOnly(text: string, named: string[], zones: { files: FileZone[]; tables: SqlZone[] }): Record<string, unknown> | undefined {
  if (!named.length || !isWriterClaim(text)) return undefined;
  // the writer is what the sentence names that writes something (a module header's own file may not)
  const writes = new Set([...zones.files.flatMap((z) => z.writers), ...zones.tables.flatMap((z) => z.writers)].map((w) => w.file));
  const writerFiles = named.filter((f) => writes.has(f));
  if (!writerFiles.length) return undefined;
  const mine = [
    ...zones.files.filter((z) => z.writers.some((w) => writerFiles.includes(w.file))).map((z) => ({ zone: z.key, name: z.family.split("/").pop() ?? z.family, others: z.writers.some((w) => !writerFiles.includes(w.file)) })),
    ...zones.tables.filter((z) => z.writers.some((w) => writerFiles.includes(w.file))).map((z) => ({ zone: z.table, name: z.table, others: z.writers.some((w) => !writerFiles.includes(w.file)) })),
  ];
  const said = mine.filter((z) => text.includes(z.name));
  const pick = said.length === 1 ? said[0] : said.length ? undefined : mine.filter((z) => z.others).length === 1 ? mine.find((z) => z.others) : mine.length === 1 ? mine[0] : undefined;
  return pick ? { rule: "writers-only", zone: pick.zone, files: writerFiles } : undefined;
}
