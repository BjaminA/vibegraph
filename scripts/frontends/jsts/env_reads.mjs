// 2026-09-28 — the environment variables a JS/TS file reads BY NAME. A member
// access is not a call, so no IR node carries `process.env.OPENAI_API_KEY`;
// the reads ride the IR root as `envReads: [{ name, line, form }]`, the same
// shape parse_cst.py emits for Python. Forms:
//
//   member       process.env.X · import.meta.env.X
//   index        process.env["X"]  (a computed key is not a name: skipped)
//   destructure  const { A, B: b } = process.env
//
// 2026-10-17 — and what an UNSET value does there, from a field run whose
// outage was `(process.env.X || "").split(",")` feeding a filter: unset, the
// list was empty and every user was silently denied. Two optional fields,
// read off the expression around the read and emitted only when known:
//
//   fallback  value   `?? "x"` / `|| x` — a non-empty default
//             empty   `?? ""` / `|| ""` / `?.` — unset becomes empty or undefined, quietly
//             throws  a method called on the bare read (`process.env.X.split`) — a TypeError
//   use       split        the value is split into a list
//             exit-silent  `if (!process.env.X) return` (or continue / break)
//             exit-loud    `if (!process.env.X) throw …` (or process.exit)
//
// Walked once over the tree-sitter tree; nothing here resolves or guesses.

const ENV_OBJECTS = new Set(["process.env", "import.meta.env"]);

function text(n) { return n?.text ?? ""; }
// web-tree-sitter hands out fresh wrappers: compare positions, never identity
const same = (a, b) => !!a && !!b && a.startIndex === b.startIndex && a.endIndex === b.endIndex && a.type === b.type;

function stringValue(n) {
  if (!n || n.type !== "string") return null;
  const frag = n.namedChildren.find((c) => c.type === "string_fragment");
  return frag ? frag.text : null;
}

const isEmptyLiteral = (n) => !!n && ((n.type === "string" && !n.namedChildren.length) || (n.type === "template_string" && n.text === "``"));
/** 2026-10-23: the default's own value when it is a literal (`|| "0.0.0.0"`,
 *  `?? 3542`): what the code runs with when nothing sets the variable
 *  (src/shared/bindings.ts). A computed default is not a value. */
function literalValue(n) {
  if (!n) return null;
  if (n.type === "number") return n.text;
  const s = stringValue(n);
  return s !== null ? s.slice(0, 120) : null;
}
const LEAVES_SILENT = new Set(["return_statement", "continue_statement", "break_statement"]);

/** What an unset value does at this read: { fallback?, use? }. */
export function readShape(read) {
  const out = {};
  let expr = read;
  let p = read.parent;
  if (p?.type === "binary_expression" && same(p.childForFieldName("left"), expr)) {
    const op = text(p.childForFieldName("operator"));
    if (op === "??" || op === "||") {
      const right = p.childForFieldName("right");
      out.fallback = isEmptyLiteral(right) ? "empty" : "value";
      const v = out.fallback === "value" ? literalValue(right) : null;
      if (v !== null) out.default = v;
      expr = p; p = p.parent;
    }
  }
  while (p?.type === "parenthesized_expression" && p.parent?.type !== "if_statement") { expr = p; p = p.parent; }
  // a method called on the value
  if (p?.type === "member_expression" && same(p.childForFieldName("object"), expr) && p.parent?.type === "call_expression" && same(p.parent.childForFieldName("function"), p)) {
    const optional = p.children.some((c) => c.type === "optional_chain");
    if (optional && !out.fallback) out.fallback = "empty";
    if (!out.fallback) out.fallback = "throws";
    else if (text(p.childForFieldName("property")) === "split") out.use = "split";
    return out;
  }
  // a NEGATED read in an if's condition whose consequence leaves
  if (p?.type !== "unary_expression" || text(p.childForFieldName("operator")) !== "!") return out;
  let cond = p;
  let up = p.parent;
  while (up && (up.type === "binary_expression" || (up.type === "parenthesized_expression" && up.parent?.type !== "if_statement"))) { cond = up; up = up.parent; }
  if (up?.type !== "parenthesized_expression" || up.parent?.type !== "if_statement") return out;
  const body = up.parent.childForFieldName("consequence");
  const stmts = body?.type === "statement_block" ? body.namedChildren.slice(0, 3) : body ? [body] : [];
  for (const s of stmts) {
    if (s.type === "throw_statement" || (s.type === "expression_statement" && /^process\.exit\s*\(/.test(s.text))) { out.use = "exit-loud"; break; }
    if (LEAVES_SILENT.has(s.type)) { out.use = "exit-silent"; break; }
  }
  return out;
}

// 2026-11-04 (a field review: a deploy script written `const env = process.env;
// const need = (name) => env[name]` read nine settings and reported NONE, and an
// empty line reads as "this file reads no configuration"). Two joins, and the
// rest said, never guessed:
//
//   alias   `const env = process.env` (or `const { env } = process`), then
//           `env.X`, `env["X"]`, `const { X } = env`: read as through
//           process.env (`via: "alias"`). Only when the file binds that name
//           ONCE (a rebind or a parameter of the same name means the file does
//           not say which object it is).
//   helper  a function the file defines once whose body indexes the
//           environment by one of its parameters (`(name) => env[name]`,
//           `function need(k) { return process.env[k] }`): a call with a
//           literal argument there reads that name (`via: "helper"`). The
//           helper's own computed index is answered by its callers.
//   computed  a read whose name is decided at run time (`env[key]`, a helper
//           called with a variable): no name, so `envComputed: [{line, form}]`
//           on the IR root, and every reader says how many were not resolved.
//
// Not followed: a helper another module defines (`requireEnv` imported from a
// config file) and an alias handed across a function boundary.

const FN_TYPES = new Set(["function_declaration", "function_expression", "arrow_function", "generator_function_declaration", "method_definition"]);
const isEnvText = (n) => !!n && ENV_OBJECTS.has(text(n).replace(/\s+/g, ""));

/** The scope that owns a binding made at `n`: its nearest enclosing function, or the file. */
function ownerOf(n, root) {
  for (let p = n.parent; p; p = p.parent) if (FN_TYPES.has(p.type)) return p;
  return root;
}
const key = (n) => `${n.startIndex}:${n.endIndex}`;
const contains = (outer, n) => outer.startIndex <= n.startIndex && n.endIndex <= outer.endIndex;

/** name → the scopes that bind it, one entry per binding (declarations, parameters, imports, catch, functions, classes). */
function bindingScopes(root) {
  const by = new Map();
  const bind = (id, owner) => {
    if (id?.type !== "identifier" && id?.type !== "shorthand_property_identifier_pattern") return;
    (by.get(id.text) ?? by.set(id.text, []).get(id.text)).push(owner);
  };
  const pattern = (p, owner) => {
    if (!p) return;
    if (p.type === "identifier" || p.type === "shorthand_property_identifier_pattern") return bind(p, owner);
    if (p.type === "pair_pattern") return pattern(p.childForFieldName("value"), owner);
    if (p.type === "object_assignment_pattern" || p.type === "assignment_pattern") return pattern(p.childForFieldName("left"), owner);
    for (const c of p.namedChildren) if (/pattern|identifier/.test(c.type)) pattern(c, owner);
  };
  const fnOfParam = (n) => { for (let p = n.parent; p; p = p.parent) if (FN_TYPES.has(p.type)) return p; return root; };
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (n.type === "variable_declarator") pattern(n.childForFieldName("name"), ownerOf(n, root));
    else if (n.type === "required_parameter" || n.type === "optional_parameter") pattern(n.childForFieldName("pattern"), fnOfParam(n));
    else if (n.type === "formal_parameters") { for (const c of n.namedChildren) if (c.type === "identifier" || /pattern/.test(c.type)) pattern(c, fnOfParam(n)); }
    else if (n.type === "arrow_function" && n.childForFieldName("parameter")) pattern(n.childForFieldName("parameter"), n);
    else if (n.type === "catch_clause") pattern(n.childForFieldName("parameter"), ownerOf(n, root));
    else if (n.type === "import_specifier") bind(n.childForFieldName("alias") ?? n.childForFieldName("name"), root);
    else if (n.type === "namespace_import" || n.type === "import_clause") { for (const c of n.namedChildren) if (c.type === "identifier") bind(c, root); }
    else if (n.type === "function_declaration" || n.type === "class_declaration" || n.type === "generator_function_declaration") bind(n.childForFieldName("name"), ownerOf(n, root));
    for (let i = n.namedChildCount - 1; i >= 0; i--) stack.push(n.namedChild(i));
  }
  return by;
}

/** The scope a use of `id` resolves to, and how many bindings that scope makes of the name. */
function resolveUse(id, scopes) {
  let best = null;
  for (const s of scopes.get(id.text) ?? []) if (contains(s, id) && (!best || contains(best, s))) best = s;
  if (!best) return null;
  return { scope: best, count: (scopes.get(id.text) ?? []).filter((s) => key(s) === key(best)).length };
}

function paramNames(fn) {
  const single = fn.childForFieldName("parameter");
  if (single?.type === "identifier") return [single.text];
  const params = fn.childForFieldName("parameters");
  return (params?.namedChildren ?? []).map((c) => {
    if (c.type === "identifier") return c.text;
    const p = c.childForFieldName?.("pattern");
    return p?.type === "identifier" ? p.text : null;
  });
}

/** The reads and the computed reads: { reads: [{ name, line, form, via?, helper?, fallback?, use?, default? }], computed: [{ line, form, via?, helper? }] }. */
export function collectEnv(root) {
  const reads = [], computed = [];
  const scopes = bindingScopes(root);
  const add = (name, node, form, shape = {}, extra = {}) => { if (name) reads.push({ name, line: node.startPosition.row + 1, form, ...extra, ...shape }); };

  // aliases: a name its scope binds once, to the environment object
  const aliasScopes = new Set(); // `${name}@${scope key}`
  const walk = (fn) => { const st = [root]; while (st.length) { const n = st.pop(); fn(n); for (let i = n.namedChildCount - 1; i >= 0; i--) st.push(n.namedChild(i)); } };
  walk((n) => {
    if (n.type !== "variable_declarator") return;
    const name = n.childForFieldName("name"), value = n.childForFieldName("value");
    const scope = key(ownerOf(n, root));
    if (name?.type === "identifier" && isEnvText(value)) aliasScopes.add(`${name.text}@${scope}`);
    if (name?.type === "object_pattern" && text(value).trim() === "process") {
      for (const c of name.namedChildren) if (c.type === "shorthand_property_identifier_pattern" && c.text === "env") aliasScopes.add(`env@${scope}`);
    }
  });
  // a name assigned again (`env = loadConfig()`) no longer says which object it holds
  const reassigned = new Set();
  walk((n) => {
    if (n.type !== "assignment_expression" && n.type !== "augmented_assignment_expression") return;
    const left = n.childForFieldName("left");
    const r = left?.type === "identifier" ? resolveUse(left, scopes) : null;
    if (r) reassigned.add(`${left.text}@${key(r.scope)}`);
  });
  /** A use is the alias when the innermost scope binding its name is the
   *  alias's own, binds it once and never assigns it again: a parameter of the
   *  same name in a nearer function, a second binding, or a reassignment means
   *  the file does not say. */
  const isAlias = (n) => {
    if (n?.type !== "identifier") return false;
    const r = resolveUse(n, scopes);
    const k = r ? `${n.text}@${key(r.scope)}` : "";
    return !!r && r.count === 1 && aliasScopes.has(k) && !reassigned.has(k);
  };
  const envish = (n) => isEnvText(n) || isAlias(n);
  const viaOf = (n) => (isEnvText(n) ? {} : { via: "alias" });

  // helpers: a function its scope binds once that indexes the environment by its parameter
  const helpers = new Map(); // `${name}@${scope key}` → { index }
  const absorbed = new Set(); // subscripts a helper's callers answer
  walk((n) => {
    if (!FN_TYPES.has(n.type)) return;
    let nameNode = n.childForFieldName("name");
    if (!nameNode && n.parent?.type === "variable_declarator" && n.parent.childForFieldName("value")?.startIndex === n.startIndex) nameNode = n.parent.childForFieldName("name");
    const name = nameNode?.type === "identifier" ? nameNode.text : null;
    if (!name) return;
    const params = paramNames(n);
    const body = n.childForFieldName("body");
    if (!body) return;
    const st = [body];
    while (st.length) {
      const s = st.pop();
      if (s.type === "subscript_expression" && envish(s.childForFieldName("object"))) {
        const idx = s.childForFieldName("index");
        const i = idx?.type === "identifier" ? params.indexOf(idx.text) : -1;
        if (i >= 0) { helpers.set(`${name}@${key(ownerOf(n.type === "function_declaration" ? n : n.parent, root))}`, { index: i }); absorbed.add(key(s)); }
      }
      if (!FN_TYPES.has(s.type)) for (let k = s.namedChildCount - 1; k >= 0; k--) st.push(s.namedChild(k));
    }
  });
  const helperAt = (id) => {
    if (id?.type !== "identifier") return undefined;
    const r = resolveUse(id, scopes);
    const k = r ? `${id.text}@${key(r.scope)}` : "";
    return r && r.count === 1 && !reassigned.has(k) ? helpers.get(k) : undefined;
  };

  walk((n) => {
    if (n.type === "member_expression") {
      const obj = n.childForFieldName("object");
      const prop = n.childForFieldName("property");
      if (envish(obj) && prop?.type === "property_identifier") add(prop.text, n, "member", readShape(n), viaOf(obj));
    } else if (n.type === "subscript_expression") {
      const obj = n.childForFieldName("object");
      if (!envish(obj)) return;
      const name = stringValue(n.childForFieldName("index"));
      if (name) add(name, n, "index", readShape(n), viaOf(obj));
      else if (!absorbed.has(key(n))) computed.push({ line: n.startPosition.row + 1, form: "index", ...viaOf(obj) });
    } else if (n.type === "variable_declarator") {
      const value = n.childForFieldName("value");
      const name = n.childForFieldName("name");
      if (value && name?.type === "object_pattern" && envish(value)) {
        const via = viaOf(value);
        for (const c of name.namedChildren) {
          if (c.type === "shorthand_property_identifier_pattern") add(c.text, c, "destructure", {}, via);
          else if (c.type === "pair_pattern") add(text(c.childForFieldName("key")).replace(/^["']|["']$/g, ""), c, "destructure", {}, via);
          // `const { X = "d" } = process.env` — a destructuring default
          else if (c.type === "object_assignment_pattern") {
            const right = c.childForFieldName("right");
            const v = isEmptyLiteral(right) ? null : literalValue(right);
            add(text(c.childForFieldName("left")), c, "destructure", { fallback: isEmptyLiteral(right) ? "empty" : "value", ...(v !== null ? { default: v } : {}) }, via);
          }
        }
      }
    } else if (n.type === "call_expression") {
      const fn = n.childForFieldName("function");
      const h = helperAt(fn);
      if (!h) return;
      const arg = (n.childForFieldName("arguments")?.namedChildren ?? [])[h.index];
      const name = arg?.type === "template_string" && !arg.namedChildren.some((c) => c.type === "template_substitution")
        ? arg.text.slice(1, -1) : stringValue(arg);
      const via = { via: "helper", helper: fn.text };
      if (name && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) add(name, n, "call", readShape(n), via);
      else if (arg) computed.push({ line: n.startPosition.row + 1, form: "call", ...via });
    }
  });
  reads.sort((a, b) => a.line - b.line || a.name.localeCompare(b.name));
  computed.sort((a, b) => a.line - b.line);
  return { reads, computed };
}

/** [{ name, line, form, fallback?, use? }] in source order. */
export function collectEnvReads(root) {
  return collectEnv(root).reads;
}
