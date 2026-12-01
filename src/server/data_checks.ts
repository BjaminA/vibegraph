// CHECKS OVER DATA (2026-10-30, a field review's §8 F). Four kinds standard
// enough to own; a project's own validator stays a `command` check. Pure,
// like the rest of the grammar's import closure: the data, its records and a
// JSON Schema validator arrive as facts (data_check_facts.ts), so this module
// knows only shapes, never the file system.
//
//   schema-conforms  {collection, schema?}  every record validates against the
//                    schema (the one the data map binds when none is named),
//                    with a standard implementation; JSON Schema is a published
//                    standard, so this is not a project convention
//   refs-resolve     {collection, field, to}  every value of the field names a
//                    record of `to` (by its name or its key): the inclusion
//                    dependency the data map found, held
//   unique           {collection, field}  no two records share the field's value
//   field-writers    {collection, field, by}  only these files or functions write
//                    the field (the code join's key paths); a function that writes
//                    the whole record without spelling the field is said apart
//
// `collection` is a data map glob (`data/jobs/*`), a collection's name, or a
// registry file. A record's VALUES never appear in a verdict: offenders are
// files, and a schema error is its path and message. New kinds: advice until a
// calibration record says they may block.

import { passed, violated, type RuleResult } from "./check_result.ts";

export interface SchemaConformsCheck { rule: "schema-conforms"; collection: string; schema?: string }
export interface RefsResolveCheck { rule: "refs-resolve"; collection: string; field: string; to: string }
export interface UniqueCheck { rule: "unique"; collection: string; field: string }
export interface FieldWritersCheck { rule: "field-writers"; collection: string; field: string; by: string[] }
export type DataCheck = SchemaConformsCheck | RefsResolveCheck | UniqueCheck | FieldWritersCheck;
export const DATA_RULES = ["schema-conforms", "refs-resolve", "unique", "field-writers"] as const;

type Result = RuleResult; // the contract: check_result.ts
type Rec = { file: string; name: string; r: Record<string, unknown> };
/** The data map, as much of it as a check reads (structural, so this module imports nothing). */
export interface DataMapLike {
  collections: Array<{ glob: string; name: string; files: number; sampled: number; schema?: { file: string }; fields: Array<{ key: string; id?: true; stem?: true }> }>;
  registries: Array<{ file: string; schema: { file: string } }>;
  code?: { fields: Array<{ target: string; path: string; op: "read" | "write"; file: string; fn: string; line: number }>; uses: Array<{ target: string; op: "read" | "write"; file: string; fn: string; line: number }> };
}
export interface DataFacts {
  dataMap?: () => DataMapLike | null;
  /** a target's records (sampled as the data map samples) */
  dataRecords?: (target: string) => Rec[] | null;
  /** schema errors per record file, or why the schema cannot be applied */
  schemaErrors?: (schema: string, rows: Rec[]) => { errors: Array<{ file: string; messages: string[] }> } | { unsupported: string };
}

const str = (x: unknown) => typeof x === "string" && x.trim().length > 0 && x.length <= 400 && !/[\r\n]/.test(x);
const strs = (x: unknown) => Array.isArray(x) && x.length > 0 && x.every(str);
const NOT_SATISFIED = "NOT treated as satisfied.";
const listed = (xs: string[]) => `${xs.slice(0, 4).join(", ")}${xs.length > 4 ? ` +${xs.length - 4}` : ""}`;

export function isDataCheck(c: Record<string, unknown>): boolean {
  if (!str(c.collection)) return false;
  if (c.rule === "schema-conforms") return c.schema === undefined || str(c.schema);
  if (c.rule === "refs-resolve") return str(c.field) && str(c.to);
  if (c.rule === "unique") return str(c.field);
  if (c.rule === "field-writers") return str(c.field) && strs(c.by);
  return false;
}

export function describeData(c: DataCheck): string {
  switch (c.rule) {
    case "schema-conforms": return `every record of \`${c.collection}\` conforms to ${c.schema ? `\`${c.schema}\`` : "its bound schema"}`;
    case "refs-resolve": return `every \`${c.field}\` of \`${c.collection}\` names a record of \`${c.to}\``;
    case "unique": return `no two records of \`${c.collection}\` share \`${c.field}\``;
    case "field-writers": return `only ${c.by.join(", ")} write \`${c.field}\` of \`${c.collection}\``;
  }
}

type Target = { glob: string; files: number; sampled: number; schema?: string; keys: string[] };
function target(dm: DataMapLike, op: string): Target | null {
  const c = dm.collections.find((x) => x.glob === op) ?? dm.collections.find((x) => x.name === op);
  if (c) return { glob: c.glob, files: c.files, sampled: c.sampled, ...(c.schema ? { schema: c.schema.file } : {}), keys: c.fields.filter((f) => !f.key.includes(".") && f.id && (f.stem || /^(_?id|slug|key|uuid|code)$/i.test(f.key))).map((f) => f.key) };
  const r = dm.registries.find((x) => x.file === op);
  return r ? { glob: r.file, files: 1, sampled: 1, schema: r.schema.file, keys: [] } : null;
}

/** A field's values in one record: `a`, `a.b`, through lists; a typed `{kind, id}` object gives its id. */
function valuesAt(r: Record<string, unknown>, field: string): string[] {
  let cur: unknown[] = [r];
  for (const k of field.split(".")) cur = cur.flatMap((x) => (x && typeof x === "object" && !Array.isArray(x) ? [(x as Record<string, unknown>)[k]] : [])).flatMap((x) => (Array.isArray(x) ? x : [x]));
  return cur.flatMap((x) => {
    if (typeof x === "string" || typeof x === "number") return [String(x)];
    if (x && typeof x === "object") { const e = Object.entries(x as Record<string, unknown>).find(([k, v]) => /^(_?id|slug|ref|key|uuid|code)$/i.test(k) && typeof v === "string"); return e ? [e[1] as string] : []; }
    return [];
  });
}

export function checkData(facts: DataFacts, c: DataCheck): Result {
  const dm = facts.dataMap?.() ?? null;
  if (!dm) return { verdict: "unverifiable", reason: `the data map is not available here. ${NOT_SATISFIED}`, offenders: [] };
  const t = target(dm, c.collection);
  if (!t) return { verdict: "unverifiable", reason: `no collection or registry \`${c.collection}\` in the data map (data-map lists them). ${NOT_SATISFIED}`, offenders: [] };
  const partly = t.sampled < t.files ? ` (the first ${t.sampled} of ${t.files} files were read)` : "";
  switch (c.rule) {
    case "schema-conforms": {
      const schema = c.schema ?? t.schema;
      if (!schema) return { verdict: "unverifiable", reason: `\`${t.glob}\` has no schema bound and the rule names none. ${NOT_SATISFIED}`, offenders: [] };
      const rows = facts.dataRecords?.(t.glob) ?? null;
      if (!rows?.length) return { verdict: "unverifiable", reason: `no record of \`${t.glob}\` could be read. ${NOT_SATISFIED}`, offenders: [] };
      const out = facts.schemaErrors?.(schema, rows);
      if (!out) return { verdict: "unverifiable", reason: `no JSON Schema validator here. ${NOT_SATISFIED}`, offenders: [] };
      if ("unsupported" in out) return { verdict: "unverifiable", reason: `${out.unsupported}. ${NOT_SATISFIED}`, offenders: [] };
      if (out.errors.length) return violated(`${out.errors.length} of ${rows.length} record(s) of \`${t.glob}\` do not conform to \`${schema}\`${partly}`, out.errors.slice(0, 8).map((e) => `${e.file}: ${e.messages.slice(0, 2).join("; ")}`), "each record read against the JSON Schema");
      if (partly) return { verdict: "unverifiable", reason: `${rows.length} record(s) conform${partly}; the rest were not read. ${NOT_SATISFIED}`, offenders: [] };
      return passed(`all ${rows.length} record(s) of \`${t.glob}\` conform to \`${schema}\``, ["what the records mean: only their shape against the schema"]);
    }
    case "refs-resolve": {
      const to = target(dm, c.to);
      if (!to) return { verdict: "unverifiable", reason: `no collection \`${c.to}\` to resolve into. ${NOT_SATISFIED}`, offenders: [] };
      const rows = facts.dataRecords?.(t.glob) ?? [], there = facts.dataRecords?.(to.glob) ?? [];
      const names = new Set(there.flatMap((x) => [x.name, ...to.keys.map((k) => x.r[k]).filter((v) => typeof v === "string" || typeof v === "number").map(String)]));
      let n = 0;
      const bad = new Set<string>();
      for (const row of rows) for (const v of valuesAt(row.r, c.field)) { n++; if (!names.has(v)) bad.add(row.file); }
      if (!n) return { verdict: "unverifiable", reason: `no record of \`${t.glob}\` has \`${c.field}\`. ${NOT_SATISFIED}`, offenders: [] };
      if (bad.size) return violated(`${bad.size} record file(s) of \`${t.glob}\` name a \`${c.field}\` that is no record of \`${to.glob}\`${partly}`, [...bad].slice(0, 8), "the field's values in the records read, against the keys of the target collection");
      if (partly || to.sampled < to.files) return { verdict: "unverifiable", reason: `all ${n} value(s) read resolve, but not every file was read${partly || ` (of \`${to.glob}\`)`}. ${NOT_SATISFIED}`, offenders: [] };
      return passed(`all ${n} \`${c.field}\` value(s) of \`${t.glob}\` name a record of \`${to.glob}\``, ["a reference made by the code at run time, not written in the records"]);
    }
    case "unique": {
      const rows = facts.dataRecords?.(t.glob) ?? [];
      const seen = new Map<string, string[]>();
      for (const row of rows) for (const v of new Set(valuesAt(row.r, c.field))) seen.set(v, [...(seen.get(v) ?? []), row.file]);
      if (!seen.size) return { verdict: "unverifiable", reason: `no record of \`${t.glob}\` has \`${c.field}\`. ${NOT_SATISFIED}`, offenders: [] };
      const dup = [...seen.values()].filter((fs) => fs.length > 1);
      if (dup.length) return violated(`${dup.length} value(s) of \`${c.field}\` are shared by more than one record${partly}`, dup.slice(0, 8).map((fs) => `${listed(fs)} share one`), "the field's values across the records read");
      if (partly) return { verdict: "unverifiable", reason: `no two of the records read share it${partly}. ${NOT_SATISFIED}`, offenders: [] };
      return passed(`the ${seen.size} value(s) of \`${c.field}\` across \`${t.glob}\` are distinct`, ["a record made at run time, outside the files"]);
    }
    case "field-writers": {
      if (!dm.code) return { verdict: "unverifiable", reason: `the code was not read with the data, so its writers are not known. ${NOT_SATISFIED}`, offenders: [] };
      const allowed = (file: string, fn: string) => c.by.some((b) => b === fn || file === b || file.startsWith(b.endsWith("/") ? b : `${b}/`) || (b.includes("*") && new RegExp(`^${b.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(file)));
      const writes = dm.code.fields.filter((f) => f.target === t.glob && f.op === "write" && (f.path === c.field || f.path.startsWith(`${c.field}.`) || f.path.startsWith(`${c.field}[]`) || c.field.startsWith(`${f.path}.`)));
      const bad = writes.filter((f) => !allowed(f.file, f.fn));
      const spelled = new Set(writes.map((f) => `${f.file}|${f.fn}`));
      const whole = new Set(dm.code.uses.filter((u) => u.target === t.glob && u.op === "write" && !spelled.has(`${u.file}|${u.fn}`) && !allowed(u.file, u.fn)).map((u) => `${u.fn} (${u.file}:${u.line})`));
      const aside = whole.size ? `; ${whole.size} other function(s) write \`${t.glob}\` records without spelling the field (${listed([...whole])}), not counted` : "";
      if (bad.length) return violated(`\`${c.field}\` of \`${t.glob}\` is written outside ${c.by.join(", ")}${aside}`, bad.slice(0, 8).map((f) => `${f.fn} (${f.file}:${f.line})`), "the code's writes of the field, by key path");
      if (!writes.length) return { verdict: "unverifiable", reason: `no code spells a write of \`${c.field}\` on \`${t.glob}\`${aside}. ${NOT_SATISFIED}`, offenders: [] };
      return passed(`the ${writes.length} write(s) of \`${c.field}\` are in ${c.by.join(", ")}${aside}`, ["a write of the field through a computed key, or a copy of the whole record"]);
    }
  }
}
