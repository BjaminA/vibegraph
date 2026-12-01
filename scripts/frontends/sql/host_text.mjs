// SQL TEXT A HOST HANDS ON (2026-11-01, M-SQL.4). The tree-sitter host
// frontends (TypeScript, bash, Rust, C++) ask this module whether a call's
// argument, a bound value or a returned value is SQL text and, if it is, keep
// it WHOLE (the IR cuts an argument at 80 characters) as
// `sql: { arg?, text, form, holes }`. The text is the string as the program
// holds it: escapes resolved, and every place the host fills at run time a
// hole ({start, end, expr}) spelled as the source spells it, so the reader can
// say where each landed. A tagged template's holes are bound parameters
// (`param: true`), never text. Whether it is SQL is the pre-gate here and the
// reader's parse after (stamp.mjs).

import { looksLikeSql, isSqlRunner } from "./gate.mjs";

const MAX_TEXT = 20_000;
const QUOTED = new Set(["string", "string_literal", "raw_string", "raw_string_literal", "template_string", "interpreted_string_literal"]);
const HOLES = new Set(["template_substitution", "simple_expansion", "expansion", "command_substitution", "arithmetic_expansion"]);
const UNESCAPE = { n: "\n", t: "\t", r: "\r", 0: "\0", "\\": "\\", "'": "'", '"': '"', "`": "`", $: "$" };
/** a database's command line: its SQL is its argument */
export const SQL_CLI = /(^|\/)(psql|mysql|mariadb|sqlite3|duckdb|sqlcmd|clickhouse-client|cockroach|snowsql)$/;

/** The span inside a quoted node's delimiters. */
function innerOf(node) {
  const t = node.text;
  const raw = /^[uUL8]*R"([^(\s]*)\(/.exec(t); // C++ R"x(…)x"
  if (raw) return [node.startIndex + raw[0].length, node.endIndex - raw[1].length - 2];
  const hashes = /^r(#*)"/.exec(t); // Rust r#"…"#
  if (hashes) return [node.startIndex + hashes[0].length, node.endIndex - hashes[1].length - 1];
  const open = t.search(/["'`]/); // a prefix (L"…", u8"…") then the quote
  return open < 0 ? null : [node.startIndex + open + 1, node.endIndex - 1];
}

/** Append one quoted node to `out`. */
function quoted(node, source, out) {
  const inner = innerOf(node);
  if (!inner) return false;
  const rawish = node.type === "raw_string" || node.type === "raw_string_literal";
  let cursor = inner[0];
  const kids = node.namedChildren.filter((c) => c && c.startIndex >= inner[0] && c.endIndex <= inner[1]).sort((a, b) => a.startIndex - b.startIndex);
  for (const c of kids) {
    if (HOLES.has(c.type)) {
      out.text += source.slice(cursor, c.startIndex);
      const start = out.text.length;
      out.text += c.text;
      out.holes.push({ start, end: out.text.length, expr: c.text.replace(/^\$\{|^\$\(|^\$|[})]$/g, "").trim() });
      cursor = c.endIndex;
    } else if (c.type === "escape_sequence" && !rawish) {
      out.text += source.slice(cursor, c.startIndex) + (UNESCAPE[c.text[1]] ?? c.text.slice(1));
      cursor = c.endIndex;
    }
  }
  out.text += source.slice(cursor, inner[1]);
  return true;
}

/** Append a value to `out`: a quoted string, adjacent strings, or a `+` chain
 *  whose other operands become holes. False when it holds no string at all. */
function pieces(node, source, out) {
  if (!node) return false;
  if (QUOTED.has(node.type)) return quoted(node, source, out);
  if (node.type === "parenthesized_expression") return pieces(node.namedChildren[0], source, out);
  const concat = node.type === "concatenated_string" || node.type === "concatenation";
  const plus = node.type === "binary_expression" && node.childForFieldName("operator")?.type === "+";
  if (!concat && !plus) return false;
  const parts = concat ? node.namedChildren.filter(Boolean) : [node.childForFieldName("left"), node.childForFieldName("right")];
  const before = { text: out.text.length, holes: out.holes.length };
  let any = false;
  for (const p of parts) any = pieces(p, source, out) || hole(p, out) || any;
  if (!any) { out.text = out.text.slice(0, before.text); out.holes.length = before.holes; return false; }
  // C++ adjacent literals ("a" "b") are one literal; anything joined at run time is a concatenation
  if (plus || out.holes.length > before.holes) out.form = "concat";
  return true;
}

/** A non-string operand of a concatenation: a hole, spelled `${expr}` (a
 *  shell expansion keeps its own spelling, `$X` / `$(cmd)`). */
function hole(node, out) {
  if (!node) return false;
  const spelled = HOLES.has(node.type);
  const expr = spelled ? node.text.replace(/^\$\{|^\$\(|^\$|[})]$/g, "").trim() : node.text.replace(/\s+/g, " ");
  const start = out.text.length;
  out.text += spelled ? node.text : `\${${expr}}`;
  out.holes.push({ start, end: out.text.length, expr });
  return false;
}

/** A value node as SQL text, or null when it is not string-shaped. */
export function hostText(node, source) {
  const out = { text: "", holes: [], form: null };
  if (!pieces(node, source, out)) return null;
  if (out.text.length > MAX_TEXT) return null;
  // a string the host fills at run time (`${id}`, "$JOB_ID") is a template
  out.form ??= out.holes.length ? "template" : "literal";
  return out;
}

/** sqlx's `query!("…")` family: a macro's arguments are tokens, so the SQL is
 *  read from its string tokens. */
const QUERY_MACRO = /(^|::)query(_as|_scalar|_unchecked|_as_unchecked|_file)?!?$/;
export function macroSql(macroNode, name, source) {
  if (!QUERY_MACRO.test(name)) return null;
  const tokens = macroNode.namedChildren.find((x) => x?.type === "token_tree");
  return tokens ? argsSql(tokens.namedChildren.filter(Boolean), source, { runner: true }) : null;
}

/** The call a method chain is made on: `db.prepare("…").all(id)` is `all` on
 *  the result of `prepare("…")`, which holds the SQL. */
function receiverCall(callNode) {
  const fn = callNode.childForFieldName("function");
  const obj = fn && (fn.childForFieldName("object") ?? fn.childForFieldName("value") ?? fn.childForFieldName("argument"));
  return obj && (obj.type === "call_expression" || obj.type === "macro_invocation") ? obj : null;
}

const shaped = (t) => ({ text: t.text, form: t.form, ...(t.holes.length ? { holes: t.holes } : {}) });

/** The SQL a call is handed: a tagged template (`sql\`…\``, its holes bound
 *  parameters), else the first of its first two arguments that passes the
 *  pre-gate (a runner's name lowers the bar: `db.query("SELECT 1")`). */
export function callSql(callNode, callee, source, argsField = "arguments") {
  const args = callNode.childForFieldName(argsField);
  if (!args) return null;
  if (args.type === "template_string") {
    const t = hostText(args, source);
    if (!t || !looksLikeSql(t.text, { runner: isSqlRunner(callee) || /sql$/i.test(callee) })) return null;
    return { arg: 0, text: t.text, form: "tagged", ...(t.holes.length ? { holes: t.holes.map((h) => ({ ...h, param: true })) } : {}) };
  }
  const runner = isSqlRunner(callee) || SQL_CLI.test(callee);
  for (const [i, a] of args.namedChildren.filter(Boolean).slice(0, 2).entries()) {
    const t = hostText(a, source);
    if (t && looksLikeSql(t.text, { runner })) return { arg: i, ...shaped(t) };
  }
  // ...or down the chain it is called on (`db.prepare("…").all(id)`,
  // `sqlx::query!("…").fetch_one(pool)`): `on` names the call that holds it
  const inner = receiverCall(callNode);
  if (!inner) return null;
  const name = (inner.childForFieldName("function") ?? inner.childForFieldName("macro") ?? inner.namedChildren[0])?.text ?? "";
  const got = inner.type === "macro_invocation" ? macroSql(inner, `${name.replace(/!$/, "")}!`, source) : callSql(inner, name, source, argsField);
  return got ? { ...got, on: got.on ?? name } : null;
}

/** The SQL a name is bound to or a function returns (no runner to lower the
 *  bar: it needs a structural keyword). */
export function valueSql(valueNode, source) {
  const t = valueNode ? hostText(valueNode, source) : null;
  return t && looksLikeSql(t.text) ? shaped(t) : null;
}

/** A here-document's body as SQL (`psql "$DB" <<SQL … SQL`): its expansions
 *  are holes (a quoted delimiter expands none, and the grammar parses none). */
export function heredocSql(bodyNode, source) {
  if (!bodyNode) return null;
  const out = { text: "", holes: [], form: null };
  let cursor = bodyNode.startIndex;
  for (const c of bodyNode.namedChildren.filter((x) => x && HOLES.has(x.type)).sort((a, b) => a.startIndex - b.startIndex)) {
    out.text += source.slice(cursor, c.startIndex);
    const start = out.text.length;
    out.text += c.text;
    out.holes.push({ start, end: out.text.length, expr: c.text.replace(/^\$\{|^\$\(|^\$|[})]$/g, "").trim() });
    cursor = c.endIndex;
  }
  out.text += source.slice(cursor, bodyNode.endIndex); // `heredoc_end` is a node of its own
  if (out.text.length > MAX_TEXT || !looksLikeSql(out.text, { runner: true })) return null;
  return { text: out.text, form: out.holes.length ? "template" : "literal", ...(out.holes.length ? { holes: out.holes } : {}) };
}

/** The SQL among a list of argument nodes (a shell command's words, a
 *  macro's tokens): the first that passes the pre-gate. */
export function argsSql(argNodes, source, { runner = false } = {}) {
  for (const [i, a] of argNodes.entries()) {
    const t = hostText(a, source);
    if (t && looksLikeSql(t.text, { runner })) return { arg: i, ...shaped(t) };
  }
  return null;
}
