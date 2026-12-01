// THE PROJECT'S SQL SCHEMA (2026-11-01, M-SQL.6), from the SQL reader's DDL
// facts on the IR (`sql.statements[].ddl`), never by parsing anything itself:
// the tables a project's migrations and its code create, with their columns
// (type, key, not-null, unique, default, references), keys, indexes and
// views, each where it was said.
//
//   * Each folder of .sql files is a sequence applied in file-name order (a
//     migrations folder), so ALTER and DROP apply to what came before.
//     Undo files (`*.down.sql`, `revert/`, Flyway's `U__`) are left out.
//   * CREATE TABLE text in code (an app that makes its tables at start-up)
//     counts too, after the .sql files, said as `from: "code"`.
//   * A table created twice keeps the first and says where else, unless the
//     two CREATEs go to databases store identity tells apart: then each
//     database has its own table (`database` names it).
//
// The finding it makes possible, `schemaFindings`: a table or a column the
// code uses that no DDL defines. It fires only where it can be right: the
// query goes to a database the project's DDL defines (the same store, or,
// where the DDL names none, the same package), and no ORM migration tool is
// present (alembic, Django, Prisma, knex add columns with no SQL text to read).

import fs from "node:fs";
import path from "node:path";
import type { SqlOp } from "./sql_zones.ts";
import { sameStore, type StoreHandle } from "./store_identity.ts";
import { isTestFile } from "../shared/path_match.ts";

export interface SqlColumn { name: string; type?: string; pk?: true; notNull?: true; unique?: true; default?: string; references?: { table: string; column?: string } }
export interface SqlTableDef {
  name: string;
  columns: SqlColumn[];
  primaryKey?: string[];
  foreignKeys: Array<{ columns: string[]; table: string; references?: string[] }>;
  indexes: Array<{ name: string | null; columns: string[]; unique?: true; at: string }>;
  at: string;
  from: "migration" | "code";
  altered: Array<{ at: string; what: string }>;
  alsoAt?: string[];
  dropped?: string;
  /** the database the CREATE went to, when the code says (store_identity.ts) */
  store?: StoreHandle;
  /** set when another database defines a table of the same name */
  database?: string;
}
export interface SqlViewDef { name: string; reads: string[]; at: string }
export interface SqlSchema { tables: SqlTableDef[]; views: SqlViewDef[]; sequences: string[]; skipped: Array<{ file: string; why: string }>; limits: string[] }

interface Ddl { action?: string; kind?: string; name?: string | null; columns?: SqlColumn[] | string[]; primaryKey?: string[]; foreignKeys?: SqlTableDef["foreignKeys"]; adds?: SqlColumn[]; drops?: string[]; renames?: Array<{ from: string; to: string }>; renameTo?: string; alters?: string[]; on?: string | null; unique?: true; ifNotExists?: true }
interface Statement { verb: string; ddl?: Ddl; reads?: Array<{ table: string }> }
interface NodeLike { id: string; line?: number; parentId?: string | null; sql?: { statements?: Statement[] } }
interface IrLike { language?: string; nodes?: NodeLike[] }

const UNDO = /(\.down\.sql$|_down\.sql$|(^|\/)down\.sql$|(^|\/)revert\/|(^|\/)U\d+(_\d+)*__)/i;
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export const SQL_SCHEMA_LIMITS = [
  "the schema is what the project's DDL says: .sql files applied folder by folder in file-name order, then CREATE TABLE text in code",
  "a migration tool's own ordering (a table of applied versions, a down step, an ORM's model files) is not read",
  "a view's columns, a function's result and a search_path are not resolved",
  "a query is checked against the DDL only where it goes to a database the DDL defines: the same store, or, where neither names one, the same package; a schema the DDL never names is another database's",
];

/** Two handles that store identity says are different databases. */
const apart = (a: StoreHandle | null | undefined, b: StoreHandle | null | undefined) => !!a && !!b && sameStore(a, b).same === false;
const storeLabel = (h: StoreHandle) => h.database ?? h.names[0] ?? h.env[0] ?? h.via;
/** The definitions a statement going to `store` may be using: its own
 *  database's first, else every one store identity does not rule out. */
export function definitionsFor(tables: readonly SqlTableDef[], name: string, store: StoreHandle | null | undefined): SqlTableDef[] {
  const defs = tables.filter((t) => t.name === name || t.name === name.replace(DEFAULT_PREFIX, ""));
  const own = store ? defs.filter((t) => t.store && sameStore(t.store, store).same === true) : [];
  return own.length ? own : defs.filter((t) => !apart(t.store, store));
}

/** `storeOf`: the database a node's statement goes to, when the code says
 *  (`statement`: the one being applied, for a constant run elsewhere). */
export function buildSqlSchema(files: Record<string, IrLike>, opts: { storeOf?: (file: string, n: NodeLike, statement: object) => StoreHandle | null } = {}): SqlSchema {
  const byName = new Map<string, SqlTableDef[]>();
  // the same database: both stores known and one, or neither known
  const same = (t: SqlTableDef, store: StoreHandle | null) => (store ? !!t.store && sameStore(t.store, store).same === true : !t.store);
  /** a CREATE joins only its own database's table; an ALTER or an index falls back to any not ruled out */
  const find = (name: string, store: StoreHandle | null, exact = false) => {
    const defs = (byName.get(name) ?? []).filter((t) => !t.dropped);
    return defs.find((t) => same(t, store)) ?? (exact ? undefined : defs.find((t) => !apart(t.store, store)));
  };
  const views = new Map<string, SqlViewDef>();
  const skipped: SqlSchema["skipped"] = [];
  const sqlFiles = Object.keys(files).filter((f) => files[f]?.language === "sql").sort(natural);
  const folders = [...new Set(sqlFiles.map((f) => path.posix.dirname(f)))].sort(natural);
  const order: string[] = [];
  for (const dir of folders) for (const f of sqlFiles.filter((x) => path.posix.dirname(x) === dir)) {
    if (UNDO.test(f)) { skipped.push({ file: f, why: "an undo migration: what it removes is not the schema" }); continue; }
    order.push(f);
  }
  // a test's scratch tables are not the project's schema
  const codeFiles = Object.keys(files).filter((f) => files[f]?.language !== "sql" && !isTestFile(f)).sort();
  const apply = (file: string, n: NodeLike, s: Statement, from: SqlTableDef["from"]) => {
    const d = s.ddl!;
    const at = `${file}:${n.line ?? 0}`;
    const name = d.name ?? null;
    if (!name) return;
    const store = from === "code" ? opts.storeOf?.(file, n, s) ?? null : null;
    if (d.kind === "table" && d.action === "create") {
      const prior = find(name, store, true);
      if (prior) { (prior.alsoAt ??= []).push(at); return; }
      const list = byName.get(name) ?? byName.set(name, []).get(name)!;
      list.push({
        name, columns: ((d.columns ?? []) as SqlColumn[]).map((c) => ({ ...c })), ...(d.primaryKey ? { primaryKey: d.primaryKey } : {}),
        foreignKeys: d.foreignKeys ?? [], indexes: [], at, from, altered: [], ...(store ? { store } : {}),
      });
      return;
    }
    const t = find(name, store);
    if (d.kind === "table" && d.action === "alter" && t) {
      for (const c of d.adds ?? []) if (!t.columns.some((x) => x.name === c.name)) { t.columns.push({ ...c }); t.altered.push({ at, what: `adds ${c.name}` }); }
      for (const c of d.drops ?? []) { t.columns = t.columns.filter((x) => x.name !== c); t.altered.push({ at, what: `drops ${c}` }); }
      for (const r of d.renames ?? []) { const c = t.columns.find((x) => x.name === r.from); if (c) c.name = r.to; t.altered.push({ at, what: `renames ${r.from} to ${r.to}` }); }
      for (const c of d.alters ?? []) t.altered.push({ at, what: `alters ${c}` });
      for (const fk of d.foreignKeys ?? []) t.foreignKeys.push(fk);
      if (d.renameTo) {
        byName.set(name, (byName.get(name) ?? []).filter((x) => x !== t));
        t.name = d.renameTo;
        (byName.get(d.renameTo) ?? byName.set(d.renameTo, []).get(d.renameTo)!).push(t);
        t.altered.push({ at, what: `renamed from ${name}` });
      }
      return;
    }
    if (d.kind === "table" && d.action === "drop" && t) { t.dropped = at; return; }
    if (d.kind === "index" && d.on) {
      const on = find(d.on, store);
      if (on) on.indexes.push({ name, columns: (d.columns ?? []) as string[], ...(d.unique ? { unique: true as const } : {}), at });
      return;
    }
    if ((d.kind === "view" || d.kind === "materialized view") && d.action === "create") {
      views.set(name, { name, reads: (s.reads ?? []).map((r) => r.table), at });
    }
  };
  const walk = (file: string, from: SqlTableDef["from"]) => {
    for (const n of files[file]?.nodes ?? []) for (const s of n.sql?.statements ?? []) if (s.ddl) apply(file, n, s, from);
  };
  for (const f of order) walk(f, "migration");
  for (const f of codeFiles) walk(f, "code");
  const live = [...byName.values()].flat().filter((t) => !t.dropped);
  // a name two databases define says which database each is
  for (const t of live) if (live.some((x) => x !== t && x.name === t.name)) t.database = t.store ? storeLabel(t.store) : t.from === "migration" ? "the project's .sql files" : "a database the code does not name";
  return {
    tables: live.sort((a, b) => a.name.localeCompare(b.name) || (a.database ?? "").localeCompare(b.database ?? "")),
    views: [...views.values()].sort((a, b) => a.name.localeCompare(b.name)),
    sequences: folders.filter((d) => order.some((f) => path.posix.dirname(f) === d)),
    skipped,
    limits: SQL_SCHEMA_LIMITS,
  };
}

/** An ORM that writes its own migrations, read from the files it leaves. */
export function ormMigrations(root: string | null, fileKeys: string[]): string | null {
  const has = (p: string) => { try { return !!root && fs.existsSync(path.join(root, p)); } catch { return false; } };
  if (has("alembic.ini") || fileKeys.some((f) => /(^|\/)alembic\/versions\//.test(f))) return "alembic";
  if (fileKeys.some((f) => /(^|\/)migrations\/\d{4}_\w+\.py$/.test(f))) return "Django";
  if (has("prisma/schema.prisma") || has("schema.prisma")) return "Prisma";
  if (fileKeys.some((f) => /(^|\/)knexfile\.(js|ts|cjs|mjs)$/.test(f)) || has("knexfile.js") || has("knexfile.ts")) return "knex";
  return null;
}

export interface SchemaFinding { kind: "schema-table" | "schema-column"; severity: "review"; zone: string; file: string; line: number; title: string; evidence: string[] }

/** The database's own tables (its catalogue), which no project defines. */
const SYSTEM_TABLE = /^(sqlite_(master|schema|temp_master|temp_schema|sequence|stat\d)|(pg_catalog|information_schema|sys|mysql|performance_schema)\.\w+|pg_\w+)$/;
/** Columns the database gives every row, which no DDL lists. */
const IMPLICIT_COLUMNS = new Set(["rowid", "oid", "_rowid_", "ctid", "xmin", "xmax", "cmin", "cmax", "tableoid"]);
/** A database's default prefix (`main.` / `temp.` in SQLite, `public.` in PostgreSQL). */
const DEFAULT_PREFIX = /^(main|temp|public)\./;

/** `analytics.events` → `analytics`; a database's default prefix is no schema of its own. */
const qualifierOf = (name: string) => { const n = name.replace(DEFAULT_PREFIX, ""); const i = n.lastIndexOf("."); return i < 0 ? "" : n.slice(0, i); };

/** What the code uses that the DDL does not define, where that can be said.
 *  `packageOf`: the package a file is in, for DDL and queries that name no
 *  database. */
export function schemaFindings(schema: SqlSchema, ops: readonly SqlOp[], orm: string | null, opts: { packageOf?: (file: string) => string | null } = {}): SchemaFinding[] {
  if (orm || !schema.tables.length) return [];
  const pkg = (f: string) => opts.packageOf?.(f) ?? "";
  const fileOf = (at: string) => at.slice(0, at.lastIndexOf(":"));
  const viewNames = new Set(schema.views.map((v) => v.name));
  const qualifiers = new Set(schema.tables.map((t) => qualifierOf(t.name)));
  // the databases the DDL defines: the stores its CREATEs go to, and the
  // packages whose DDL names no store at all
  const ddlStores = schema.tables.flatMap((t) => (t.store ? [t.store] : []));
  const namedPkgs = new Set(schema.tables.filter((t) => t.store).map((t) => pkg(fileOf(t.at))));
  const unnamedPkgs = new Set(schema.tables.filter((t) => !t.store).map((t) => pkg(fileOf(t.at))).filter((p) => !namedPkgs.has(p)));
  const inDdlDatabase = (o: SqlOp) => (!!o.store && ddlStores.some((s) => sameStore(s, o.store!).same === true)) || unnamedPkgs.has(pkg(o.file));
  const out: SchemaFinding[] = [];
  const seen = new Set<string>();
  for (const o of ops) {
    if (o.migration || o.fixture || !o.parsed || isTestFile(o.file) || SYSTEM_TABLE.test(o.table) || !inDdlDatabase(o)) continue;
    const defs = definitionsFor(schema.tables, o.table, o.store);
    const where = `${o.fn} (\`${o.file}:${o.line}\`)`;
    if (!defs.length) {
      if (viewNames.has(o.table) || viewNames.has(o.table.replace(DEFAULT_PREFIX, "")) || !qualifiers.has(qualifierOf(o.table)) || seen.has(`t|${o.table}`)) continue;
      seen.add(`t|${o.table}`);
      out.push({ kind: "schema-table", severity: "review", zone: o.table, file: o.file, line: o.line, title: `\`${o.table}\` is ${o.op === "write" ? "written" : "read"} by the code, and no DDL in the project defines it`, evidence: [where, `the project's DDL defines ${schema.tables.length} table(s): ${schema.tables.slice(0, 6).map((x) => (x.database ? `${x.name} (${x.database})` : x.name)).join(", ")}${schema.tables.length > 6 ? ", …" : ""}`] });
      continue;
    }
    for (const c of o.columns ?? []) {
      // `INSERT INTO t(t) VALUES('rebuild')` is SQLite FTS5's command form, not a column
      if (c === "*" || IMPLICIT_COLUMNS.has(c) || c === o.table.split(".").pop() || defs.some((t) => t.columns.some((x) => x.name === c)) || seen.has(`c|${o.table}|${c}`)) continue;
      seen.add(`c|${o.table}|${c}`);
      out.push({ kind: "schema-column", severity: "review", zone: o.table, file: o.file, line: o.line, title: `\`${o.table}.${c}\` is ${o.op === "write" ? "written" : "read"} by the code, and the DDL that defines \`${o.table}\` has no such column`, evidence: [where, ...defs.map((t) => `\`${o.table}\` is defined at ${t.at}${t.database ? ` (${t.database})` : ""} with ${t.columns.map((x) => x.name).join(", ") || "no columns read"}`)] });
    }
  }
  return out;
}
