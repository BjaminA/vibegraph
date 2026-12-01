// THE DATA LENS'S RECORD (2026-10-30, a field review's §8 G: "a Data lens shows
// collections as boxes, sized by count, with their schema badge; reference
// edges labelled with cardinality and coverage; vocabularies; for each
// collection, the threads that read and write it; a drill-down per field").
// The data map (data_map.ts, with the code) made compact for the page, read on
// demand like the data folders (data_layout.ts): at most every ten seconds,
// never in a derived pass. Keys, types, counts and the code's own names only:
// no record's value, and no enum's values either (the page has the count).

import { buildDataMap } from "./data_map.ts";
import { buildSqlSchema, definitionsFor, type SqlTableDef } from "./sql_schema.ts";
import { deriveSqlZones } from "./sql_zones.ts";
import { sqlStoresFor } from "./data_zones.ts";
import { threadOwnerFiles } from "../shared/thread_owner.ts";

export interface DataLensField { key: string; types: string[]; share: number; primary?: true; values?: number; date?: true; ref?: string; readIn?: string[]; writtenIn?: string[] }
export interface DataLensBox {
  /** `table` (2026-11-01, M-SQL): a SQL table the project's DDL defines */
  id: string; label: string; source: string; kind: "collection" | "registry" | "table";
  /** a table's: where its DDL is, and whether the migrations or the code made it */
  sql?: { at: string; from: "migration" | "code" };
  files: number; records: number; format?: string;
  schema?: { file: string; by: string; drift: number };
  fields: DataLensField[];
  vocabularies: Array<{ at: string; kind: string; nodes: number; depth?: number; onto?: string }>;
  threads: { read: string[]; write: string[] };
  readBy: string[]; writtenBy: string[];
}
export interface DataLens {
  boxes: DataLensBox[];
  references: Array<{ from: string; to: string; field: string; many: boolean; coverage: number; how: string; agree?: number }>;
  lineage: Array<{ from: string; to: string; threads: number }>;
  /** what the lens could not say */
  limits: string[];
}

let memo: { root: string; key: string; at: number; lens: DataLens } | null = null;

export function dataLensNow(root: string, env: { files?: Record<string, unknown>; threads?: unknown[] }, freshMs = 10_000, now = Date.now()): DataLens {
  const files = env.files ?? {};
  const key = `${Object.keys(files).length}:${(env.threads ?? []).length}`;
  if (memo && memo.root === root && memo.key === key && now - memo.at < freshMs) return memo.lens;
  const lens = dataLens(root, env);
  memo = { root, key, at: now, lens };
  return lens;
}

export function dataLens(root: string, env: { files?: Record<string, unknown>; threads?: unknown[] }): DataLens {
  const m = buildDataMap(root, { files: env.files ?? {}, threads: env.threads ?? [] });
  const at = (u: { fn: string; file: string }) => `${u.fn} (${u.file})`;
  const uniq = (xs: string[]) => [...new Set(xs)].sort();
  const idOf = (source: string) => `data:${source}`;
  const refOf = new Map(m.references.map((r) => [`${r.from}|${r.field}`, r.to]));
  const box = (source: string, kind: DataLensBox["kind"], files: number, records: number, schema: { file: string; by: string; undeclared: string[]; missingRequired: unknown[]; outsideEnum: unknown[] } | undefined, fields: DataLensField[], format?: string): DataLensBox => {
    const fs = (m.code?.fields ?? []).filter((f) => f.target === source);
    const us = (m.code?.uses ?? []).filter((u) => u.target === source);
    return {
      id: idOf(source), label: source.replace(/\s+\(.*\)$/, "").split("/").filter((s) => s !== "*").pop() ?? source, source, kind, files, records, ...(format ? { format } : {}),
      ...(schema ? { schema: { file: schema.file, by: schema.by, drift: schema.undeclared.length + schema.missingRequired.length + schema.outsideEnum.length } } : {}),
      fields: fields.map((f) => {
        const r = fs.filter((x) => x.path === f.key || x.path.startsWith(`${f.key}.`) || x.path.startsWith(`${f.key}[]`));
        const readIn = uniq(r.filter((x) => x.op === "read").map((x) => x.fn)), writtenIn = uniq(r.filter((x) => x.op === "write").map((x) => x.fn));
        return { ...f, ...(readIn.length ? { readIn } : {}), ...(writtenIn.length ? { writtenIn } : {}) };
      }),
      vocabularies: m.vocabularies.filter((v) => v.source === source).map((v) => ({ at: v.at, kind: v.kind, nodes: v.nodes, ...(v.depth ? { depth: v.depth } : {}), ...(v.onto ? { onto: v.onto } : {}) })),
      threads: { read: uniq(m.code?.threads[source]?.read ?? []), write: uniq(m.code?.threads[source]?.write ?? []) },
      readBy: uniq(us.filter((u) => u.op === "read").map(at)), writtenBy: uniq(us.filter((u) => u.op === "write").map(at)),
    };
  };
  const boxes: DataLensBox[] = [
    ...m.collections.map((c) => box(c.glob, "collection", c.files, c.records, c.schema, c.fields.filter((f) => !f.key.includes(".") || refOf.has(`${c.glob}|${f.key}`)).slice(0, 40).map((f) => ({
      key: f.key, types: f.types, share: f.share,
      ...(f.id && (f.stem || /^(_?id|slug|key|uuid|code)$/i.test(f.key)) ? { primary: true as const } : {}),
      ...(f.enum ? { values: f.enum.length } : {}), ...(f.date ? { date: true as const } : {}),
      ...(refOf.has(`${c.glob}|${f.key}`) ? { ref: idOf(refOf.get(`${c.glob}|${f.key}`)!) } : {}),
    })), c.format)),
    ...m.registries.map((r) => box(r.file, "registry", 1, 1, r.schema, r.keys.map((k) => ({ key: k, types: [], share: 1 })))),
  ];
  // a vocabulary in a single file no registry lists still gets a box
  for (const v of m.vocabularies) if (!boxes.some((b) => b.source === v.source)) boxes.push(box(v.source, "registry", 1, 1, undefined, []));
  const known = new Set(boxes.map((b) => b.source));
  const sql = sqlTables(root, env);
  return {
    boxes: [...boxes, ...sql.boxes],
    references: [
      ...m.references.filter((r) => known.has(r.from) && known.has(r.to)).map((r) => ({ from: idOf(r.from), to: idOf(r.to), field: r.field, many: r.many, coverage: r.coverage, how: r.how, ...(r.agree !== undefined ? { agree: r.agree } : {}) })),
      ...sql.references,
    ],
    lineage: (m.code?.lineage ?? []).filter((e) => known.has(e.from) && known.has(e.to)).map((e) => ({ from: idOf(e.from), to: idOf(e.to), threads: e.threads.length })),
    limits: [...m.limits, ...(sql.boxes.length ? ["a SQL table is drawn from the project's DDL; its rows are not counted (no database is read)"] : [])],
  };
}

/** M-SQL (2026-11-01): the tables the project's DDL defines, each with the
 *  functions and threads the code reads and writes it in (the SQL facts), and
 *  a declared foreign key as a reference. */
function sqlTables(root: string, env: { files?: Record<string, unknown>; threads?: unknown[] }): { boxes: DataLensBox[]; references: DataLens["references"] } {
  const files = (env.files ?? {}) as never;
  const stores = sqlStoresFor(root, files);
  const storeOf = (f: string, n: unknown) => stores.handleOf(f, n as never);
  const sz = deriveSqlZones(files, undefined, { storeOf, importedBinding: (f, n) => stores.importedBinding(f, n) as never });
  const schema = buildSqlSchema(files, { storeOf: (f, n, s) => sz.storeOfStatement(s) ?? storeOf(f, n) });
  if (!schema.tables.length) return { boxes: [], references: [] };
  const ops = sz.ops.filter((o) => !o.migration && !o.fixture);
  // the threads whose nodes are each op's call, by the file the call is written in
  const threadsAt = new Map<string, Set<string>>();
  for (const t of (env.threads ?? []) as Array<{ entryPointId?: string; nodes: Array<{ id: string; file?: string | null; irNodeId?: string | null }>; edges?: never[] }>) {
    if (!t.entryPointId) continue;
    const owner = threadOwnerFiles(t);
    for (const n of t.nodes) {
      const f = n.irNodeId ? owner(n.id) : null;
      if (f) (threadsAt.get(`${f}|${n.irNodeId}`) ?? threadsAt.set(`${f}|${n.irNodeId}`, new Set()).get(`${f}|${n.irNodeId}`)!).add(t.entryPointId);
    }
  }
  const uniq = (xs: string[]) => [...new Set(xs)].sort();
  // a name two databases define is one box per database
  const idOf = (t: SqlTableDef) => `data:sql:${t.name}${t.database ? `@${t.database.replace(/^@/, "").replace(/[^\w.-]+/g, "-")}` : ""}`;
  // a foreign key points into its own database first
  const refTo = (from: SqlTableDef, name: string) => {
    const t = definitionsFor(schema.tables, name, from.store)[0] ?? schema.tables.find((x) => x.name === name);
    return t ? idOf(t) : null;
  };
  // each statement belongs to the definitions it may be using (sql_schema.ts, the findings' rule)
  const defsOf = new Map(ops.map((o) => [o, definitionsFor(schema.tables, o.table, o.store)]));
  const boxes = schema.tables.map((t): DataLensBox => {
    const mine = ops.filter((o) => defsOf.get(o)!.includes(t));
    const threads = (op: "read" | "write") => uniq(mine.filter((o) => o.op === op).flatMap((o) => [...(threadsAt.get(`${o.file}|${o.nodeId}`) ?? [])]));
    return {
      id: idOf(t), label: t.database ? `${t.name} (${t.database})` : t.name, source: `sql:${t.name}`, kind: "table", files: 1, records: 0, sql: { at: t.at, from: t.from },
      fields: t.columns.map((c) => {
        const readIn = uniq(mine.filter((o) => o.op === "read" && o.columns?.includes(c.name)).map((o) => o.fn));
        const writtenIn = uniq(mine.filter((o) => o.op === "write" && o.columns?.includes(c.name)).map((o) => o.fn));
        const ref = c.references ? refTo(t, c.references.table) : null;
        return {
          key: c.name, types: c.type ? [c.type] : [], share: 1,
          ...(c.pk || t.primaryKey?.includes(c.name) ? { primary: true as const } : {}),
          ...(ref ? { ref } : {}), ...(readIn.length ? { readIn } : {}), ...(writtenIn.length ? { writtenIn } : {}),
        };
      }),
      vocabularies: [],
      threads: { read: threads("read"), write: threads("write") },
      readBy: uniq(mine.filter((o) => o.op === "read").map((o) => `${o.fn} (${o.file})`)),
      writtenBy: uniq(mine.filter((o) => o.op === "write").map((o) => `${o.fn} (${o.file})`)),
    };
  });
  const references = schema.tables.flatMap((t) => [
    ...t.columns.flatMap((c) => { const to = c.references ? refTo(t, c.references.table) : null; return to ? [{ from: idOf(t), to, field: c.name, many: true, coverage: 1, how: "fk" }] : []; }),
    ...t.foreignKeys.flatMap((f) => { const to = refTo(t, f.table); return to ? [{ from: idOf(t), to, field: f.columns.join(", "), many: true, coverage: 1, how: "fk" }] : []; }),
  ]);
  return { boxes, references };
}
