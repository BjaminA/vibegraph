// SCRIPT PATHS A CALL BUILDS (2026-10-30, a field review's §3.5.1: a name
// joined to a folder inside a helper, `py("export.py")` reaching
// `sh([python, f"tools/{tool}"])`, was never put together, so the caller's
// bare basename matched two files and the hop was ambiguous).
// Folds a call's argument text into the literals it can be, ONE call level
// deep, from IR data only:
//
//   the forms      an f-string (`f"tools/{tool}"`), a JS template
//                  (`tools/${tool}`), `os.path.join("tools", name)`,
//                  `Path("tools") / name`, `"tools/" + name`
//   a name's values  a `for` loop's iterable (a literal tuple or list the
//                  function or the module binds), a literal the function or
//                  the module assigns, a parameter's default, and the literal
//                  arguments its callers pass (one level: a caller's own
//                  parameters are not followed)
//
// Every value must be a literal the IR holds; a name that folds to nothing
// leaves the text as it was. What folded is CONSUMED: the pieces it was built
// from (`tools`, `{tool}`) and a caller's literal that fed a parameter are
// not read again as paths of their own. At most MAX_FOLDS literals a text.

const MAX_FOLDS = 12;
const IDENT = /^[A-Za-z_$][\w$]*$/;
const lit = (s) => { const m = /^\s*(["'`])((?:\\.|(?!\1).)*)\1\s*$/.exec(String(s ?? "")); return m ? m[2] : null; };
const quotedIn = (s) => [...String(s).matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
// a text that holds one of the forms (cheap, before any folding)
const FORMS = /\bf["'][^"'\n]*\{|`[^`]*\$\{|os\.path\.join\(|Path\(\s*["']|["']\s*\+\s*[A-Za-z_$]/;

// add to a name's list, in place: copying the list on every add was quadratic in
// the calls of one name (every `test(…)` of a large suite, 2026-12-29)
const push = (map, key, value) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

/** One context per project: definitions by name, call sites by callee. */
export function foldContext(files) {
  const defs = new Map(); // name → [{ file, node }]
  const calls = new Map(); // callee's last segment → [{ file, node }]
  const byFile = new Map();
  for (const [file, ir] of Object.entries(files ?? {})) {
    const nodes = ir?.nodes ?? [];
    const assigns = new Map();
    byFile.set(file, { nodes, byId: new Map(nodes.map((n) => [n.id, n])), assigns });
    for (const n of nodes) {
      if (n.type === "assignment" && typeof n.name === "string") push(assigns, n.name, n);
      if (n.type === "function_def" && n.name) push(defs, n.name, { file, node: n });
      // a call site: a call, or an assignment of one (`got = run_tool("fetch.py")`)
      const callee = n.funcName ?? n.callTarget;
      if (typeof callee === "string" && Array.isArray(n.args)) push(calls, callee.split(".").pop(), { file, node: n });
    }
  }
  return { defs, calls, byFile, consumed: null, folds: new Map() };
}

const fnOf = (byId, node) => { for (let p = node.parentId ? byId.get(node.parentId) : null; p; p = p.parentId ? byId.get(p.parentId) : null) if (p.type === "function_def") return p; return null; };
const paramAt = (fn, name) => (fn?.params ?? []).map(String).findIndex((x) => x === name || x.startsWith(`${name}=`) || x.startsWith(`${name}:`) || x.startsWith(`${name} `));

/** The literal values a name can hold at `node`, one call level deep; `fed`
 *  collects the caller nodes whose literal argument supplied a parameter. */
function valuesOf(ctx, file, node, name, fed, callers = true) {
  const f = ctx.byFile.get(file);
  if (!f) return [];
  const fn = fnOf(f.byId, node);
  const fromBinding = (n) => (n.table?.shape === "list" ? n.table.values.filter((v) => typeof v === "string") : lit(n.preview) !== null ? [lit(n.preview)] : []);
  // a binding that fed a fold is consumed too (`JOB = "build.mjs"` is not a hop of its own)
  const assigned = (nm) => {
    const all = f.assigns.get(nm) ?? [];
    const here = all.filter((n) => fnOf(f.byId, n) === fn);
    const mod = fn ? all.filter((n) => !fnOf(f.byId, n)) : [];
    return [...here, ...mod].flatMap((n) => { const vs = fromBinding(n); if (vs.length && typeof n.preview === "string") fed?.push({ file, id: n.id, arg: n.preview }); return vs; });
  };
  // a `for` loop the node sits in, binding the name
  for (let p = node.parentId ? f.byId.get(node.parentId) : null; p; p = p.parentId ? f.byId.get(p.parentId) : null) {
    if (p.type === "for_loop" && p.target === name && p.iterName) return assigned(p.iterName);
  }
  const bound = assigned(name);
  if (bound.length) return bound;
  // a parameter: its default, and what its callers pass
  const at = paramAt(fn, name);
  if (at < 0) return [];
  const out = [];
  const dflt = /=(.*)$/.exec(String(fn.params[at]))?.[1];
  if (dflt && lit(dflt) !== null) out.push(lit(dflt));
  if (!callers) return out;
  for (const c of ctx.calls.get(fn.name) ?? []) {
    const arg = String((c.node.args ?? [])[at] ?? "").trim();
    // a literal, or a name the CALLER binds to one (its own parameters not followed)
    const vs = lit(arg) !== null ? [lit(arg)] : IDENT.test(arg) ? valuesOf(ctx, c.file, c.node, arg, null, false) : [];
    if (!vs.length) continue;
    out.push(...vs);
    fed?.push({ file: c.file, id: c.node.id, arg });
  }
  return [...new Set(out)];
}

/** The literal values a name holds at `node` (a loop over a literal tuple, a
 *  literal binding, a default, its callers' literals); [] when not known.
 *  (2026-10-30, read by src/server/code_paths.ts too) */
export function literalValues(ctx, file, node, name) {
  return ctx && node ? valuesOf(ctx, file, node, name, null, true) : [];
}

const product = (parts) => {
  let acc = [""];
  for (const opts of parts) { acc = acc.flatMap((a) => opts.map((o) => a + o)); if (acc.length > MAX_FOLDS) return acc.slice(0, MAX_FOLDS); }
  return acc;
};

/** The literals one argument text can be, and the pieces that built them. */
export function foldText(ctx, file, node, text, fed = []) {
  const values = new Set(), pieces = new Set();
  const name = (s) => { const v = s.trim(); if (lit(v) !== null) return [lit(v)]; return IDENT.test(v) ? valuesOf(ctx, file, node, v, fed) : []; };
  const template = (body, re) => {
    const parts = []; let at = 0;
    for (const m of body.matchAll(re)) {
      parts.push([body.slice(at, m.index)]);
      const vs = name(m[1]);
      if (!vs.length) return [];
      parts.push(vs);
      at = m.index + m[0].length;
    }
    if (!parts.length) return [];
    parts.push([body.slice(at)]);
    return product(parts);
  };
  const keep = (span, vs) => { if (!vs.length) return; for (const v of vs) values.add(v); for (const q of quotedIn(span)) pieces.add(q); };
  for (const m of text.matchAll(/\bf(["'])((?:(?!\1).)*)\1/g)) keep(m[0], template(m[2], /\{([A-Za-z_]\w*)\}/g));
  for (const m of text.matchAll(/`([^`]*)`/g)) keep(m[0], template(m[1], /\$\{\s*([A-Za-z_$][\w$]*)\s*\}/g));
  for (const m of text.matchAll(/os\.path\.join\(([^()]*)\)/g)) {
    const parts = m[1].split(",").map(name);
    if (parts.length > 1 && parts.every((p) => p.length)) keep(m[0], product(parts.map((p, i) => (i ? p.map((x) => `/${x}`) : p))));
  }
  for (const m of text.matchAll(/Path\(\s*(["'][^"']*["'])\s*\)((?:\s*\/\s*(?:["'][^"']*["']|[A-Za-z_]\w*))+)/g)) {
    const parts = [[lit(m[1])], ...m[2].split("/").map((x) => x.trim()).filter(Boolean).map((x) => name(x).map((v) => `/${v}`))];
    if (parts.every((p) => p.length)) keep(m[0], product(parts));
  }
  for (const m of text.matchAll(/(["'][^"'\n]*["'])\s*\+\s*([A-Za-z_]\w*)/g)) keep(m[0], name(m[2]).map((v) => `${lit(m[1])}${v}`));
  return { values: [...values].slice(0, MAX_FOLDS), pieces: [...pieces] };
}

// a node's texts: its arguments, an assignment's value, and a returned call's
// text (`return sh([…, f"tools/{tool}"])` keeps no arguments, only its value)
const textsOf = (node) => [
  ...(Array.isArray(node.args) ? node.args.filter((a) => typeof a === "string") : []),
  ...(node.type === "assignment" && typeof node.preview === "string" ? [node.preview] : []),
  ...(node.type === "return_stmt" && node.callTarget && typeof node.value === "string" ? [node.value] : []),
];

function foldNode(ctx, file, node, fed) {
  const texts = textsOf(node);
  const values = new Set(), pieces = new Set();
  for (const t of texts) {
    if (!FORMS.test(t)) continue;
    const r = foldText(ctx, file, node, t, fed);
    for (const v of r.values) values.add(v);
    for (const p of r.pieces) pieces.add(p);
  }
  return { values: [...values], pieces };
}

/** Caller literals a fold consumed, computed once over the project:
 *  `file\0nodeId` → the argument texts that fed a parameter. */
function consumedArgs(ctx) {
  if (ctx.consumed) return ctx.consumed;
  ctx.consumed = new Map();
  for (const [file, f] of ctx.byFile) {
    for (const n of f.nodes) {
      if (!textsOf(n).some((t) => FORMS.test(t))) continue;
      const fed = [];
      const r = foldNode(ctx, file, n, fed);
      if (!r.values.length) continue;
      for (const c of fed) push(ctx.consumed, `${c.file}\0${c.id}`, c.arg);
    }
  }
  return ctx.consumed;
}

/** What `nodeScriptRefs` reads beside a node's own text: the literals its
 *  arguments fold to (quoted), and the texts and pieces already consumed. */
export function foldedLiterals(ctx, file, node) {
  if (!ctx || !node) return null;
  const key = `${file}\0${node.id}`;
  if (ctx.folds.has(key)) return ctx.folds.get(key);
  const r = foldNode(ctx, file, node);
  const skip = new Set(r.pieces);
  for (const a of consumedArgs(ctx).get(key) ?? []) { skip.add(a); if (lit(a) !== null) skip.add(lit(a)); }
  const out = r.values.length || skip.size ? { literals: r.values.map((v) => JSON.stringify(v)), skip } : null;
  ctx.folds.set(key, out);
  return out;
}
