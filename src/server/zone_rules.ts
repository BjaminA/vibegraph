// `writers-only` (2026-10-28, from a field review: a docstring said "the single
// writer is POST /api/accounts/snapshot" while a second component wrote the
// same file). The rule names a data zone (a file family under a cache root,
// as data-zones prints it, `*` for any segment, or a SQL table) and who may
// write it; it is checked against the writes file_zones.ts and sql_zones.ts
// read from the code. Three verdicts: an unknown zone is unverifiable, never
// a pass; a write outside the list is violated with its file and line.
// Dependency-free but for types and the path matcher, as the grammar needs.

import { pathAllowed } from "../shared/path_match.ts";
import type { FileZone } from "./file_zones.ts";
import type { SqlZone } from "./sql_zones.ts";
import { passed, violated, type RuleResult } from "./check_result.ts";

/** `runsIn` (2026-10-29, a field review's "writes to these stores happen only
 *  in this runtime"): a write is allowed where the code runs there
 *  (runs_in.ts), besides the files and functions named. */
export interface WritersOnlyCheck { rule: "writers-only"; zone: string; files?: string[]; functions?: string[]; allowTests?: boolean; runsIn?: "browser" | "server" }
export interface ZoneFacts { dataZones?: { files: FileZone[]; tables: SqlZone[] }; runsIn?: Record<string, "browser" | "server" | "both"> }
type Result = RuleResult; // the contract: check_result.ts

const strs = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string" && s.length > 0);

export function isWritersOnlyCheck(c: Record<string, unknown>): boolean {
  if (c.rule !== "writers-only" || typeof c.zone !== "string" || !c.zone.trim()) return false;
  if (c.files === undefined && c.functions === undefined && c.runsIn === undefined) return false;
  return (c.files === undefined || strs(c.files)) && (c.functions === undefined || strs(c.functions))
    && (c.allowTests === undefined || typeof c.allowTests === "boolean")
    && (c.runsIn === undefined || c.runsIn === "browser" || c.runsIn === "server");
}

/** a family key against a pattern: `*` matches one segment */
function keyMatches(pattern: string, key: string): boolean {
  const p = pattern.replace(/\{[^}]*\}/g, "*").split("/"), k = key.split("/");
  return p.length === k.length && p.every((s, i) => s === "*" || s === k[i]);
}

export function checkWritersOnly(facts: ZoneFacts, c: WritersOnlyCheck): Result {
  if (!facts.dataZones) return { verdict: "unverifiable", reason: "no data zones were supplied to this check. NOT treated as satisfied.", offenders: [] };
  const want = c.zone.trim();
  const fileHits = facts.dataZones.files.filter((z) => keyMatches(want, z.key));
  const table = facts.dataZones.tables.find((z) => z.table === want.toLowerCase());
  if (!fileHits.length && !table) {
    const near = [...facts.dataZones.files.map((z) => z.family), ...facts.dataZones.tables.map((z) => z.table)].filter((n) => n.includes(want.split("/").pop() ?? want)).slice(0, 3);
    return { verdict: "unverifiable", reason: `no zone the code reads or writes is \`${want}\`${near.length ? `; did you mean ${near.map((n) => `\`${n}\``).join(" or ")}?` : ""}. NOT treated as satisfied.`, offenders: [] };
  }
  const writes = [...fileHits.flatMap((z) => z.writers), ...(table?.writers ?? [])];
  if (c.runsIn && !facts.runsIn) return { verdict: "unverifiable", reason: `where code runs is not known to this check, so writes to \`${want}\` from ${c.runsIn} code cannot be told apart. NOT treated as satisfied.`, offenders: [] };
  const runsThere = (f: string) => !!c.runsIn && facts.runsIn?.[f] === c.runsIn;
  const allowed = (w: { file: string; fn: string }) => (!!c.functions?.length && c.functions.includes(w.fn)) || (!!c.files?.length && pathAllowed(w.file, c.files, { allowTests: c.allowTests })) || (!c.files?.length && !!c.allowTests && pathAllowed(w.file, [], { allowTests: true })) || runsThere(w.file);
  const offenders = writes.filter((w) => !allowed(w));
  const who = [...(c.files ?? []), ...(c.functions ?? []), ...(c.runsIn ? [`code that runs only in the ${c.runsIn}`] : [])].join(", ") || "(nobody)";
  // a writer nothing placed cannot be told apart: unverifiable, never a pass or a violation
  const unplaced = c.runsIn ? offenders.filter((w) => !facts.runsIn?.[w.file]) : [];
  const placedOff = offenders.filter((w) => !unplaced.includes(w));
  if (placedOff.length) {
    return violated(`\`${want}\` is written outside ${who}: ${placedOff.map((w) => `${w.fn} (${w.file}:${w.line}${c.runsIn ? `, runs in ${facts.runsIn?.[w.file]}` : ""})`).join(", ")}.`,
      placedOff.map((w) => `${w.file}:${w.line}`), "write sites in the data zones, placed by where the code runs");
  }
  if (unplaced.length) return { verdict: "unverifiable", reason: `\`${want}\` is written where nothing says the code runs: ${unplaced.slice(0, 4).map((w) => `${w.file}:${w.line}`).join(", ")}. NOT treated as satisfied.`, offenders: [] };
  return passed(writes.length ? `\`${want}\` is written only by ${[...new Set(writes.map((w) => `${w.fn} (${w.file})`))].join(", ")}; a path built at run time beyond what data-zones reads is not seen` : `nothing the code writes is \`${want}\` (it is only read)`,
    ["a path built at run time beyond what the data zones read"]);
}

export function describeWritersOnly(c: WritersOnlyCheck): string {
  return `only ${[...(c.files ?? []), ...(c.functions ?? []), ...(c.runsIn ? [`code that runs in the ${c.runsIn}`] : [])].join(", ")} write \`${c.zone}\``;
}
