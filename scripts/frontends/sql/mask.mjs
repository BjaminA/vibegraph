// SQL TEXT MADE READABLE (2026-11-01, M-SQL). The grammar reads one
// dialect-neutral SQL. What it has no rule for is blanked at the SAME LENGTH
// before parsing (the embedded_shell.mjs precedent), so every position still
// points into the text, and what a blanked span said is kept as an EVENT at
// its position (a .sql file holds many statements; each event belongs to the
// statement whose span holds it):
//
//   host holes     a value the host language puts in the text at run time
//                  (an f-string's `{uid}`, a template's `${id}`, a `%s` the
//                  `%` operator fills): an identifier of the same length, so
//                  the reader can say where it landed; a tagged template's
//                  hole is a bound parameter and becomes `?`
//   placeholders   `%s`, `%(name)s`, `:name`, `@name`, `$name` (the grammar
//                  knows only `$1` and `?`): `?`
//   dialect        ON CONFLICT's target list, LIMIT/OFFSET with a parameter,
//                  FOR UPDATE … SKIP LOCKED, INSERT OR REPLACE, a named
//                  CONSTRAINT, AUTOINCREMENT, WITHOUT ROWID, DROP MATERIALIZED
//                  VIEW, DELETE … USING, psql `\` meta-commands (an `\i`
//                  include is kept as an event), Jinja, a COPY's data rows,
//                  transaction control (BEGIN; COMMIT;) and DO blocks
//
// Rules match on `protect(text)` (quoted strings and comments blanked), never
// inside a string literal.

const blank = (s) => s.replace(/[^\n]/g, " ");
const sameLength = (len, head) => (head + " ".repeat(len)).slice(0, len);
const ident = (len) => ("x" + "_".repeat(len)).slice(0, Math.max(1, len));

/** The text with string contents, dollar-quoted bodies and comments blanked. */
export function protect(text) {
  return text.replace(/'(?:[^']|'')*'|\$([A-Za-z_]\w*)?\$[\s\S]*?\$\1\$|--[^\n]*|\/\*[\s\S]*?\*\//g, (m) =>
    m[0] === "'" ? `'${"_".repeat(Math.max(0, m.length - 2))}'` : m[0] === "$" ? m.replace(/[^\n$]/g, "_") : blank(m));
}

/** Apply one rule: each match (on the protected text) is replaced at the same
 *  length; `seen(raw, match)` records what it said. */
function rule(state, re, rep, seen) {
  const p = protect(state.text);
  for (const m of p.matchAll(re)) {
    const raw = state.text.slice(m.index, m.index + m[0].length);
    seen?.(raw, m);
    state.text = state.text.slice(0, m.index) + rep(raw) + state.text.slice(m.index + m[0].length);
  }
}

const cols = (s) => s.split(",").map((c) => c.trim().replace(/"/g, "").toLowerCase()).filter(Boolean);

/** `holes`: [{start, end, expr, param?}] offsets into `text`. Returns the
 *  masked text and the events: {at, kind: placeholder (style, name?) |
 *  conflict (columns) | using (tables) | locks | insert-or (value) |
 *  materialized | dialect (value) | include (path) | transaction (value) |
 *  do | copy-data}. */
export function maskSql(text, holes = []) {
  const state = { text };
  const events = [];
  const ev = (at, kind, extra = {}) => events.push({ at, kind, ...extra });
  // the placeholders the grammar knows, counted before anything becomes `?`;
  // where `$1` is used, a `?` is jsonb's key operator, not a placeholder
  const p0 = protect(text);
  const dollar = [...p0.matchAll(/\$(\d+)/g)];
  for (const m of dollar) ev(m.index, "placeholder", { style: "$n", name: m[1] });
  // SQLite numbers its `?` too (`?1`, `?2`), counted like `$1`
  if (!dollar.length) for (const m of p0.matchAll(/\?(\d*)(?![|&-])/g)) ev(m.index, "placeholder", m[1] ? { style: "?n", name: m[1] } : { style: "?" });
  for (const h of holes) {
    if (!(h.start >= 0 && h.end <= text.length && h.end > h.start)) continue;
    if (h.param) ev(h.start, "placeholder", { style: "bound" });
    // `clause`: the reader found the code fills it with SQL of its own, so it is read as absent
    const fill = h.param ? sameLength(h.end - h.start, "?") : h.clause ? blank(text.slice(h.start, h.end)) : ident(h.end - h.start);
    state.text = state.text.slice(0, h.start) + fill + state.text.slice(h.end);
  }
  // a COPY … FROM stdin's data rows, up to psql's `\.`: data, not SQL
  rule(state, /(?<=\bfrom\s+stdin\b[^;]*;[^\n]*\n)[\s\S]*?^\\\.[ \t]*$/gim, blank, (r, m) => ev(m.index, "copy-data"));
  // psql meta-commands (an include is kept) and Jinja: not SQL at all
  rule(state, /^[ \t]*\\[^\n]*/gm, blank, (r, m) => {
    const inc = /^[ \t]*\\(?:i|ir|include|include_relative)\s+(\S+)/.exec(r);
    const at = m.index + r.length - r.trimStart().length;
    ev(at, inc ? "include" : "dialect", inc ? { path: inc[1].replace(/^['"]|['"]$/g, ""), end: m.index + r.length } : { value: "psql" });
  });
  // transaction control and anonymous DO blocks: said as events, not parsed
  // (the grammar opens a block at `BEGIN;` that swallows what follows)
  // (a bare `END;` may close a CASE, so only `END TRANSACTION|WORK` counts)
  rule(state, /^[ \t]*(begin|start\s+transaction|commit|rollback|end(?=\s+(?:transaction|work)))(?:\s+(?:transaction|work))?\s*;/gim, blank, (r, m) => ev(m.index + r.length - r.trimStart().length, "transaction", { value: m[1].toLowerCase().replace(/\s+/g, " "), end: m.index + r.length }));
  rule(state, /\bdo\s+\$(\w*)\$[\s\S]*?\$\1\$\s*(?:language\s+\w+\s*)?;?/gi, blank, (r, m) => ev(m.index, "do", { end: m.index + r.length }));
  rule(state, /\{\{[\s\S]*?\}\}/g, (r) => ident(r.length), (r, m) => ev(m.index, "dialect", { value: "jinja" }));
  rule(state, /\{%[\s\S]*?%\}/g, blank, (r, m) => ev(m.index, "dialect", { value: "jinja" }));
  // a Python format field in a plain string (`LIMIT {n}`), filled by
  // `.format()` later, as Jinja is: SQL has no bare braces
  rule(state, /\{(?:[A-Za-z_]\w*|\d*)(?:![rsa])?\}/g, (r) => ident(r.length), (r, m) => ev(m.index, "dialect", { value: "str.format" }));
  // placeholders the grammar has no token for
  rule(state, /\?\d+/g, (r) => sameLength(r.length, "?"));
  const place = (style) => (r, m) => ev(m.index, "placeholder", { style, ...(m[1] ? { name: m[1] } : {}) });
  rule(state, /%\(([A-Za-z_]\w*)\)s/g, (r) => sameLength(r.length, "?"), place("%(name)s"));
  rule(state, /%s/g, (r) => sameLength(r.length, "?"), place("%s"));
  rule(state, /(?<![:\w]):([A-Za-z_]\w*)/g, (r) => sameLength(r.length, "?"), place(":name"));
  rule(state, /(?<![\w@])@([A-Za-z_]\w*)/g, (r) => sameLength(r.length, "?"), place("@name"));
  rule(state, /\$([A-Za-z_]\w*)(?![\w$])/g, (r) => sameLength(r.length, "?"), place("$name"));
  // dialect clauses the grammar lacks
  rule(state, /(?<=\bon\s+conflict\s*)\(([^()]*)\)/gi, blank, (r, m) => ev(m.index, "conflict", { columns: cols(m[1]) }));
  rule(state, /(?<=\bon\s+conflict\s+)on\s+constraint\s+[\w"]+/gi, blank, (r, m) => ev(m.index, "conflict", { columns: [] }));
  // a parameter, or a value the host fills, as a row count (the grammar takes a number there)
  rule(state, /(?<=\b(?:limit|offset)\s+)(\$\d+|\?|x_*(?![\w$]))/gi, (r) => sameLength(r.length, "0"));
  rule(state, /\bfor\s+(?:no\s+key\s+update|key\s+share|update|share)(?:\s+of\s+[\w.,\s"]+?)?(?:\s+(?:nowait|skip\s+locked))?(?=\s*(?:;|$|\)))/gi, blank, (r, m) => ev(m.index, "locks"));
  rule(state, /(?<=\binsert\s+)or\s+(replace|ignore|abort|fail|rollback)\b/gi, blank, (r, m) => ev(m.index, "insert-or", { value: m[1].toLowerCase() }));
  rule(state, /\bconstraint\s+[\w"]+\s+(?=(?:primary|foreign|unique|check)\b)/gi, blank);
  rule(state, /\bautoincrement\b/gi, blank, (r, m) => ev(m.index, "dialect", { value: "sqlite" }));
  rule(state, /\bwithout\s+rowid\b/gi, blank, (r, m) => ev(m.index, "dialect", { value: "sqlite" }));
  rule(state, /(?<=\bdrop\s+)materialized\s+(?=view\b)/gi, blank, (r, m) => ev(m.index, "materialized"));
  rule(state, /(?<=\bdelete\s+from\s+[\w."]+(?:\s+(?:as\s+)?\w+)?\s+)using\s+([^;]*?)(?=\bwhere\b)/gi, blank, (r, m) => ev(m.index, "using", {
    tables: cols(m[1]).map((t) => { const [table, a, b] = t.split(/\s+/); return { table, alias: (a === "as" ? b : a) ?? null }; }),
  }));
  return { masked: state.text, events };
}
