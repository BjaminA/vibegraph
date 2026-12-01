// TABLES FROM THE SQL TEXT (2026-10-28, from a field review whose data lens was
// empty while the code queried a dozen schema-qualified tables). The query
// text of a call that runs SQL (`pool.query`, `cur.execute`, `db.prepare`,
// `psql -c`, a `sql` tag) is read for the tables it touches, each with the
// operation its clause says: a write for INSERT INTO / UPDATE / DELETE FROM /
// MERGE INTO / COPY … FROM and the DDL verbs, a read for FROM / JOIN (and
// COPY … TO). A name a WITH clause defines is not a table. Only text the
// code spells is read: a query built at run time from pieces is not.

import type { StoreHandle } from "./store_identity.ts";
import { STATEMENT_START as SQL_START, normTable as norm, tablesOf } from "../../scripts/frontends/sql/text_tables.mjs";
export { tablesOf };

/** `via` (2026-10-29): the call the text was handed to; `fixture`: a test file
 *  spells it (a fixture is never a writer or a reader); `store`: the database
 *  the call goes to, when the code says (store_identity.ts). 2026-11-01
 *  (M-SQL): `columns` the statement names, `parsed` when the SQL reader read
 *  it (else the text reader did), `migration` a .sql file's own statement
 *  (DDL or seed data), listed apart like a fixture. */
export interface SqlOp { op: "write" | "read"; table: string; file: string; line: number; fn: string; nodeId: string; verb: string; via?: string; fixture?: true; store?: StoreHandle | null; columns?: string[]; parsed?: true; migration?: true }
export interface SqlZone { table: string; writers: SqlOp[]; readers: SqlOp[]; fixtures?: SqlOp[]; migrations?: SqlOp[] }

export const SQL_ZONE_LIMITS = [
  "the SQL text handed to a call (a literal, a template, a local bound to one, an array of them) is read for its tables, whatever the client is called; a query assembled at run time is not",
  "a table is named as the query names it (`md.company`, `orders`); a search_path or a view is not resolved",
  "SQL a test file spells is a fixture: listed apart, never a writer or a reader",
  "a .sql file's own statements (its tables, its seed rows) are the schema, listed apart; a statement inside a function it defines runs when that function is called, and counts",
];

/** The SQL reader's facts on a node (scripts/frontends/sql/read_sql.mjs). */
interface SqlFact { verb: string; op?: string | null; read?: string; writes: Array<{ table: string; columns?: string[] }>; reads: Array<{ table: string; columns?: string[] }> }
/** A text to read, or the facts the reader already read from it. */
type Text = string | { facts: SqlFact[] };

const RUNS_SQL = /(^|\.)(query|queryRaw|\$queryRaw|\$queryRawUnsafe|execute|executemany|executeQuery|\$executeRaw|\$executeRawUnsafe|exec|prepare|run|all|get|any|one|many|none|oneOrNone|manyOrNone|raw|unsafe|sql)$/;
// 2026-10-29: a call handed SQL text runs it, unless it only prints, compares or builds strings
const NOT_A_RUNNER = /^console\.|(^|\.)(log|info|warn|error|debug|trace|print|printf|push|unshift|concat|replace|replaceAll|includes|startsWith|endsWith|split|match|matchAll|test|indexOf|join|format|escape|describe|it|test|expect|toBe|toEqual|toContain|toMatch|toHaveBeenCalledWith|assert\w*|t)$/;
interface Node { id: string; type: string; name?: string; line?: number; parentId?: string | null; callTarget?: string; funcName?: string; args?: string[]; preview?: string; literals?: string[]; sql?: { statements?: SqlFact[] } }
interface IrLike { language?: string; nodes?: Node[] }

const strip = (s: string) => s.trim().replace(/^[`"']|[`"']$/g, "").replace(/^(f|r|b)?"""|"""$/g, "");

/** The parsers keep an argument's first 80 characters. A text that long may
 *  have been cut, and a name that runs to its end may be part of a name. */
const CUT_AT = 80;

/** The string literals on a call's own lines, first to last. */
function literalsAt(src: string, n: Node & { endLine?: number; col?: number; endCol?: number }): string[] {
  const lines = src.split("\n").slice((n.line ?? 1) - 1, n.endLine ?? n.line ?? 1);
  if (!lines.length) return [];
  if (n.endCol !== undefined && lines.length) lines[lines.length - 1] = lines[lines.length - 1].slice(0, n.endCol);
  if (n.col !== undefined) lines[0] = lines[0].slice(n.col);
  const text = lines.join("\n");
  return [...text.matchAll(/`((?:[^`\\]|\\.)*)`|"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
}

/** The top-level elements of an array literal's text (`[a, \`b\`, ...c]`), or
 *  null; a text the IR cut before its `]` gives the elements it kept. */
function elementsOf(text: string): string[] | null {
  const t = text.trim();
  if (!t.startsWith("[")) return null;
  const out: string[] = [];
  let depth = 0, quote = "", cur = "";
  for (const ch of t.endsWith("]") ? t.slice(1, -1) : t.slice(1)) {
    if (quote) { cur += ch; if (ch === quote) quote = ""; continue; }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; cur += ch; continue; }
    if ("([{".includes(ch)) depth++;
    if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** A call's literals as statements: `\`SELECT a\` + \` FROM t\`` is one; a
 *  literal that starts a statement starts the next (an array of them). */
function statementsOf(literals: string[]): string[] {
  const out: string[] = [];
  for (const l of literals) {
    if (SQL_START.test(l)) out.push(l);
    else if (out.length) out[out.length - 1] += l;
  }
  return out;
}

/** `source`: a file's text, so a query longer than the IR keeps is read whole.
 *  `isFixture`: a test file (its SQL is listed apart); `storeOf`: the database a call goes to. */
export function deriveSqlZones(files: Record<string, IrLike>, source?: (file: string) => string | null, opts: { isFixture?: (file: string) => boolean; storeOf?: (file: string, n: Node) => StoreHandle | null; importedBinding?: (file: string, name: string) => Node | null } = {}): { zones: SqlZone[]; ops: SqlOp[]; storeOfStatement: (statement: object) => StoreHandle | null } {
  const ops: SqlOp[] = [];
  // the database each read statement was run against: a constant's DDL goes
  // where the call that runs the constant goes (the schema reads it, M-SQL.8)
  const runAt = new WeakMap<object, StoreHandle>();
  for (const [file, ir] of Object.entries(files)) {
    let src: string | null | undefined;
    const sourceOf = () => (src === undefined ? (src = source?.(file) ?? null) : src);
    const nodes = ir.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const fnOf = (n: Node) => { let p = n.parentId ? byId.get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId.get(p.parentId) : undefined; return p ?? null; };
    const fixture = opts.isFixture?.(file) ?? false;
    // a name bound to SQL text: in the function, else at module level; an
    // array's `.push(…)`es in the function are its elements too
    /** a binding's texts: an array of statements is one group per statement;
     *  a text the SQL reader read is its facts */
    const textsOfBinding = (b: Node): Text[][] => {
      if (b.sql?.statements) return [[{ facts: b.sql.statements }]];
      if ((b.preview ?? "").trim().startsWith("[")) {
        // an array literal keeps its elements as args (the TS IR), or its literals
        if ((b.args ?? []).length) return b.args!.map((a) => [a]);
        if ((b.literals ?? []).length) return statementsOf(b.literals!).map((s) => [s]);
      }
      return b.preview ? [[b.preview, ...(b.literals ?? [])]] : [];
    };
    const boundTexts = (name: string, fn: Node | null): Text[][] => {
      const b = nodes.find((x) => x.type === "assignment" && x.name === name && (fn ? x.id.startsWith(`${fn.id}/`) : false))
        ?? nodes.find((x) => x.type === "assignment" && x.name === name && !x.parentId);
      // 2026-10-29: a constant another module exports, through the import graph
      const imported = b ? null : opts.importedBinding?.(file, name) ?? null;
      const own = b ? textsOfBinding(b) : imported ? textsOfBinding(imported as Node) : [];
      const pushed = nodes.filter((x) => x.type === "call" && (x.funcName ?? x.callTarget) === `${name}.push` && (!fn || x.id.startsWith(`${fn.id}/`))).flatMap((x) => (x.args ?? []).map((a) => [a]));
      return [...own, ...pushed];
    };
    // groups spelled at the call itself: the ones a re-read of its lines replaces
    const spelled = new Set<Text[]>();
    const groupsOfArg = (a: string, fn: Node | null, depth = 2): Text[][] => {
      const t = a.trim();
      const els = elementsOf(t);
      if (els) return els.flatMap((e) => groupsOfArg(e.replace(/^\.\.\./, ""), fn, depth));
      // a function of this file that builds its statements and returns them
      const call = depth > 0 ? /^(?:await\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(t) : null;
      const builder = call ? nodes.find((x) => x.type === "function_def" && x.name === call[1] && !x.parentId) : undefined;
      if (builder) return nodes.filter((x) => x.type === "return_stmt" && x.id.startsWith(`${builder.id}/`) && fnOf(x)?.id === builder.id)
        .flatMap((r): Text[][] => (r.sql?.statements ? [[{ facts: r.sql.statements }]] : groupsOfArg((r as Node & { value?: string }).value ?? r.preview ?? "", builder, depth - 1)));
      if (/^[A-Za-z_$][\w$]*$/.test(t)) return boundTexts(t, fn);
      const g = [t];
      spelled.add(g);
      return [g];
    };
    let store: StoreHandle | null | undefined;
    /** one op per table a statement writes or reads, with its columns */
    const emit = (n: Node, fn: Node | null, verb: string, writes: SqlFact["writes"], reads: SqlFact["reads"], via: string, extra: Partial<SqlOp>) => {
      if (store === undefined) store = opts.storeOf?.(file, n) ?? null;
      const base = { file, line: n.line ?? 0, fn: fn?.name ?? "(module)", nodeId: n.id, verb, via, ...(fixture ? { fixture: true as const } : {}), ...(opts.storeOf ? { store } : {}), ...extra };
      for (const w of writes) ops.push({ op: "write", table: w.table, ...base, ...(w.columns?.length ? { columns: w.columns } : {}) });
      // a statement that writes a table is its writer, not also its reader
      // (`DELETE FROM t WHERE closed` reads `closed` to choose its rows)
      for (const r of reads) if (!writes.some((w) => w.table === r.table)) ops.push({ op: "read", table: r.table, ...base, ...(r.columns?.length ? { columns: r.columns } : {}) });
    };
    const emitFacts = (n: Node, fn: Node | null, facts: SqlFact[], via: string, migration: boolean) => {
      for (const s of facts) {
        emit(n, fn, s.verb, s.writes, s.reads, via, { ...(s.read === "text" ? {} : { parsed: true as const }), ...(migration ? { migration: true as const } : {}) });
        if (store && !runAt.has(s)) runAt.set(s, store);
      }
    };
    for (const n of nodes) {
      store = undefined;
      const callee = n.funcName ?? n.callTarget ?? "";
      const args = n.args ?? [];
      if (!callee || (n.type !== "call" && n.type !== "assignment" && n.type !== "return_stmt")) continue;
      const fn = fnOf(n);
      // M-SQL: the SQL reader read this node's own text: its facts, with columns.
      // A .sql file's top-level statement is its schema or seed data (listed
      // apart); one inside a function it defines runs when that is called.
      if (n.sql?.statements && (ir.language === "sql" || !NOT_A_RUNNER.test(callee))) {
        emitFacts(n, fn, n.sql.statements, ir.language === "sql" ? "sql" : callee, ir.language === "sql" && !fn);
        continue;
      }
      let groups: Text[][] = [];
      let fromCall = false;
      if (/(^|\/)psql$/.test(callee)) groups = [args.filter((a, i) => args[i - 1] === "-c" || /^--command=/.test(a)).map((a) => a.replace(/^--command=/, ""))];
      else if (RUNS_SQL.test(callee) && args.length) { groups = groupsOfArg(args[0], fn); fromCall = !/^[A-Za-z_$][\w$]*$/.test(args[0].trim()); }
      // 2026-10-29 (a field review: a platform client's `bulkUpdate([…])` wrote four
      // tables no lens saw): a call handed SQL text runs it, whatever it is called
      else if (args.length && !NOT_A_RUNNER.test(callee)) {
        groups = args.slice(0, 2).flatMap((a) => groupsOfArg(a, fn)).filter((g) => g.some((t) => typeof t !== "string" || SQL_START.test(strip(t))));
        fromCall = args.slice(0, 2).some((a) => SQL_START.test(strip(a)) || a.trim().startsWith("["));
      }
      if (!groups.length) continue;
      // a text the IR may have cut is read again from the call's own lines
      if (fromCall && (args.slice(0, 2).some((a) => a.length >= CUT_AT) || groups.some((g) => g.some((t) => typeof t === "string" && t.length >= CUT_AT))) && sourceOf()) {
        const whole = statementsOf(literalsAt(sourceOf()!, n));
        if (whole.length) groups = [...whole.map((w) => [w]), ...groups.filter((g) => !spelled.has(g))];
      }
      for (const texts of groups) {
        for (const t0 of texts) {
          if (typeof t0 !== "string") { emitFacts(n, fn, t0.facts, callee, false); break; }
          // A cut leaves EXACTLY 80 characters (the IR's slice), and its last
          // word may be part of a name, so it is dropped. Until 2026-11-01 any
          // text of 80 or more lost it: a Python argument or a re-read line is
          // whole, and a long query ending in its table lost the table.
          const t = t0.length === CUT_AT ? t0.replace(/[\w$."]*$/, "") : t0;
          const got = tablesOf(strip(t));
          if (!got) continue;
          emit(n, fn, got.verb, got.writes.map((table) => ({ table })), got.reads.map((table) => ({ table })), callee, {});
          break;
        }
      }
    }
  }
  const zones = new Map<string, SqlZone>();
  // one statement read twice (a text and its array element) is one op
  const seen = new Set<string>();
  for (const o of ops) {
    const k = `${o.op}|${o.table}|${o.file}|${o.line}|${o.verb}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const z = zones.get(o.table) ?? zones.set(o.table, { table: o.table, writers: [], readers: [] }).get(o.table)!;
    if (o.migration) (z.migrations ??= []).push(o);
    else if (o.fixture) (z.fixtures ??= []).push(o);
    else (o.op === "write" ? z.writers : z.readers).push(o);
  }
  return { zones: [...zones.values()].sort((a, b) => a.table.localeCompare(b.table)), ops, storeOfStatement: (s) => runAt.get(s) ?? null };
}
