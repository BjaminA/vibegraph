// THE .sql FRONTEND'S BUILDER (2026-11-01, M-SQL.2). A .sql file is a list
// of statements run against a database in order, so:
//
//   * every statement is a `call` (effectKind db, effectOp from its verb)
//     carrying `sql.statements` from the one reader (read_sql.mjs), named by
//     verb and target: `insert_orders.call`, `create_table_orders.call`;
//   * CREATE FUNCTION / PROCEDURE is a `function_def`; a LANGUAGE sql body's
//     statements are its children; a body the grammar cannot read (plpgsql)
//     is said (`ddl.bodyRead: false`) and counted, never invented;
//   * a function called inside a SELECT / INSERT / UPDATE / DELETE runs now,
//     so a name SQL does not define itself (tables.mjs) is minted as a nested
//     call; a function a trigger or a DEFAULT names runs later, so it is a
//     reference, not a call;
//   * psql's `\i` is an import; BEGIN / COMMIT and a DO block are calls of
//     their own (the mask blanks them, the events place them).
//
// Same-file references are resolved here (a name defined once in the file);
// across files, link_sql.mjs.

import { readStatement, topLevel, functionDdl } from "./read_sql.mjs";
import { isSqlBuiltin } from "./tables.mjs";
import { commentBlockAbove, stripCommentMarkers } from "../doc_comments.mjs";

const COMMENTS = new Set(["comment", "marginalia"]);
// statements whose function calls run when the statement runs
const RUNS_CALLS = new Set(["select", "insert", "update", "delete", "set_operation"]);
const PREVIEW_MAX = 80;

const named = (n) => (n ? n.namedChildren.filter(Boolean) : []);
const isKw = (n) => n.type.startsWith("keyword_");

export class SqlGraphBuilder {
  constructor(source) {
    this.source = source;
    this.nodes = [];
    this.edges = [];
    this.symbolIndex = [];
    this.counters = new Map();
    /** IR node id → its span, for the rewriter's splice (never in the IR) */
    this.spans = new Map();
    this.functionIds = new Map(); // name → [ids]
    this.callSites = [];          // { id, name } to resolve within the file
    this.dropped = 0;
    this.lineStarts = [0];
    for (let i = 0; i < source.length; i++) if (source[i] === "\n") this.lineStarts.push(i + 1);
  }

  makeId(parentId, base) {
    const key = `${parentId ?? "module"} ${base}`;
    const k = this.counters.get(key) ?? 0;
    this.counters.set(key, k + 1);
    const seg = k === 0 ? base : `${base}@${k}`;
    return parentId ? `${parentId}/${seg}` : `module/${seg}`;
  }

  emit(node, parentId, start, end) {
    this.nodes.push(node);
    if (parentId) this.edges.push({ source: parentId, target: node.id, type: "contains" });
    if (!this.spans.has(node.id)) this.spans.set(node.id, { start, end: this.withSemicolon(end) });
  }

  /** A statement's span takes in its own `;`: the editor shows whole lines,
   *  and a replacement that keeps the `;` would otherwise leave `;;`. */
  withSemicolon(end) {
    const m = /^[ \t]*;/.exec(this.source.slice(end, end + 64));
    return m ? end + m[0].length : end;
  }

  posAt(start, end) {
    const rowOf = (i) => { let lo = 0, hi = this.lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.lineStarts[mid] <= i) lo = mid; else hi = mid - 1; } return lo; };
    const r0 = rowOf(start), r1 = rowOf(Math.max(start, end - 1));
    return { line: r0 + 1, endLine: r1 + 1, col: start - this.lineStarts[r0], endCol: end - this.lineStarts[rowOf(end)] };
  }

  // a dot is the id's kind separator and a slash its path separator
  safeName(name) {
    return String(name).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "_";
  }

  preview(start, end) {
    const first = this.source.slice(start, end).split("\n").find((l) => l.trim()) ?? "";
    const t = first.trim();
    return t.length > PREVIEW_MAX ? `${t.slice(0, PREVIEW_MAX - 1)}…` : t;
  }

  doc(st) {
    const raw = stripCommentMarkers(commentBlockAbove(st, this.source, COMMENTS));
    return raw ? raw.replace(/^-{2,}\s?/gm, "").trim() || null : null;
  }

  /** The whole file: statements and the events the mask placed, in order. */
  build(tree, events) {
    const env = { holes: [], events, text: this.source };
    const tops = topLevel(tree.rootNode);
    const items = [
      ...tops.map((t, i) => ({ at: t.startIndex, top: t, until: tops[i + 1]?.startIndex ?? this.source.length })),
      ...events.filter((e) => e.kind === "include" || e.kind === "transaction" || e.kind === "do").map((e) => ({ at: e.at, ev: e })),
    ].sort((a, b) => a.at - b.at);
    for (const it of items) {
      if (it.ev) this.event(it.ev);
      else this.top(it.top, null, env, it.until);
    }
    this.resolveLocal();
  }

  top(t, parentId, env, until) {
    if (t.type === "statement") return this.statement(t, parentId, env, until);
    if (t.type === "ERROR" || t.isMissing) {
      // a construct the grammar could not read: counted; a statement it
      // swallowed is still read
      this.dropped++;
      for (const c of named(t)) if (c.type === "statement") this.statement(c, parentId, env, c.endIndex);
    }
  }

  statement(st, parentId, env, until) {
    const head = named(st).find((k) => !isKw(k) && k.type !== "cte" && !COMMENTS.has(k.type));
    if (head?.type === "create_function") return this.func(st, head, parentId, env);
    const facts = readStatement(st, env, until);
    const target = facts.writes[0]?.table ?? facts.reads[0]?.table ?? facts.ddl?.name ?? null;
    const funcName = target ? `${facts.verb} ${target}` : facts.verb;
    const id = this.makeId(parentId, `${this.safeName(funcName)}.call`);
    const node = {
      id, type: "call", parentId: parentId ?? null, ...this.posAt(st.startIndex, st.endIndex),
      funcName, args: [], isEffect: true, effectKind: "db",
      ...(facts.op ? { effectOp: facts.op } : {}),
      preview: this.preview(st.startIndex, st.endIndex),
      sql: { statements: [facts] },
    };
    this.emit(node, parentId, st.startIndex, st.endIndex);
    if (facts.ddl?.kind === "trigger" && facts.ddl.function) this.callSites.push({ id, name: facts.ddl.function, reference: true });
    if (RUNS_CALLS.has(head?.type)) this.nestedCalls(st, node);
    return id;
  }

  /** Functions a statement calls as it runs: each name SQL does not define is
   *  a nested call (the M-NEST shape: parent = the statement). */
  nestedCalls(st, outer) {
    const found = [];
    const walk = (n) => { if (n.type === "invocation") found.push(n); named(n).forEach(walk); };
    walk(st);
    for (const inv of found) {
      const ref = named(inv).find((c) => c.type === "object_reference");
      const name = ref?.text.replace(/"/g, "").toLowerCase();
      if (!name || isSqlBuiltin(name)) continue;
      const id = this.makeId(outer.id, `${this.safeName(name)}.call`);
      const args = named(inv).filter((c) => c.id !== ref.id).map((c) => c.text.replace(/\s+/g, " "));
      this.emit({
        id, type: "call", parentId: outer.id, ...this.posAt(inv.startIndex, inv.endIndex),
        funcName: name, callTarget: name, args, isEffect: false, nested: true, nestedDepth: 1,
        preview: this.preview(inv.startIndex, inv.endIndex),
      }, outer.id, inv.startIndex, inv.endIndex);
      outer.nestsInnerCalls = true;
      outer.nestExtracted = true;
      this.callSites.push({ id, name });
    }
  }

  func(st, head, parentId, env) {
    const ddl = functionDdl(head);
    const name = ddl.name ?? "_";
    const id = this.makeId(parentId, `${this.safeName(name)}.fn`);
    const pos = this.posAt(st.startIndex, st.endIndex);
    const docstring = this.doc(st);
    this.emit({
      id, type: "function_def", parentId: parentId ?? null, ...pos, name, params: ddl.args, docstring,
      ...(ddl.returns ? { returns: ddl.returns } : {}),
      sql: { statements: [{ verb: "create function", op: "write", writes: [], reads: [], ddl }] },
    }, parentId, st.startIndex, st.endIndex);
    this.functionIds.set(name, [...(this.functionIds.get(name) ?? []), { id, args: ddl.args.join(", ") }]);
    this.symbolIndex.push({
      sym: `function:${name}`, kind: "function", name, scope: parentId ?? "module",
      loc: { line: pos.line, endLine: pos.endLine, col: pos.col, endCol: pos.endCol },
      signature: `${name}(${ddl.args.join(", ")})${ddl.returns ? ` returns ${ddl.returns}` : ""}`,
      docstring, source: this.source.slice(st.startIndex, st.endIndex),
    });
    const body = named(head).find((c) => c.type === "function_body");
    if (!body) return id;
    // the body between its dollar quotes, for replace_function_body
    const quotes = named(body).filter((c) => c.type === "dollar_quote");
    const span = this.spans.get(id);
    if (span && quotes.length === 2) { span.bodyStart = quotes[0].endIndex; span.bodyEnd = quotes[1].startIndex; }
    const inner = named(body).filter((c) => c.type === "statement");
    // the body's statements, with the parameters' names known (not columns)
    const params = new Set(ddl.args.map((a) => a.replace(/^(in|out|inout|variadic)\s+/i, "").split(/\s+/)[0].replace(/"/g, "").toLowerCase()));
    const inBody = { ...env, params };
    inner.forEach((s, i) => this.statement(s, id, inBody, inner[i + 1]?.startIndex ?? s.endIndex));
    let broken = false;
    const look = (n) => { if (n.type === "ERROR" || n.isMissing) broken = true; else named(n).forEach(look); };
    look(body);
    if (broken) this.dropped++;
    return id;
  }

  event(e) {
    const end = e.end ?? e.at;
    if (e.kind === "include") {
      const id = this.makeId(null, `${this.safeName(e.path)}.import`);
      this.emit({ id, type: "import", parentId: null, ...this.posAt(e.at, end), names: [e.path] }, null, e.at, end);
      return;
    }
    const verb = e.kind === "do" ? "do" : e.value;
    const id = this.makeId(null, `${this.safeName(verb)}.call`);
    this.emit({
      id, type: "call", parentId: null, ...this.posAt(e.at, end), funcName: verb, args: [], isEffect: true, effectKind: "db",
      preview: this.preview(e.at, end),
      // a DO block's body is plpgsql, not read: said, not invented
      ...(e.kind === "do" ? { nestsInnerCalls: true, nestExtracted: false } : {}),
      sql: { statements: [{ verb, op: null, writes: [], reads: [], ...(e.kind === "do" ? { bodyRead: false } : {}) }] },
    }, null, e.at, end);
  }

  /** A call or a trigger naming a function this file defines: linked when
   *  every definition has the same arguments (a later CREATE OR REPLACE
   *  replaces the earlier, so the last is the one that runs); overloads (two
   *  argument lists) stay unlinked, the C++ rule. */
  resolveLocal() {
    for (const c of this.callSites) {
      const defs = this.functionIds.get(c.name);
      if (defs?.length && new Set(defs.map((d) => d.args)).size === 1) this.edges.push({ source: c.id, target: defs[defs.length - 1].id, type: "reference" });
    }
  }
}
