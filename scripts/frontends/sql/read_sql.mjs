// THE SQL READER (2026-11-01, M-SQL). One reader for every place SQL is held:
// a .sql file's statements (parse_sql.mjs) and the SQL text a host frontend
// found handed to a call or bound to a name (stamp.mjs). tree-sitter-sql
// parses the masked text (mask.mjs), and each statement becomes facts:
//
//   verb, op (read | write | delete), the tables it writes and reads with the
//   columns of each, joins (column = column), filter columns, placeholders by
//   style, host holes and where each landed, RETURNING, an upsert's target,
//   DDL (columns with type, key, not-null, unique, default, references), and
//   `partial` (the grammar's error count inside the statement).
//
// A column is placed by its own query block's alias map; an unqualified
// column with several tables in scope stays in `unplaced`, never guessed. A
// statement the grammar cannot read at all falls back to the text reader
// (text_tables.mjs) for its tables only, marked `read: "text"`.

import { Parser, Language } from "web-tree-sitter";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { maskSql } from "./mask.mjs";
import { normTable, tablesOf } from "./text_tables.mjs";
import { PROSE_TABLES } from "./gate.mjs";

const GRAMMAR = join(dirname(fileURLToPath(import.meta.url)), "..", "grammars", "tree-sitter-sql.wasm");
let loading = null;
/** The SQL parser, loaded once per process. */
export function loadSqlParser() {
  loading ??= (async () => {
    await Parser.init();
    const p = new Parser();
    p.setLanguage(await Language.load(GRAMMAR));
    return p;
  })();
  return loading;
}

const named = (n) => (n ? n.namedChildren.filter(Boolean) : []);
const all = (n) => (n ? n.children.filter(Boolean) : []);
const isKw = (n) => n.type.startsWith("keyword_");
const low = (s) => s.replace(/"/g, "").toLowerCase();
const tableOf = (ref) => normTable(ref.text.replace(/\s+/g, ""));
const refIn = (n) => named(n).find((c) => c.type === "object_reference") ?? null;
const errorsIn = (n) => { let k = 0; const w = (x) => { if (x.type === "ERROR" || x.isMissing) k++; all(x).forEach(w); }; w(n); return k; };
/** characters inside the grammar's ERROR nodes (outermost only) */
const errorChars = (n) => { let k = 0; const w = (x) => { if (x.type === "ERROR") { k += x.endIndex - x.startIndex; return; } all(x).forEach(w); }; w(n); return k; };

/** statement head type → [verb, op] */
const HEADS = {
  select: ["select", "read"], set_operation: ["select", "read"],
  insert: ["insert", "write"], update: ["update", "write"], delete: ["delete", "delete"],
  create_table: ["create table", "write"], alter_table: ["alter table", "write"], drop_table: ["drop table", "delete"],
  create_index: ["create index", "write"], drop_index: ["drop index", "delete"], alter_index: ["alter index", "write"],
  create_view: ["create view", "write"], create_materialized_view: ["create materialized view", "write"], drop_view: ["drop view", "delete"], alter_view: ["alter view", "write"],
  create_function: ["create function", "write"], drop_function: ["drop function", "delete"],
  create_trigger: ["create trigger", "write"], create_schema: ["create schema", "write"], drop_schema: ["drop schema", "delete"],
  create_type: ["create type", "write"], drop_type: ["drop type", "delete"], alter_type: ["alter type", "write"],
  create_sequence: ["create sequence", "write"], alter_sequence: ["alter sequence", "write"], drop_sequence: ["drop sequence", "delete"],
  create_extension: ["create extension", "write"], drop_extension: ["drop extension", "delete"],
  create_role: ["create role", "write"], alter_role: ["alter role", "write"], drop_role: ["drop role", "delete"],
  create_database: ["create database", "write"], drop_database: ["drop database", "delete"],
  transaction: ["transaction", null], set_statement: ["set", null], reset_statement: ["reset", null], comment_statement: ["comment", null],
};

class Scope {
  constructor(parent) { this.parent = parent; this.entries = []; }
  add(table, alias) { this.entries.push({ table, alias }); }
  resolve(q) {
    for (let s = this; s; s = s.parent) {
      const hit = s.entries.find((e) => e.alias === q) ?? s.entries.find((e) => !e.alias && e.table && (e.table === q || e.table.split(".").pop() === q))
        ?? s.entries.find((e) => e.table && e.table.split(".").pop() === q);
      if (hit) return hit;
    }
    return null;
  }
  only() {
    for (let s = this; s; s = s.parent) if (s.entries.length) return s.entries.length === 1 ? s.entries[0] : null;
    return null;
  }
}

/** Read one statement node. `env`: {holes, events, text} of the whole parse;
 *  `until`: where the next statement starts (a blanked clause trails its
 *  statement node, so its event lies past the node's end). The .sql
 *  frontend calls it per statement of a file. */
export function readStatement(st, env, until = st.endIndex) {
  const kids = named(st);
  const span = [st.startIndex, Math.max(until, st.endIndex)];
  const within = (at) => at >= span[0] && at < span[1];
  const holeAt = (n) => env.holes.find((h) => !h.clause && h.start < n.endIndex && h.end > n.startIndex) ?? null;
  const out = { verb: null, op: null };
  const writes = new Map(), reads = new Map(), unplaced = new Set(), filters = new Set(), returning = [], joins = [], holes = [];
  const use = (map, t, col) => { if (!map.has(t)) map.set(t, new Set()); if (col) map.get(t).add(col); };
  const ctes = new Set();
  const noteHole = (n, at) => { const h = holeAt(n); if (h && !holes.some((x) => x.expr === h.expr && x.at === at)) holes.push({ expr: h.expr, at }); return !!h; };

  // CTE names are not tables; a select list's aliases are not columns
  // (`count(*) AS cnt … ORDER BY cnt`)
  const aliases = new Set();
  const collectCtes = (n) => {
    if (n.type === "cte") { const id = named(n).find((c) => c.type === "identifier"); if (id) ctes.add(low(id.text)); }
    if (n.type === "term") { const a = n.childForFieldName("alias"); if (a) aliases.add(low(a.text)); }
    named(n).forEach(collectCtes);
  };
  collectCtes(st);

  const headNode = kids.find((k) => !isKw(k) && k.type !== "cte" && k.type !== "comment" && k.type !== "marginalia") ?? null;
  const truncate = all(st).some((c) => c.type === "keyword_truncate");
  const [verb, op] = truncate ? ["truncate", "delete"] : (HEADS[headNode?.type] ?? [headNode?.type?.replace(/_/g, " ") ?? "unknown", null]);
  out.verb = verb; out.op = op;
  const scope = new Scope(null);

  // the statement's target
  let target = null, targetAlias = null;
  const h = headNode;
  if (truncate) target = refIn(st);
  else if (h?.type === "insert") target = refIn(h);
  else if (h?.type === "update") { const rel = named(h).find((c) => c.type === "relation"); target = refIn(rel); targetAlias = rel?.childForFieldName("alias")?.text ?? null; }
  else if (h?.type === "delete") target = refIn(kids.find((c) => c.type === "from"));
  else if (h && /^(create|alter|drop)_(table|view|materialized_view)$/.test(h.type)) target = refIn(h);
  else if (h?.type === "create_index") { const refs = named(h).filter((c) => c.type === "object_reference"); target = refs[refs.length - 1] ?? null; }
  if (target) {
    if (noteHole(target, "table")) target = null;
    else { const t = tableOf(target); use(writes, t); scope.add(t, targetAlias ? low(targetAlias) : null); }
  }
  const targetTable = target ? tableOf(target) : null;
  // an upsert's `excluded` is the row being proposed, not a table
  if (h?.type === "insert") scope.add(null, "excluded");
  // what the mask kept for this statement; DELETE … USING's tables are in scope
  const evs = env.events.filter((e) => within(e.at));
  for (const e of evs) if (e.kind === "using") for (const u of e.tables) { scope.add(u.table, u.alias); use(reads, u.table); }

  // insert: the listed columns are written
  if (h?.type === "insert") {
    const list = named(h).find((c) => c.type === "list");
    if (list && list.startIndex < (named(h).find((c) => c.type === "select" || isKw(c) && c.type === "keyword_values")?.startIndex ?? Infinity)) {
      for (const c of named(list)) if (c.type === "column") { const id = named(c).find((x) => x.type === "identifier"); if (id && targetTable) use(writes, targetTable, low(id.text)); }
    }
  }

  // DDL, before the generic walk (a column definition is not a column read)
  if (h && /^(create|alter)_table$/.test(h.type)) out.ddl = tableDdl(h);
  else if (h?.type === "create_index") out.ddl = indexDdl(h, targetTable);
  else if (h && /^drop_/.test(h.type)) out.ddl = { action: "drop", kind: h.type.slice(5).replace(/_/g, " "), name: targetTable ?? (refIn(h) ? tableOf(refIn(h)) : null) };
  else if (h && /^create_(view|materialized_view)$/.test(h.type)) out.ddl = { action: "create", kind: h.type.slice(7).replace(/_/g, " "), name: targetTable };
  else if (h?.type === "create_trigger") out.ddl = triggerDdl(h);
  else if (h?.type === "create_function") out.ddl = functionDdl(h);
  if (out.ddl && h?.type === "create_table" && targetTable) for (const c of out.ddl.columns ?? []) use(writes, targetTable, c.name);

  // relations: tables read, entering subqueries with their own scope (nodes
  // compare by id: web-tree-sitter hands out a fresh wrapper per traversal)
  const isTarget = (n) => !!target && n.id === target.id;
  const BLOCKS = new Set(["subquery", "cte", "statement"]);
  const readRelations = (n, sc) => {
    for (const c of named(n)) {
      if (isTarget(c)) continue;
      if (c.type === "relation") {
        const ref = refIn(c), alias = c.childForFieldName("alias")?.text;
        const sub = named(c).find((x) => x.type === "subquery");
        if (ref && isTarget(ref)) continue; // the target is in scope already
        // a table-valued function (`json_each(x)`, `unnest(a)`): its columns
        // are its own, so it is in scope as a table that is not one
        if (!ref && !sub && named(c).some((x) => x.type === "invocation")) { sc.add(null, alias ? low(alias) : null); continue; }
        if (ref) {
          if (!noteHole(ref, "table")) {
            const t = tableOf(ref);
            if (ctes.has(t)) sc.add(null, low(alias ?? t));
            else { sc.add(t, alias ? low(alias) : null); if (t !== targetTable) use(reads, t); }
          }
        } else if (sub) sc.add(null, alias ? low(alias) : null);
      }
      if (BLOCKS.has(c.type)) continue;
      readRelations(c, sc);
    }
  };
  // fields: columns read, filtered on, joined on, set
  const place = (f, sc) => {
    const id = f.childForFieldName("name") ?? named(f).find((x) => x.type === "identifier");
    if (!id) return null;
    const qual = refIn(f);
    const col = low(id.text);
    // inside a function body, a parameter's name is not a column; nor is a
    // name the select list gives (an alias read back in ORDER BY)
    if (!qual && env.params?.has(col)) return { table: null, derived: true, param: true, col, label: col };
    if (!qual && aliases.has(col)) return { table: null, derived: true, param: true, col, label: col };
    const entry = qual ? sc.resolve(tableOf(qual)) : sc.only();
    if (!entry) return { table: null, col, label: qual ? `${tableOf(qual)}.${col}` : col };
    // a CTE's or a derived table's column: placed, on no table
    if (!entry.table) return { table: null, derived: true, col, label: `${entry.alias ?? "?"}.${col}` };
    return { table: entry.table, col, label: `${entry.table}.${col}` };
  };
  const readFields = (n, sc, role) => {
    for (const c of named(n)) {
      if (isTarget(c) || c.type === "column_definitions") continue;
      if (c.type === "subquery" || c.type === "statement") { const inner = new Scope(sc); readRelations(c, inner); readFields(c, inner, "read"); continue; }
      if (c.type === "cte") { const body = named(c).find((x) => x.type === "statement"); if (body) { const inner = new Scope(null); readRelations(body, inner); readFields(body, inner, "read"); } continue; }
      let r = role;
      if (c.type === "where") r = "filter";
      else if (c.type === "returning") r = "returning";
      else if (c.type === "order_by" || c.type === "group_by") r = "read";
      else if (c.type === "join") { readFields(c, sc, "join"); continue; }
      else if (c.type === "assignment") {
        const left = c.childForFieldName("left"), right = c.childForFieldName("right");
        if (left) { const p = place(left, sc); if (p && targetTable) use(writes, targetTable, p.col); }
        if (right) { if (right.type === "field") fieldRead(right, sc, "read"); else readFields(right, sc, "read"); }
        continue;
      } else if (c.type === "binary_expression" && role === "join" && c.childForFieldName("operator")?.text === "=") {
        const l = c.childForFieldName("left"), rt = c.childForFieldName("right");
        if (l?.type === "field" && rt?.type === "field") {
          const a = fieldRead(l, sc, "join"), b = fieldRead(rt, sc, "join");
          if (a && b) joins.push({ left: a.label, right: b.label });
          continue;
        }
      }
      if (c.type === "field") { fieldRead(c, sc, r); continue; }
      // `count(*)`: a star handed to a function reads no column
      if (c.type === "all_fields" && c.parent?.type === "term" && c.parent.parent?.type === "invocation") continue;
      if (c.type === "all_fields") {
        const qual = refIn(c);
        const entry = qual ? sc.resolve(tableOf(qual)) : sc.only();
        if (entry?.table) use(reads, entry.table, "*"); else if (!entry) unplaced.add(qual ? `${tableOf(qual)}.*` : "*");
        continue;
      }
      readFields(c, sc, r);
    }
  };
  const fieldRead = (f, sc, role) => {
    if (noteHole(f, role === "filter" || role === "read" ? "value" : "column")) return null;
    const p = place(f, sc);
    if (!p || p.param) return p;
    if (role === "returning") { returning.push(p.col); return p; }
    if (p.table) use(reads, p.table, p.col);
    else if (!p.derived) unplaced.add(p.label);
    if (role === "filter") filters.add(p.label);
    return p;
  };
  if (!out.ddl || /^create_(view|materialized_view)$/.test(h?.type ?? "")) {
    readRelations(st, scope);
    readFields(st, scope, "read");
  }

  for (const e of evs) {
    if (e.kind === "conflict") out.upsert = { columns: e.columns, action: all(h ?? st).some((c) => c.type === "keyword_nothing") ? "nothing" : "update" };
    if (e.kind === "insert-or") out.upsert = { action: e.value };
    if (e.kind === "locks") out.locks = true;
  }
  const places = evs.filter((e) => e.kind === "placeholder");
  if (places.length) {
    const by = new Map();
    for (const p of places) { const s = by.get(p.style) ?? { n: 0, names: new Set() }; s.n++; if (p.name) s.names.add(p.name); by.set(p.style, s); }
    const [style, s] = [...by].sort((a, b) => b[1].n - a[1].n)[0];
    // numbered styles count distinct numbers ($1 used twice is one value)
    const numbered = style === "$n" || style === "?n";
    out.placeholders = { style, count: numbered ? s.names.size : s.n, ...(s.names.size && !numbered ? { names: [...s.names] } : {}) };
  }
  const dialect = [...new Set(evs.filter((e) => e.kind === "dialect").map((e) => e.value))];

  // writes are not also reads; a column a statement writes is said there
  for (const t of writes.keys()) if (reads.has(t) && !reads.get(t).size) reads.delete(t);
  const list = (m) => [...m].map(([table, c]) => (c.size ? { table, columns: [...c] } : { table }));
  out.writes = list(writes);
  out.reads = list(reads);
  if (unplaced.size) out.unplaced = [...unplaced];
  if (joins.length) out.joins = joins;
  if (filters.size) out.filters = [...filters];
  if (returning.length) out.returning = returning;
  // a hole read as absent is SQL the code splices in: still a hole, said as a
  // clause; one no node placed (a row count, two holes written together) is a value
  for (const h of env.holes) {
    if (h.param || !within(h.start) || holes.some((x) => x.expr === h.expr)) continue;
    holes.push({ expr: h.expr, at: h.clause ? "clause" : "value" });
  }
  if (holes.length) out.holes = holes;
  if (dialect.length) out.dialect = dialect;
  const errs = errorsIn(st);
  if (errs) { out.partial = errs; out.errorShare = Math.round((errorChars(st) / Math.max(1, st.endIndex - st.startIndex)) * 100) / 100; }
  return out;
}

const colDef = (cd) => {
  const ch = all(cd);
  const has = (t) => ch.some((c) => c.type === t);
  const c = { name: low(cd.childForFieldName("name")?.text ?? "?") };
  const type = cd.childForFieldName("type");
  if (type) c.type = type.text.replace(/\s+/g, " ").toLowerCase();
  if (has("keyword_primary")) c.pk = true;
  const nn = ch.findIndex((x) => x.type === "keyword_not");
  if (nn >= 0 && ch[nn + 1]?.type === "keyword_null") c.notNull = true;
  if (has("keyword_unique")) c.unique = true;
  const d = ch.findIndex((x) => x.type === "keyword_default");
  if (d >= 0 && ch[d + 1]) c.default = ch[d + 1].text.replace(/\s+/g, " ").slice(0, 60);
  const r = ch.findIndex((x) => x.type === "keyword_references");
  if (r >= 0) {
    const ref = ch.slice(r).find((x) => x.type === "object_reference");
    const col = ch.slice(r).find((x) => x.type === "identifier" && x.id !== cd.childForFieldName("name")?.id);
    if (ref) c.references = { table: tableOf(ref), ...(col ? { column: low(col.text) } : {}) };
  }
  return c;
};
const orderedCols = (n) => named(named(n).find((x) => x.type === "ordered_columns")).map((c) => low((c.childForFieldName("name") ?? c).text));

function tableDdl(h) {
  const ddl = { action: h.type === "create_table" ? "create" : "alter", kind: "table", name: refIn(h) ? tableOf(refIn(h)) : null };
  if (all(h).some((c) => c.type === "keyword_exists")) ddl.ifNotExists = true;
  const columns = [], fks = [], unique = [];
  let pk = null;
  const constraint = (k) => {
    const ch = all(k);
    if (ch.some((c) => c.type === "keyword_primary")) pk = orderedCols(k);
    else if (ch.some((c) => c.type === "keyword_foreign")) {
      const ref = refIn(k);
      const refCols = named(k).filter((c) => c.type === "identifier").map((c) => low(c.text));
      if (ref) fks.push({ columns: orderedCols(k), table: tableOf(ref), ...(refCols.length ? { references: refCols } : {}) });
    } else if (ch.some((c) => c.type === "keyword_unique")) unique.push(orderedCols(k));
  };
  for (const part of named(h)) {
    if (part.type === "column_definitions") for (const d of named(part)) {
      if (d.type === "column_definition") columns.push(colDef(d));
      else if (d.type === "constraints") named(d).forEach(constraint);
    }
    // ALTER TABLE: what changes
    if (part.type === "add_column") { const d = named(part).find((x) => x.type === "column_definition"); if (d) (ddl.adds ??= []).push(colDef(d)); }
    if (part.type === "drop_column") (ddl.drops ??= []).push(low((part.childForFieldName("name") ?? named(part)[0])?.text ?? "?"));
    if (part.type === "rename_column") (ddl.renames ??= []).push({ from: low(part.childForFieldName("old_name")?.text ?? "?"), to: low(part.childForFieldName("new_name")?.text ?? "?") });
    if (part.type === "rename_object") { const r = refIn(part); if (r) ddl.renameTo = tableOf(r); }
    if (part.type === "alter_column") (ddl.alters ??= []).push(low((part.childForFieldName("name") ?? named(part).find((x) => x.type === "identifier"))?.text ?? "?"));
    if (part.type === "add_constraint") named(part).filter((x) => x.type === "constraint").forEach(constraint);
  }
  if (columns.length) ddl.columns = columns;
  if (pk) ddl.primaryKey = pk;
  if (fks.length) ddl.foreignKeys = fks;
  if (unique.length) ddl.unique = unique;
  return ddl;
}

/** A trigger names itself, its table and the function it runs (a reference,
 *  not a call: the function runs later, when the table changes). */
function triggerDdl(h) {
  const refs = named(h).filter((c) => c.type === "object_reference").map(tableOf);
  const ch = all(h).map((c) => c.type);
  const events = ["insert", "update", "delete", "truncate"].filter((e) => ch.includes(`keyword_${e}`));
  const timing = ["before", "after", "instead"].find((t) => ch.includes(`keyword_${t}`));
  return { action: "create", kind: "trigger", name: refs[0] ?? null, on: refs[1] ?? null, ...(refs[2] ? { function: refs[2] } : {}), ...(events.length ? { events } : {}), ...(timing ? { timing } : {}) };
}

/** A function's name, arguments, return type and language. */
export function functionDdl(h) {
  const args = named(named(h).find((c) => c.type === "function_arguments")).filter((a) => a.type === "function_argument").map((a) => a.text.replace(/\s+/g, " "));
  const lang = named(named(h).find((c) => c.type === "function_language")).find((c) => c.type === "identifier");
  const body = named(h).find((c) => c.type === "function_body");
  // the return type: what follows RETURNS, up to the language or body
  const ch = all(h);
  const r = ch.findIndex((c) => c.type === "keyword_returns");
  const ret = r >= 0 ? ch.slice(r + 1).find((c) => c.type !== "function_language" && c.type !== "function_body" && !/^keyword_(language|as|immutable|stable|volatile)$/.test(c.type)) : null;
  return {
    action: "create", kind: "function", name: refIn(h) ? tableOf(refIn(h)) : null, args,
    ...(ret ? { returns: ret.text.replace(/\s+/g, " ").toLowerCase() } : {}),
    ...(lang ? { language: low(lang.text) } : {}),
    ...(all(h).some((c) => c.type === "keyword_replace") ? { orReplace: true } : {}),
    ...(body && !named(body).some((c) => c.type === "statement") ? { bodyRead: false } : {}),
  };
}

function indexDdl(h, table) {
  const name = named(h).find((c) => c.type === "identifier" || h.childForFieldName("column")?.id === c.id);
  const fields = named(named(h).find((c) => c.type === "index_fields")).map((f) => low((f.childForFieldName("column") ?? f).text));
  return { action: "create", kind: "index", name: name ? low(name.text) : null, on: table, columns: fields, ...(all(h).some((c) => c.type === "keyword_unique") ? { unique: true } : {}) };
}

/** The top-level statements of a parse: a `block` (BEGIN … END) is
 *  transparent; comments are not statements; an ERROR stays, to be counted. */
export function topLevel(root) {
  const out = [];
  for (const t of named(root)) {
    if (t.type === "comment" || t.type === "marginalia" || isKw(t)) continue;
    if (t.type === "block") out.push(...topLevel(t));
    else out.push(t);
  }
  return out;
}

/** Parse `text` (with host `holes` masked) and read every statement. */
export function readSql(parser, text, { holes = [] } = {}) {
  let { masked, events } = maskSql(text, holes);
  let tree = parser.parse(masked);
  // a hole the code fills with SQL of its own (`${whereClause}`, `${dir}`)
  // breaks the parse when read as a value: while the parse has errors, each
  // hole is tried as absent, and kept so when that reads with fewer errors
  let use = holes;
  const score = (t) => [errorsIn(t.rootNode), errorChars(t.rootNode)];
  let best = score(tree);
  // the holes the grammar's errors sit on are tried first (`ORDER BY ${col} ${dir}`: the second)
  const errs = [];
  const walk = (x) => { if (x.type === "ERROR" || x.isMissing) errs.push([x.startIndex, x.endIndex]); else all(x).forEach(walk); };
  if (best[0]) walk(tree.rootNode);
  const onError = (h) => errs.some(([s, e]) => h.start < Math.max(e, s + 1) && h.end > s);
  const order = holes.map((h, i) => i).sort((a, b) => Number(onError(holes[b])) - Number(onError(holes[a])) || a - b);
  for (const [k, i] of order.entries()) {
    const h = holes[i];
    if (!best[0] || k >= 12) break;
    if (h.param) continue;
    const trial = use.map((x, j) => (j === i ? { ...x, clause: true } : x));
    const m = maskSql(text, trial);
    const t = parser.parse(m.masked);
    const s = score(t);
    if (s[0] < best[0] || (s[0] === best[0] && s[1] < best[1])) { tree.delete(); tree = t; ({ masked, events } = m); use = trial; best = s; } else t.delete();
  }
  const env = { holes: use, events, text };
  const statements = [];
  try {
    const tops = topLevel(tree.rootNode);
    for (const [i, top] of tops.entries()) {
      const line = top.startPosition.row;
      if (top.type === "statement") statements.push({ ...readStatement(top, env, tops[i + 1]?.startIndex ?? masked.length), ...(line ? { line } : {}) });
      else {
        // not read by the grammar: the text reader, for tables only
        const got = tablesOf(text.slice(top.startIndex, top.endIndex));
        const verb = got?.verb ?? (/^\s*(\w+)/.exec(masked.slice(top.startIndex, top.endIndex))?.[1] ?? "unknown").toLowerCase();
        statements.push({
          verb, op: got ? (got.writes.length ? (verb === "delete" ? "delete" : "write") : "read") : null,
          writes: (got?.writes ?? []).map((table) => ({ table })), reads: (got?.reads ?? []).map((table) => ({ table })),
          read: "text", partial: errorsIn(top), ...(line ? { line } : {}),
        });
      }
    }
  } finally {
    tree.delete();
  }
  return { statements, accepted: accepted(statements) };
}

/** Whether the text is SQL: its first statement was parsed (not read from
 *  the text), the grammar's errors cover under a tenth of it, and no table it
 *  names is an English word ("Select a file from the list" parses; it is not
 *  SQL). */
function accepted(statements) {
  const first = statements[0];
  if (!first || first.read === "text" || !first.op && !first.writes.length && !first.reads.length) return false;
  if ((first.errorShare ?? 0) >= 0.1) return false;
  return !statements.some((s) => [...s.writes, ...s.reads].some((t) => PROSE_TABLES.has(t.table)));
}
