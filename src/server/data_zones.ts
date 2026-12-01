// The data zones of a project on disk (2026-10-28): the file-cache families
// (file_zones.ts, and script_zones.ts for shell and Python), the SQL tables
// (sql_zones.ts, the source re-read where the IR cut a query) and what they
// make checkable (zone_checks.ts). One door, so `findings`, `check`, the map
// and the export read the same zones. A process here is the package a file
// belongs to (its nearest package.json), else its top folder; the map counts
// processes by its own clusters instead.
//
// 2026-10-29 (a field review: "no write found" was printed for a table whose
// writer the lens could not read, and test fixtures were listed as writers):
//   - a TEST file's ops are fixtures, listed apart, never writers or readers;
//   - every SQL op says which database it goes to, when the code says
//     (store_identity.ts);
//   - every line has a STATE: seen (a writer the lens read), declared (a
//     declared topology grants a write, or a ratified software spec writes
//     it: the writer is outside the code read), or unseen, with the reason the
//     lens could not see one;
//   - a store written from the browser is a finding (store_placement.ts).

import * as fs from "fs";
import * as path from "path";
import { deriveFileZones, FILE_ZONE_LIMITS, type FileOp, type FileZone } from "./file_zones.ts";
import { deriveSqlZones, SQL_ZONE_LIMITS, type SqlZone } from "./sql_zones.ts";
import { zoneFindings, type ZoneFinding } from "./zone_checks.ts";
import { buildSqlSchema, ormMigrations, schemaFindings, type SqlSchema } from "./sql_schema.ts";
import { isTestFile } from "../shared/path_match.ts";
import { importGraph, workspacePackages, type ImportEdge } from "./import_graph.ts";
import { definitionIndex } from "./gate_behaviour.ts";
import { storeIdentity } from "./store_identity.ts";
import { browserWrites } from "./store_placement.ts";
import type { RunsInReport } from "./runs_in.ts";
import { runsInForProject } from "./runs_in_project.ts";
import { loadTopology } from "./topology_store.ts";
import { listSpecs } from "./software_store.ts";
import { agreedDatabases, bindSqlZones, bindStore, type DatabaseEntry } from "./database_binding.ts";
import { agreedEntries } from "./stated_registry.ts";
import { scheduleLogOps } from "./schedules.ts";
import { keyOfFamily } from "./script_zones.ts";
import type { IoEffectWhat } from "./io_effects.ts";
import { inSessionAutonomous, whoDecidesText } from "./autonomy.ts";

export type ZoneState = "seen" | "declared" | "unseen";
export interface ZoneLine { state: ZoneState; why: string }
export interface DataZones {
  files: Array<FileZone & Partial<ZoneLine>>;
  tables: Array<SqlZone & Partial<ZoneLine>>;
  findings: ZoneFinding[];
  limits: string[];
  /** M-SQL (2026-11-01): the schema the project's DDL defines (sql_schema.ts) */
  schema?: SqlSchema;
  /** the ORM whose migrations the schema cannot read, when one is present */
  orm?: string | null;
}

/** The folders holding a package.json or pyproject.toml, deepest first ("" is the root). */
function manifestDirs(root: string | null, files: string[]): string[] {
  const dirs = new Set<string>();
  if (root) {
    const seen = new Set<string>();
    for (const f of files) {
      const parts = f.split("/");
      for (let i = 0; i < parts.length; i++) {
        const d = parts.slice(0, i).join("/");
        if (seen.has(d)) continue;
        seen.add(d);
        if (fs.existsSync(path.join(root, d, "package.json")) || fs.existsSync(path.join(root, d, "pyproject.toml"))) dirs.add(d);
      }
    }
  }
  return [...dirs].sort((a, b) => b.length - a.length);
}

/** The nearest package.json folder of each file, else its top folder. */
export function packageOf(root: string | null, files: string[]): (file: string) => string {
  const sorted = manifestDirs(root, files);
  return (file) => {
    const d = sorted.find((x) => x && file.startsWith(`${x}/`));
    return d ?? (file.includes("/") ? file.split("/")[0] : ".");
  };
}

/** The nearest manifest folder of each file; the project itself ("") when none is nearer. */
export function manifestOf(root: string | null, files: string[]): (file: string) => string {
  const sorted = manifestDirs(root, files);
  return (file) => sorted.find((x) => x && file.startsWith(`${x}/`)) ?? "";
}

interface EnvLike { files: Record<string, unknown> }
/** A writer declared outside the code: who, and where it was said. */
export interface DeclaredWriter { store: string; who: string; cite: string }

const UNSEEN_TABLE = "no writer in the code this lens reads (a query assembled at run time, a client in a language it does not read, or a writer outside this repository); declare it to say which";
const UNSEEN_FILE = "no writer in the code this lens reads (a path built at run time beyond what it follows, or a writer outside this repository)";

/** Seen / declared / unseen for one zone, with the reason. */
function lineOf(writers: ReadonlyArray<{ file: string }>, fixtures: number, possible: readonly FileOp[], declared: DeclaredWriter | undefined, unseen: string): ZoneLine {
  if (writers.length) return { state: "seen", why: `${writers.length} writer${writers.length === 1 ? "" : "s"} read from the code` };
  if (possible.length) return { state: "seen", why: `possibly written by ${[...new Set(possible.map((w) => `${w.file}:${w.line}`))].slice(0, 3).join(", ")}, whose file name is decided at run time (it matches this family)` };
  if (declared) return { state: "declared", why: `written outside the code read: ${declared.who} (${declared.cite})` };
  return { state: "unseen", why: `${unseen}${fixtures ? `; only ${fixtures} test fixture${fixtures === 1 ? "" : "s"} write it here` : ""}` };
}

/** Writers a project declares outside its code: a declared topology's write
 *  grant on a zone (each name it holds), a ratified spec's write operation. */
export function declaredWritersFor(root: string | null): DeclaredWriter[] {
  if (!root) return [];
  const out: DeclaredWriter[] = [];
  try {
    const t = loadTopology(root).topology;
    for (const g of (t.grants ?? []).filter((x) => x.access === "write")) {
      const z = (t.zones ?? []).find((x) => x.id === g.zone);
      for (const h of z?.holds ?? []) out.push({ store: h, who: `${g.who} may write zone ${g.zone} (declared topology)`, cite: g.cite ?? z?.cite ?? "the declared topology" });
    }
  } catch { /* no topology declared */ }
  for (const s of listSpecs(root).filter((x) => x.status === "ratified")) {
    for (const o of s.operations ?? []) if (o.does === "write" && o.on) out.push({ store: o.on, who: `${s.tool}'s ${o.name} (a ratified software spec)`, cite: o.cite ? `"${o.cite.slice(0, 60)}"` : `.vibegraph/software/${s.tool}.json` });
  }
  return out;
}

/** The zones with where the code runs (a store written from the browser) and
 *  the writers declared outside the code: what `data-zones`, `findings` and
 *  the export read. */
export function dataZonesWithPlacement(root: string | null, env: EnvLike & { entryPoints?: unknown[] }): DataZones {
  const edges = importGraph(env.files as never, root ? workspacePackages(root) : []);
  return dataZonesForProject(root, env, undefined, { runsIn: runsInForProject(root, env as never, edges), edges, declared: declaredWritersFor(root) });
}

/** The database each SQL call goes to, when the code says: for the zones, the schema and the Data lens. */
export function sqlStoresFor(root: string | null, files: never, edges: ImportEdge[] = importGraph(files, root ? workspacePackages(root) : [])) {
  return storeIdentity(files, edges, definitionIndex(files, edges));
}

export function dataZonesForProject(root: string | null, env: EnvLike, processOf?: (file: string) => string | null, opts: { runsIn?: RunsInReport; edges?: ImportEdge[]; declared?: readonly DeclaredWriter[]; databases?: readonly DatabaseEntry[] } = {}): DataZones {
  const files = env.files as never;
  const source = (f: string) => { if (!root) return null; try { return fs.readFileSync(path.join(root, f), "utf-8"); } catch { return null; } };
  const edges = opts.edges ?? importGraph(files, root ? workspacePackages(root) : []);
  const stores = sqlStoresFor(root, files, edges);
  // 2026-11-03 (M-DECLARED.3): the calls a project says read or write a file
  const fz = deriveFileZones(files, { ioEffects: agreedEntries<IoEffectWhat>(root, "io-effects"), extra: scheduleLogOps(root, keyOfFamily) });
  // 2026-11-03 (M-BINDINGS): the databases a person agreed, bound into every
  // operation's store once, before any lens below reads it
  const dbs = opts.databases ?? agreedDatabases(root);
  const sz = bindSqlZones(deriveSqlZones(files, source, { isFixture: isTestFile, storeOf: (f, n) => stores.handleOf(f, n as never), importedBinding: (f, n) => stores.importedBinding(f, n) as never }), dbs);
  // a test file is a fixture in the file families too
  const fileZones = fz.zones.map((z) => {
    const fixtures = [...z.writers, ...z.readers].filter((o) => isTestFile(o.file)).map((o) => ({ ...o, fixture: true as const }));
    return fixtures.length ? { ...z, writers: z.writers.filter((o) => !isTestFile(o.file)), readers: z.readers.filter((o) => !isTestFile(o.file)), fixtures } : z;
  }).filter((z) => z.writers.length || z.readers.length || (z.possibleWriters ?? []).length);
  const declaredOf = (name: string) => (opts.declared ?? []).find((d) => d.store.toLowerCase() === name.toLowerCase() || d.store === name);
  // M-SQL (2026-11-01): a table only the project's .sql files define and fill
  // is declared there, not unseen
  const sqlFilesLine = (z: SqlZone): ZoneLine | null => {
    if (z.writers.length || !(z.migrations ?? []).length) return null;
    const at = z.migrations!.find((o) => /^create /.test(o.verb)) ?? z.migrations![0];
    return { state: "declared", why: `defined by the project's .sql files (\`${at.file}:${at.line}\`); no code writes it` };
  };
  const tables = sz.zones.map((z) => ({ ...z, ...(sqlFilesLine(z) ?? lineOf(z.writers, (z.fixtures ?? []).filter((o) => o.op === "write").length, [], declaredOf(z.table), UNSEEN_TABLE)) }));
  const fams = fileZones.map((z) => ({ ...z, ...lineOf(z.writers, (z.fixtures ?? []).filter((o) => o.op === "write").length, z.possibleWriters ?? [], declaredOf(z.family) ?? declaredOf(z.key), UNSEEN_FILE) }));
  const proc = processOf ?? packageOf(root, Object.keys(env.files));
  // M-SQL (2026-11-01): the schema the DDL defines, and what the code uses that it lacks
  const schema = buildSqlSchema(files, { storeOf: (f, n, s) => bindStore(sz.storeOfStatement(s) ?? stores.handleOf(f, n as never), (s as { ddl?: { name?: string } }).ddl?.name ?? "", dbs).store });
  const orm = ormMigrations(root, Object.keys(env.files));
  const findings = [...zoneFindings(fileZones, proc), ...(opts.runsIn ? browserWrites(sz.zones, fileZones, opts.runsIn) : []), ...schemaFindings(schema, sz.ops, orm, { packageOf: manifestOf(root, Object.keys(env.files)) }), ...sz.findings];
  return {
    files: fams, tables, findings,
    limits: [...FILE_ZONE_LIMITS, ...SQL_ZONE_LIMITS, ...(schema.tables.length ? schema.limits : []), "a test file's reads and writes are fixtures: listed apart, never a writer or a reader",
      ...(dbs.length ? [`the database a table lives in is the code's where it says, else the agreed binding (.vibegraph/databases.json, ${dbs.length} agreed, ${sz.bound} operation(s) bound); a binding never overrides what the code sends`]
        : sz.ops.some((o) => !o.fixture && !o.migration && (!o.store || !o.store.names.length)) ? [`where the code does not name the database (or chooses it at run time), nothing says which: \`databases propose\`, then ${whoDecidesText(inSessionAutonomous(root ?? undefined), "a person agrees", "you agree (autonomous mode)")} which database holds which tables`] : []),
      ...(orm ? [`${orm} writes this project's migrations, so a column the code uses that no SQL defines is not a finding here`] : [])],
    ...(schema.tables.length || schema.views.length ? { schema } : {}), orm,
  };
}
