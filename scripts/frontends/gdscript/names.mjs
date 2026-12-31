// What a piece of GDScript says about names and types, read from the syntax
// alone: which names a file binds and which it leaves to the project or the
// engine, and the type written for a value (types.mjs reads those across
// files). `text(node)` gives a node's source.

import { docFromComments, stripCommentMarkers } from "../doc_comments.mjs";

const LITERAL_TYPE = {
  string: "String", integer: "int", float: "float", true: "bool", false: "bool",
  array: "Array", dictionary: "Dictionary", string_name: "StringName", node_path: "NodePath",
};

/** The name of every local of a function, its lambdas' included. */
function localNames(params, body, text) {
  const out = new Set();
  const visit = (n) => {
    if (!n) return;
    const name = n.childForFieldName(n.type === "for_statement" ? "left" : "name");
    if (n.type === "parameters") for (const p of n.namedChildren) { const id = parameterName(p); if (id) out.add(text(id)); }
    else if (/^(variable|const|for)_statement$/.test(n.type)) { if (name) out.add(text(name)); }
    else if (n.type === "pattern_binding" && n.namedChildren[0]) out.add(text(n.namedChildren[0]));
    for (const c of n.namedChildren) visit(c);
  };
  visit(params);
  visit(body);
  return out;
}

export const parameterName = (p) => (p.type === "identifier" ? p : p.namedChildren.find((c) => c.type === "identifier"));

/** The type a declaration states: written (`x: T`), or by `:=` the type of its
 *  value. "" = not stated. `locals` = the typed locals in scope there. */
export function writtenType(n, text, locals = NONE) {
  const t = n.childForFieldName("type") ?? n.namedChildren.find((c) => c.type === "type" || c.type === "inferred_type");
  if (!t) return "";
  if (t.type !== "inferred_type") return text(t).replace(/\s+/g, " ");
  const type = typeOf(n.childForFieldName("value"), text, locals);
  // `:= T.new()`: the variable's type is T
  return /^=([A-Za-z_][\w.]*)\.new\(\)$/.exec(type)?.[1] ?? type;
}

const NONE = new Map();
const chained = (type) => (type.startsWith("=") ? type : `=(${type})`);
/** A variable's type as an expression may use it: a type, never the exact class. */
export const heldType = (type) => (type.startsWith("=") ? `=(${type})` : type);

/**
 * The type of an expression, spelled for types.mjs: a type name where the
 * source writes one, `=head.member.f()` where it is written somewhere else, ""
 * where it is written nowhere. `upto` stops a chain at that child.
 */
export function typeOf(n, text, locals = NONE, upto = null) {
  if (!n) return "";
  if (LITERAL_TYPE[n.type]) return LITERAL_TYPE[n.type];
  switch (n.type) {
    case "parenthesized_expression": case "await_expression": return typeOf(n.namedChildren[0], text, locals);
    case "identifier": { const name = text(n); return locals.get(name) ?? `=${name}`; }
    case "call": {
      const f = n.namedChildren[0];
      const name = f?.type === "identifier" ? text(f) : "";
      return !name || locals.has(name) || /^(load|preload)$/.test(name) ? "" : `=${name}()`;
    }
    case "subscript": { const of = typeOf(n.namedChildren[0], text, locals); return of && `${chained(of)}[]`; }
    case "binary_operator": return n.children.some((c) => c.type === "as") ? text(n.lastNamedChild) : "";
    case "attribute": {
      const head = typeOf(receiverHead(n), text, locals);
      if (!head) return "";
      let out = chained(head);
      for (const c of n.namedChildren.slice(1, (upto ?? n.namedChildCount - 1) + 1)) {
        if (c.type === "identifier") out += `.${text(c)}`;
        else if (c.type === "attribute_call") out += `.${text(c.namedChildren[0])}()`;
        else if (c.type === "attribute_subscript") out += `.${text(c.namedChildren[0])}[]`;
        else if (c.type !== "comment") return "";
      }
      return out;
    }
    default: return "";
  }
}

/** The text inside a string literal, or null when it is not a plain one. */
export function stringValue(source) {
  const m = /^(?:"([^"\\]*)"|'([^'\\]*)')$/.exec(source.trim());
  return m ? m[1] ?? m[2] : null;
}

/**
 * The function a connect() is handed, spelled as typeOf spells a value:
 * `sig.connect(f)`, `x.f`, `f.bind(…)`, `Callable(x, "f")`, and the older
 * `connect("sig", f)` and `connect("sig", x, "f")`. Undefined when the source
 * names none; a lambda is walked where it is written.
 */
export function connectHandler(args, text, locals) {
  const [first, second, third] = args?.namedChildren ?? [];
  const on = (obj, name) => {
    const [type, fn] = [typeOf(obj, text, locals), name && stringValue(text(name))];
    return type && fn ? `${chained(type)}.${fn}` : undefined;
  };
  if (first?.type === "string" && third?.type === "string") return on(second, third);
  let f = first?.type === "string" ? second : first;
  let upto = f?.type === "attribute" ? f.namedChildCount - 1 : 0;
  if (upto && f.lastNamedChild.type === "attribute_call" && /^(un)?bind$/.test(text(f.lastNamedChild.namedChildren[0]))) {
    if (--upto === 0) f = f.namedChildren[0];
  }
  if (f?.type === "call" && text(f.namedChildren[0]) === "Callable") return on(...f.childForFieldName("arguments").namedChildren);
  // a local that holds a Callable does not say which function it is
  if (f?.type === "identifier") return locals.has(text(f)) ? undefined : `=${text(f)}`;
  return upto && f.namedChild(upto).type === "identifier" ? typeOf(f, text, locals, upto) || undefined : undefined;
}

/** A function that awaits is a coroutine (a lambda's await is the lambda's). */
export function awaits(n) {
  return (n?.namedChildren ?? []).some((c) => c.type === "await_expression" || (c.type !== "lambda" && awaits(c)));
}

/** The script's `##` block sits BELOW class_name / extends, not above it. */
export function scriptDoc(at, kids, source) {
  const above = at ? docFromComments(at, source) : null;
  if (above) return above;
  const doc = [];
  for (const c of at ? kids.slice(kids.findIndex((k) => k.id === at.id) + 1) : kids) {
    if (c.type === "extends_statement" || c.type === "class_name_statement" || c.type === "annotation") { if (doc.length) break; continue; }
    const line = source.slice(c.startIndex, c.endIndex);
    if (c.type !== "comment" || !line.startsWith("##")) break;
    doc.push(line);
  }
  return stripCommentMarkers(doc);
}

/** What a chain's first `.` applies to. The grammar reads `not a.f()` and
 *  `x == a.f()` as `(not a).f()`; the call is on the last operand. */
export function receiverHead(chain) {
  let n = chain.namedChildren[0];
  while (/^(unary|binary)_operator$/.test(n?.type) && !n.children.some((c) => c.type === "as")) n = n.lastNamedChild;
  return n;
}

/** What `for x in <list>` gives x. */
export function iteratedType(list, text, locals) {
  const of = typeOf(list, text, locals);
  return of && `${chained(of)}{}`;
}

/** Names the file uses and does not declare as a member → the line of the
 *  first use. A local hides one inside the function that declares it. */
export function globalNames(root, text) {
  const own = new Set();
  for (const c of root.namedChildren) {
    const name = c.childForFieldName("name");
    if (name && c.type !== "class_name_statement") own.add(text(name));
  }
  const out = new Map();
  const NOT_A_HEAD = new Set(["attribute_call", "attribute_subscript", "annotation", "call"]);
  const visit = (n, hidden) => {
    if (n.type === "function_definition" || n.type === "constructor_definition") {
      hidden = localNames(n.childForFieldName("parameters"), n.childForFieldName("body"), text);
    }
    for (let i = 0; i < n.namedChildCount; i++) {
      const c = n.namedChild(i);
      if (c.type !== "identifier") { visit(c, hidden); continue; }
      const name = text(c);
      if ((n.type === "attribute" && i > 0) || NOT_A_HEAD.has(n.type) || own.has(name) || hidden?.has(name)) continue;
      if ((/^[A-Z]/.test(name) || n.type === "attribute") && !out.has(name)) out.set(name, c.startPosition.row + 1);
    }
  };
  visit(root, null);
  return out;
}
