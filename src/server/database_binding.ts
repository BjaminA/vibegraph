// WHICH DATABASE A TABLE LIVES IN (2026-11-03, M-BINDINGS, a field review on a
// project whose pool picks one of five Postgres databases from an environment
// variable at run time). Store identity (store_identity.ts) reads which
// database a query goes to where the code says; where the code chooses at run
// time, a table read through that pool was said to go "to an unnamed database,
// A_URL, B_URL, C_URL", and nothing a person could agree said which. Here a
// person says it, in `.vibegraph/databases.json`:
//
//   { id: "north", env: ["NORTH_DATABASE_URL"], holds: { schemas: ["sales"] } }
//
// and every SQL operation's store is bound once, before any lens reads it
// (data_zones.ts), so the zones, the browser-write finding, the schema per
// database and the Data lens all say "in north (agreed binding)".
//
//   the table names one agreed database (its schema or its name)
//       → that database, where the code's own selector allows it;
//         where the code sends it elsewhere, a finding, and the code stands
//   else the code's selector names exactly one agreed database, and nothing
//       it can be besides → that database
//   else → as the code says
//
// A proposed entry counts for nothing until a person agrees it. Zero tokens:
// `databases propose` reads the selectors the code shows (proposeDatabases).

import * as fs from "fs";
import * as path from "path";
import { mayBeOne, type StoreHandle } from "./store_identity.ts";
import type { SqlOp, SqlZone } from "./sql_zones.ts";
import type { ZoneFinding } from "./zone_checks.ts";

export interface DatabaseEntry {
  id: string;
  /** the environment variables that hold its address or alias */
  env?: string[];
  /** the literal names the code spells for it (an alias, a file name) */
  names?: string[];
  /** what lives in it */
  holds: { schemas?: string[]; tables?: string[] };
  status: "proposed" | "ratified";
  /** who said it: a person, a model, or the facts (`databases propose`) */
  by: "human" | "agent" | "facts";
  why?: string;
  evidence: string[];
  at: string;
  decided?: { who?: string; via?: string; at: string };
}
export interface DatabaseTable { version: 1; databases: DatabaseEntry[] }

export const DATABASES_FILE = path.join(".vibegraph", "databases.json");
const fileOf = (root: string) => path.join(root, DATABASES_FILE);

const ID = /^[A-Za-z0-9][\w.-]{0,47}$/;
const ENV = /^[A-Z_][A-Z0-9_]{0,79}$/;
const NAME = /^[^\s"'`]{1,120}$/;
const TABLE = /^[A-Za-z_][\w$.]{0,119}$/;
const strs = (x: unknown, re: RegExp) => Array.isArray(x) && x.every((s) => typeof s === "string" && re.test(s));

/** An entry as written, or the reason it is not one. Nothing is coerced. */
export function validateDatabase(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "a database is an object";
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string" || !ID.test(d.id)) return "an id is a short name (letters, digits, . _ -)";
  if (d.env !== undefined && !strs(d.env, ENV)) return "env is a list of environment variable names";
  if (d.names !== undefined && !strs(d.names, NAME)) return "names is a list of the names the code spells, without spaces or quotes";
  const h = d.holds as Record<string, unknown> | undefined;
  if (!h || typeof h !== "object") return "holds is an object: { schemas?, tables? }";
  if (h.schemas !== undefined && !strs(h.schemas, TABLE)) return "holds.schemas is a list of schema names";
  if (h.tables !== undefined && !strs(h.tables, TABLE)) return "holds.tables is a list of table names";
  if (!(d.env as string[] | undefined)?.length && !(d.names as string[] | undefined)?.length) return "say how the code reaches it: env or names";
  if (d.status !== "proposed" && d.status !== "ratified") return "status is proposed or ratified";
  return null;
}

/** The table; an entry this version cannot read is kept on disk as it was. */
export function loadDatabases(root: string): DatabaseTable & { unread: unknown[] } {
  try {
    const t = JSON.parse(fs.readFileSync(fileOf(root), "utf-8"));
    const all: unknown[] = Array.isArray(t?.databases) ? t.databases : [];
    return { version: 1, databases: all.filter((d) => validateDatabase(d) === null) as DatabaseEntry[], unread: all.filter((d) => validateDatabase(d) !== null) };
  } catch { return { version: 1, databases: [], unread: [] }; }
}

export function saveDatabases(root: string, t: DatabaseTable & { unread?: unknown[] }): void {
  fs.mkdirSync(path.dirname(fileOf(root)), { recursive: true });
  const tmp = `${fileOf(root)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, databases: [...t.databases, ...(t.unread ?? [])] }, null, 2) + "\n", "utf-8");
  fs.renameSync(tmp, fileOf(root));
}

export const agreedDatabases = (root: string | null): DatabaseEntry[] => (root ? loadDatabases(root).databases.filter((d) => d.status === "ratified") : []);

// ── binding ─────────────────────────────────────────────────────────────

const lower = (s: string) => s.toLowerCase();
const schemaOf = (table: string) => (table.includes(".") ? lower(table.split(".")[0]) : null);
function holdsTable(d: DatabaseEntry, table: string): boolean {
  const t = lower(table), s = schemaOf(table);
  return (d.holds.tables ?? []).some((x) => lower(x) === t) || (!!s && (d.holds.schemas ?? []).some((x) => lower(x) === s));
}
/** Does the code's selector name this database? */
const reaches = (d: DatabaseEntry, h: StoreHandle) => (d.env ?? []).some((e) => h.env.includes(e)) || (d.names ?? []).some((n) => h.names.some((m) => mayBeOne(n, m)));
/** Is every name and variable the selector can take this database's? */
const onlyThis = (d: DatabaseEntry, h: StoreHandle) => h.env.every((e) => (d.env ?? []).includes(e)) && h.names.every((m) => (d.names ?? []).some((n) => mayBeOne(n, m)));
const said = (h: StoreHandle) => `${h.names.slice(0, 2).join(" or ") || "an unnamed database"}${h.env.length ? ` (${h.env.join(", ")})` : ""} through ${h.via}`;

function bound(h: StoreHandle | null, d: DatabaseEntry, why: string): StoreHandle {
  const base = h ?? { via: DATABASES_FILE, key: "agreed binding", names: d.names ?? [], env: d.env ?? [], at: DATABASES_FILE };
  return { ...base, database: d.id, boundBy: why };
}

/** The store one operation on `table` goes to, with the agreed databases. */
export function bindStore(h: StoreHandle | null, table: string, dbs: readonly DatabaseEntry[]): { store: StoreHandle | null; conflict?: string } {
  if (!dbs.length) return { store: h };
  // the code's own selector, where it names exactly one agreed database and nothing besides
  const byHandle = (): StoreHandle | null => {
    if (!h) return null;
    const cands = dbs.filter((d) => reaches(d, h));
    return cands.length === 1 && onlyThis(cands[0], h) ? bound(h, cands[0], `${h.via} reaches ${cands[0].id} (agreed binding)`) : null;
  };
  const byTable = table ? dbs.filter((d) => holdsTable(d, table)) : [];
  if (byTable.length > 1) return { store: byHandle() ?? h, conflict: `the agreed databases ${byTable.map((d) => d.id).join(" and ")} both say they hold \`${table}\`` };
  if (byTable.length === 1) {
    const d = byTable[0];
    if (!h || (!h.names.length && !h.env.length) || reaches(d, h)) {
      return { store: bound(h, d, `the agreed binding puts \`${table}\` in ${d.id}${h && h.env.length + h.names.length > 1 ? `; the code chooses at run time among ${said(h)}` : ""}`) };
    }
    return { store: byHandle() ?? h, conflict: `the code sends \`${table}\` to ${said(h)}, and the agreed binding says it is in ${d.id} (${[...(d.env ?? []), ...(d.names ?? [])].join(", ")})` };
  }
  return { store: byHandle() ?? h };
}

/** Every operation's store bound once; a conflict is a finding, never an override. */
export function bindSqlZones<Z extends { zones: SqlZone[]; ops: SqlOp[] }>(sz: Z, dbs: readonly DatabaseEntry[]): Z & { findings: ZoneFinding[]; bound: number } {
  if (!dbs.length) return { ...sz, findings: [], bound: 0 };
  const map = new Map<SqlOp, SqlOp>();
  const conflicts = new Map<string, { ops: SqlOp[]; why: Set<string> }>();
  let n = 0;
  const one = (o: SqlOp): SqlOp => {
    const had = map.get(o);
    if (had) return had;
    const r = bindStore(o.store ?? null, o.table, dbs);
    if (r.store?.database) n++;
    if (r.conflict && !o.fixture && !o.migration) {
      const c = conflicts.get(o.table) ?? conflicts.set(o.table, { ops: [], why: new Set() }).get(o.table)!;
      c.ops.push(o); c.why.add(r.conflict);
    }
    const out = r.store === (o.store ?? null) ? o : { ...o, store: r.store };
    map.set(o, out);
    return out;
  };
  const zones = sz.zones.map((z) => ({
    ...z, writers: z.writers.map(one), readers: z.readers.map(one),
    ...(z.fixtures ? { fixtures: z.fixtures.map(one) } : {}), ...(z.migrations ? { migrations: z.migrations.map(one) } : {}),
  }));
  const ops = sz.ops.map(one);
  const findings: ZoneFinding[] = [...conflicts].map(([table, c]) => ({
    kind: "database-binding" as const, severity: "review" as const, zone: table, file: c.ops[0].file, line: c.ops[0].line,
    title: `the code sends \`${table}\` where the agreed database binding does not put it`,
    evidence: [...[...c.why].slice(0, 3), `at ${[...new Set(c.ops.map((o) => `${o.file}:${o.line}`))].slice(0, 4).join(", ")}`,
      "the binding is a person's statement and the code is what runs: one of them is out of date (or the code copies between databases). The code's store is kept; fix the binding with `databases edit`, or the code"],
  }));
  return { ...sz, zones, ops, findings, bound: n };
}

// ── proposing ───────────────────────────────────────────────────────────

const slug = (s: string) => s.replace(/^@/, "").replace(/(_DATABASE)?_(URL|URI|DSN|ALIAS|ID|PATH|NAME)$/i, "").replace(/_DATABASE$/i, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "db";

/** One proposed database per selector the code shows; what only it reaches, it holds. */
export function proposeDatabases(ops: readonly SqlOp[], now = new Date()): DatabaseEntry[] {
  const live = ops.filter((o) => !o.fixture && !o.migration && o.store);
  // the selectors: a handle naming several databases (a pool) gives one candidate each
  const cands: Array<{ env: Set<string>; names: Set<string>; at: Set<string>; pool: Set<string> }> = [];
  const find = (env: string[], names: string[]) => cands.find((c) => env.some((e) => c.env.has(e)) || names.some((n) => [...c.names].some((m) => mayBeOne(n, m))));
  for (const o of live) {
    const h = o.store!;
    const pool = h.env.length > 1 && !h.names.length;
    const parts = pool ? h.env.map((e) => ({ env: [e], names: [] as string[] })) : [{ env: h.env, names: h.names }];
    for (const p of parts) {
      if (!p.env.length && !p.names.length) continue;
      let c = find(p.env, p.names);
      if (!c) { c = { env: new Set(), names: new Set(), at: new Set(), pool: new Set() }; cands.push(c); }
      p.env.forEach((e) => c!.env.add(e)); p.names.forEach((x) => c!.names.add(x));
      c.at.add(h.at);
      if (pool) h.env.filter((e) => !p.env.includes(e)).forEach((e) => c!.pool.add(e));
    }
  }
  // what each candidate alone reaches: tables every one of whose ops goes only there
  const whose = (h: StoreHandle) => cands.filter((c) => h.env.some((e) => c.env.has(e)) || h.names.some((n) => [...c.names].some((m) => mayBeOne(n, m))));
  const tablesOf = new Map<number, Set<string>>();
  const byTable = new Map<string, SqlOp[]>();
  for (const o of ops.filter((x) => !x.fixture && !x.migration)) byTable.set(o.table, [...(byTable.get(o.table) ?? []), o]);
  for (const [table, list] of byTable) {
    const homes = new Set(list.map((o) => (o.store ? whose(o.store) : [])).map((w) => (w.length === 1 ? cands.indexOf(w[0]) : -1)));
    if (homes.size === 1 && !homes.has(-1)) { const i = [...homes][0]; (tablesOf.get(i) ?? tablesOf.set(i, new Set()).get(i)!).add(table); }
  }
  const taken = new Set<string>();
  return cands.map((c, i) => {
    let id = slug([...c.names].find((n) => !n.includes("…")) ?? [...c.env][0] ?? "db");
    for (let k = 2; taken.has(id); k++) id = `${id.replace(/-\d+$/, "")}-${k}`;
    taken.add(id);
    const tables = [...(tablesOf.get(i) ?? [])].sort();
    const schemas = [...new Set(tables.map(schemaOf).filter((s): s is string => !!s))].filter((s) => [...byTable.keys()].filter((t) => schemaOf(t) === s).every((t) => tables.includes(t)));
    const loose = tables.filter((t) => !schemas.includes(schemaOf(t) ?? ""));
    return {
      id, ...(c.env.size ? { env: [...c.env].sort() } : {}), ...(c.names.size ? { names: [...c.names].sort() } : {}),
      holds: { ...(schemas.length ? { schemas: schemas.sort() } : {}), ...(loose.length ? { tables: loose } : {}) },
      status: "proposed" as const, by: "facts" as const,
      evidence: [
        `the code selects it at ${[...c.at].slice(0, 3).join(", ")}`,
        ...(c.pool.size ? [`a pool there chooses at run time between it and ${[...c.pool].sort().join(", ")}: which schemas or tables it holds is not in the code; say it (--schemas, --tables)`] : []),
        ...(tables.length ? [`only it is reached by ${tables.slice(0, 6).join(", ")}${tables.length > 6 ? ", …" : ""}`] : []),
      ],
      at: now.toISOString(),
    };
  });
}

/** The table with this proposal: agreed entries stay; earlier proposals are replaced. */
export function withDatabaseProposal(t: DatabaseTable & { unread?: unknown[] }, proposed: DatabaseEntry[]): DatabaseTable & { unread?: unknown[] } {
  const kept = t.databases.filter((d) => d.status === "ratified");
  const covered = (p: DatabaseEntry) => kept.some((k) => k.id === p.id || (p.env ?? []).some((e) => (k.env ?? []).includes(e)) || (p.names ?? []).some((n) => (k.names ?? []).includes(n)));
  return { ...t, databases: [...kept, ...t.databases.filter((d) => d.status === "proposed" && d.by !== "facts"), ...proposed.filter((p) => !covered(p) && !t.databases.some((d) => d.status === "proposed" && d.by !== "facts" && d.id === p.id))] };
}

/** A person's decision on one entry (or every proposed one, `*`). */
export function decideDatabase(t: DatabaseTable & { unread?: unknown[] }, id: string, agree: boolean, by: { who?: string; via?: string }, now = new Date()):
  { table?: DatabaseTable & { unread?: unknown[] }; error?: string; n: number } {
  const hit = (d: DatabaseEntry) => d.status === "proposed" && (id === "*" || d.id === id);
  const n = t.databases.filter(hit).length;
  if (!n) return { error: `no proposed database ${id === "*" ? "is waiting" : id}`, n: 0 };
  const decided = { ...(by.who ? { who: by.who } : {}), ...(by.via ? { via: by.via } : {}), at: now.toISOString() };
  const databases = agree ? t.databases.map((d) => (hit(d) ? { ...d, status: "ratified" as const, decided } : d)) : t.databases.filter((d) => !hit(d));
  return { table: { ...t, databases }, n };
}

/** A database stated, or edited: a person's edit of an agreed entry keeps it agreed;
 *  anyone else's change is a proposal. */
export function stateDatabase(t: DatabaseTable & { unread?: unknown[] }, input: Omit<DatabaseEntry, "status" | "at" | "evidence" | "by"> & { evidence?: string[] }, by: "human" | "agent", now = new Date()):
  { table?: DatabaseTable & { unread?: unknown[] }; error?: string; entry?: DatabaseEntry } {
  const prior = t.databases.find((d) => d.id === input.id);
  const entry: DatabaseEntry = {
    ...(prior ?? {}), ...input, holds: input.holds,
    status: by === "human" ? "ratified" : "proposed", by,
    evidence: input.evidence ?? prior?.evidence ?? [], at: now.toISOString(),
  };
  const err = validateDatabase(entry);
  if (err) return { error: err };
  const clash = t.databases.find((d) => d.id !== entry.id && d.status === "ratified" && [...(entry.holds.tables ?? []), ...(entry.holds.schemas ?? [])].some((x) => [...(d.holds.tables ?? []), ...(d.holds.schemas ?? [])].map(lower).includes(lower(x))));
  if (clash) return { error: `${clash.id} already holds ${[...(entry.holds.tables ?? []), ...(entry.holds.schemas ?? [])].filter((x) => [...(clash.holds.tables ?? []), ...(clash.holds.schemas ?? [])].map(lower).includes(lower(x))).join(", ")}: edit that one first` };
  return { table: { ...t, databases: [...t.databases.filter((d) => d.id !== entry.id), entry] }, entry };
}
