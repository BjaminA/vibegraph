// WHICH DATABASE A QUERY GOES TO (2026-10-29, from a field review: browser
// code wrote a credits table and server code read a table of that name, and no
// lens could say whether the two were the same store: one went through the
// browser's user database, the other through a credits database the server
// alone can reach). For the call a query is handed to, the store is read from
// the code it goes through:
//   - the FUNNEL: the function the call resolves to (its file), or, for
//     `db.query(…)`, the file that declares the receiver's type (`db:
//     CreditsDb`), or the function the receiver was made by;
//   - its SELECTOR: in that file (and one call further), the value given to a
//     key that names a database (`database_id`, `connectionString`, `dbPath`,
//     `filename`, `dsn`…) or the first argument of a connect-like call;
//   - the NAMES that value can take: literals, a template's literal parts,
//     environment variables and their defaults, followed through locals,
//     parameter defaults, imported constants and a function's returns, three
//     deep.
// Two stores with names on both sides and none in common, read through
// different variables, are DIFFERENT (unless a deploy sets the variables to
// one database, which is said); the same selector and names are the SAME;
// anything else is UNKNOWN. Said, not decided.

import type { DefinitionOf } from "./gate_behaviour.ts";

export interface StoreNode { id: string; type: string; name?: string; line?: number; parentId?: string | null; callTarget?: string; funcName?: string; args?: string[]; preview?: string; value?: string; literals?: string[]; params?: string[]; names?: string[]; module?: string }
interface IrLike { nodes?: StoreNode[] }
/** `database` / `boundBy` (2026-11-03, M-BINDINGS): the agreed database the
 *  operation goes to, and why (database_binding.ts); absent where none is agreed */
export interface StoreHandle { via: string; key: string; names: string[]; env: string[]; at: string; database?: string; boundBy?: string }
export type SameStore = { same: true; why: string } | { same: false; why: string } | { same: null; why: string };

const KEY = /\b(database_?id|databaseId|database|db_?name|dbName|db_?path|dbPath|db_?file|dbFile|filename|connection_?string|connectionString|dsn|db_?url|dbUrl)\s*[:=]\s*([^,}\n)]+)/;
const CONNECT = /(^|\.)(connect|create_engine|createPool|createClient|createConnection|Database|Pool|Client|open_database)$/;
const ENV = /process\.env\.([A-Z_][A-Z0-9_]*)|process\.env\[\s*["']([A-Z_][A-Z0-9_]*)["']\s*\]|os\.environ(?:\.get)?\(\s*["']([A-Z_][A-Z0-9_]*)|os\.environ\[\s*["']([A-Z_][A-Z0-9_]*)|getenv\(\s*["']([A-Z_][A-Z0-9_]*)/g;
const STR = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
const WORD = /(?<![\w$.'"`])([A-Za-z_$][\w$]*)(?![\w$])/g;
const SKIP = new Set(["process", "env", "await", "async", "new", "return", "typeof", "undefined", "null", "true", "false", "this", "os", "environ", "get", "String", "Number", "const", "let", "var", "if", "else", "function"]);
/** how many bindings, defaults, imports and returns a selector's value is followed
 *  through (a call and its return, a template and its part, each cost one) */
const DEPTH = 10;

/** `digest("SHA-256", x)` → `digest()`: what a call is GIVEN is not what it returns
 *  (the call is still followed; env reads are taken before this) */
function dropArgs(text: string): string {
  let t = text;
  for (let i = 0; i < 10; i++) {
    const next = t.replace(/([A-Za-z_$][\w$]*\s*)\(([^()]*)\)/g, "$1()");
    if (next === t) break;
    t = next;
  }
  return t;
}

/** A name with a hole (`@app-db--…`) is a pattern: its known prefix and suffix. */
const holeOf = (n: string) => { const i = n.indexOf("…"); return i < 0 ? null : { pre: n.slice(0, i), post: n.slice(n.lastIndexOf("…") + 1) }; };
/** Can two names be one database? A hole matches only what agrees with what it spells. */
export function mayBeOne(a: string, b: string): boolean {
  const x = holeOf(a), y = holeOf(b);
  if (!x && !y) return a === b;
  if (x && !y) return b.startsWith(x.pre) && b.endsWith(x.post);
  if (!x && y) return a.startsWith(y.pre) && a.endsWith(y.post);
  return (x!.pre.startsWith(y!.pre) || y!.pre.startsWith(x!.pre)) && (x!.post.endsWith(y!.post) || y!.post.endsWith(x!.post));
}
/** a name too vague to tell anything apart: no more than a character or two besides its hole */
const vague = (n: string) => { const h = holeOf(n); return !!h && h.pre.length + h.post.length < 3; };

export function storeIdentity(files: Record<string, IrLike>, edges: ReadonlyArray<{ from: string; to: string | null; spec: string }>, defOf: DefinitionOf) {
  const to = new Map<string, string>();
  for (const e of edges) if (e.to) to.set(`${e.from}|${e.spec}`, e.to);
  const byIdOf = new Map<string, Map<string, StoreNode>>();
  const byId = (f: string) => byIdOf.get(f) ?? byIdOf.set(f, new Map((files[f]?.nodes ?? []).map((n) => [n.id, n]))).get(f)!;
  const fnOf = (f: string, n: StoreNode): StoreNode | null => { let p = n.parentId ? byId(f).get(n.parentId) : undefined; while (p && p.type !== "function_def") p = p.parentId ? byId(f).get(p.parentId) : undefined; return p ?? null; };
  const imported = (f: string, name: string): { file: string; name: string } | null => {
    const imp = (files[f]?.nodes ?? []).find((x) => x.type === "import_from" && (x.names ?? []).some((nm) => nm.split(" as ").pop()!.trim() === name));
    const target = imp?.module ? to.get(`${f}|${imp.module}`) : undefined;
    return target ? { file: target, name: (imp!.names ?? []).find((nm) => nm.split(" as ").pop()!.trim() === name)!.split(" as ")[0].trim() } : null;
  };

  /** What a name can be: a binding in the function or one around it (a
   *  closure), a parameter's default, a module binding, an import. */
  function bound(f: string, name: string, fn: StoreNode | null): Array<{ file: string; text: string; fn: StoreNode | null }> {
    const nodes = files[f]?.nodes ?? [];
    const re = new RegExp(`^\\s*${name.replace(/\$/g, "\\$")}\\??\\s*[:=]`);
    for (let scope = fn; scope; scope = fnOf(f, scope)) {
      const local = nodes.filter((x) => x.type === "assignment" && x.name === name && x.id.startsWith(`${scope!.id}/`) && fnOf(f, x)?.id === scope!.id);
      if (local.length) return local.map((b) => ({ file: f, text: [b.preview ?? "", b.callTarget ? `${b.callTarget}(` : ""].join(" "), fn: scope }));
      const param = (scope.params ?? []).find((p) => re.test(p));
      if (param && /=/.test(param)) return [{ file: f, text: param.slice(param.indexOf("=") + 1), fn: scope }];
      if (param) return [];
    }
    const mod = nodes.filter((x) => x.type === "assignment" && x.name === name && !x.parentId);
    // a literal the IR kept is quoted back as what it was: a template stays a template
    if (mod.length) return mod.map((b) => ({ file: f, text: [b.preview ?? "", ...(b.literals ?? []).map((l) => (l.includes("${") ? `\`${l}\`` : JSON.stringify(l)))].join(" "), fn: null }));
    const imp = imported(f, name);
    return imp ? bound(imp.file, imp.name, null) : [];
  }

  /** The names an expression can take, and the variables it reads. */
  function valuesOf(f: string, text0: string, fn: StoreNode | null, depth: number, seen: Set<string>): { names: Set<string>; env: Set<string> } {
    const names = new Set<string>(), env = new Set<string>();
    for (const m of text0.matchAll(ENV)) env.add(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]);
    const text = dropArgs(text0);
    const stripped = text.replace(STR, (_s, a, b, c) => {
      if (c === undefined) { const v = a ?? b; if (v && v.length <= 120) names.add(v); return " "; }
      // a template: its literal parts, each interpolation followed when it is one name with one value
      const parts = c.split(/\$\{([^}]*)\}/);
      let out = [""];
      parts.forEach((p: string, i: number) => {
        if (i % 2 === 0) { out = out.map((o) => o + p); return; }
        // an interpolation is followed on its own path (a name, a call): a hole when it says nothing
        const v = depth > 0 ? valuesOf(f, p, fn, depth - 1, new Set(seen)) : null;
        if (v) v.env.forEach((e) => env.add(e));
        const vs = v && v.names.size && v.names.size <= 3 ? [...v.names] : ["…"];
        out = out.flatMap((o) => vs.map((x) => o + x)).slice(0, 6);
      });
      out.forEach((o) => names.add(o.replace(/…+/g, "…")));
      return " ";
    });
    if (depth <= 0) return { names, env };
    for (const m of stripped.matchAll(WORD)) {
      const w = m[1];
      if (SKIP.has(w) || /^[A-Z_][A-Z0-9_]*$/.test(w) && env.has(w)) continue;
      const k = `${f}|${fn?.id ?? ""}|${w}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const isCall = new RegExp(`(?<![\\w$.])${w.replace(/\$/g, "\\$")}\\s*\\(`).test(stripped);
      const def = isCall ? defOf(f, w) : null;
      if (def) {
        for (const r of def.nodes.filter((x) => x.type === "return_stmt" && x.id.startsWith(`${def.fn.id}/`))) {
          const v = valuesOf(def.file, r.value ?? r.preview ?? "", def.fn, depth - 1, seen);
          v.names.forEach((x) => names.add(x)); v.env.forEach((x) => env.add(x));
        }
        continue;
      }
      for (const b of bound(f, w, fn)) {
        const v = valuesOf(b.file, b.text, b.fn, depth - 1, seen);
        v.names.forEach((x) => names.add(x)); v.env.forEach((x) => env.add(x));
      }
    }
    return { names, env };
  }

  /** The selector in a file: database-naming keys and connect-like calls, with what each can be. */
  const selectorMemo = new Map<string, StoreHandle | null>();
  function selectorIn(f: string): StoreHandle | null {
    if (selectorMemo.has(f)) return selectorMemo.get(f)!;
    selectorMemo.set(f, null);
    const names = new Set<string>(), env = new Set<string>();
    let key = "", at = "";
    for (const n of files[f]?.nodes ?? []) {
      const c = n.funcName ?? n.callTarget ?? "";
      const texts = [...(n.args ?? []), ...(n.type === "assignment" ? [n.preview ?? ""] : [])];
      for (const t of texts) {
        const m = KEY.exec(t);
        const expr = m ? m[2] : CONNECT.test(c) && t === (n.args ?? [])[0] ? t : null;
        if (!expr) continue;
        const v = valuesOf(f, expr, fnOf(f, n), DEPTH, new Set());
        v.names.forEach((x) => names.add(x)); v.env.forEach((x) => env.add(x));
        if (!key) { key = m ? m[1] : `${c}()`; at = `${f}:${n.line ?? "?"}`; }
      }
    }
    const h = key ? { via: f, key, names: [...names].sort(), env: [...env].sort(), at } : null;
    selectorMemo.set(f, h);
    return h;
  }

  /** The store the query a node hands over goes to, or null when the code does not say. */
  function handleOf(file: string, n: StoreNode): StoreHandle | null {
    const callee = (n.funcName ?? n.callTarget ?? "").replace(/^await\s+/, "");
    if (!callee) return null;
    const fn = fnOf(file, n);
    const candidates: string[] = [];
    if (!callee.includes(".")) {
      const d = defOf(file, callee);
      if (d) {
        candidates.push(d.file);
        // one call further: what the funnel itself calls
        for (const x of d.nodes.filter((y) => y.id.startsWith(`${d.fn.id}/`) && (y.funcName ?? y.callTarget))) {
          const c = (x.funcName ?? x.callTarget)!;
          if (!c.includes(".")) { const dd = defOf(d.file, c); if (dd && !candidates.includes(dd.file)) candidates.push(dd.file); }
        }
      }
    } else {
      const head = callee.split(".")[0];
      const param = (fn?.params ?? []).find((p) => new RegExp(`^\\s*${head.replace(/\$/g, "\\$")}\\??\\s*:`).test(p));
      const type = param ? /:\s*([A-Za-z_$][\w$]*)/.exec(param)?.[1] : null;
      if (type) {
        const imp = imported(file, type);
        if (imp) candidates.push(imp.file);
        else if ((files[file]?.nodes ?? []).some((x) => x.name === type)) candidates.push(file);
      }
      for (const b of bound(file, head, fn)) {
        const call = /([A-Za-z_$][\w$]*)\s*\(/.exec(b.text)?.[1];
        const d = call ? defOf(b.file, call) : null;
        if (d && !candidates.includes(d.file)) candidates.push(d.file);
      }
    }
    for (const c of candidates) { const h = selectorIn(c); if (h) return h; }
    return null;
  }

  /** The module binding another file exports under a name this file imports, or null. */
  function importedBinding(f: string, name: string): StoreNode | null {
    const imp = imported(f, name);
    return imp ? (files[imp.file]?.nodes ?? []).find((x) => x.type === "assignment" && x.name === imp.name && !x.parentId) ?? null : null;
  }

  return { handleOf, importedBinding };
}

/** Are two handles the same store? */
export function sameStore(a: StoreHandle | null, b: StoreHandle | null): SameStore {
  if (!a || !b) return { same: null, why: `store identity unknown: ${!a && !b ? "neither side names" : !a ? "the writer's side does not name" : "the reader's side does not name"} the database it goes to` };
  // 2026-11-03 (M-BINDINGS): a person agreed which database each side is
  if (a.database && b.database) {
    return a.database === b.database
      ? { same: true, why: `the same database, ${a.database}, by the agreed database binding (.vibegraph/databases.json)` }
      : { same: false, why: `different databases: ${a.database} against ${b.database}, by the agreed database binding (.vibegraph/databases.json)` };
  }
  const nameOf = (h: StoreHandle) => `${h.names.slice(0, 3).join(" or ") || "(no literal name)"}${h.env.length ? ` (${h.env.join(", ")})` : ""} through ${h.via}`;
  if (a.via === b.via && a.key === b.key) return { same: true, why: `the same store: both go through ${a.via} (${a.key})` };
  const sharedEnv = a.env.filter((x) => b.env.includes(x));
  // a name with a hole is a pattern; one with too little spelled tells nothing apart
  if (!a.names.length || !b.names.length || [...a.names, ...b.names].some(vague)) return { same: null, why: `store identity unknown: ${nameOf(a)} against ${nameOf(b)}` };
  const concrete = a.names.filter((x) => !holeOf(x) && b.names.includes(x));
  if (concrete.length) return { same: true, why: `the same store by name: ${concrete.slice(0, 2).join(", ")} on both sides` };
  const overlap = a.names.some((x) => b.names.some((y) => mayBeOne(x, y)));
  if (!overlap && !sharedEnv.length) {
    return { same: false, why: `different stores: ${nameOf(a)} against ${nameOf(b)}${a.env.length || b.env.length ? "; unless a deploy points those variables at one database" : ""}` };
  }
  return { same: null, why: `store identity unknown: ${nameOf(a)} against ${nameOf(b)}` };
}
