// TABLES FROM THE TEXT (2026-10-28, moved here from src/server/sql_zones.ts on
// 2026-11-01 so the reader and the zones share it). The regex reading of a
// statement: a write for INSERT INTO / UPDATE / DELETE FROM / MERGE INTO /
// COPY … FROM and the DDL verbs, a read for FROM / JOIN (and COPY … TO). A
// name a WITH clause defines is not a table. The SQL reader (read_sql.mjs)
// parses instead; it falls back to this only for a statement the grammar
// cannot read at all, and says so (`read: "text"`).

export const STATEMENT_START = /^\s*(\(\s*)?(select|with|insert|update|delete|merge|upsert|replace|copy|create|alter|drop|truncate)\b/i;
// a whole name only: never a prefix a lookahead backtracked to (`md.compan`)
const NAME = String.raw`"?[A-Za-z_][\w$]*"?(?:\."?[A-Za-z_][\w$]*"?)?(?![\w$."])`;
// `on conflict … do update set` names no table
const WRITE_CLAUSE = new RegExp(String.raw`\b(insert\s+into|(?<!\bdo\s+)update|delete\s+from|merge\s+into|truncate(?:\s+table)?|(?:create|alter|drop)\s+(?:table|index\s+\S+\s+on|materialized\s+view|view)(?:\s+if\s+(?:not\s+)?exists)?|copy)\s+(${NAME})`, "gi");
// `from unnest(…)` is a function, not a table
const READ_CLAUSE = new RegExp(String.raw`\b(from|join)\s+(${NAME})(?!\s*\()`, "gi");

export const normTable = (t) => t.replace(/"/g, "").toLowerCase();

/** The tables one statement writes and reads, read from its text. */
export function tablesOf(sqlText) {
  const sql = sqlText.replace(/--[^\n]*/g, " ").replace(/\$\{[^}]*\}/g, "x").replace(/\s+/g, " ");
  const m = STATEMENT_START.exec(sql);
  if (!m) return null;
  const ctes = new Set();
  for (const c of sql.matchAll(/(?:\bwith\s+(?:recursive\s+)?|,\s*)([A-Za-z_]\w*)\s+as\s*\(/gi)) ctes.add(c[1].toLowerCase());
  const writes = new Set(), reads = new Set();
  for (const w of sql.matchAll(WRITE_CLAUSE)) {
    const t = normTable(w[2]);
    if (/^copy$/i.test(w[1]) && !/\bfrom\s+(stdin|'|")/i.test(sql.slice(w.index ?? 0))) { if (!ctes.has(t)) reads.add(t); continue; }
    if (!ctes.has(t)) writes.add(t);
  }
  for (const r of sql.matchAll(READ_CLAUSE)) {
    const t = normTable(r[2]);
    // `delete from x` is a write, said above; `copy x from stdin` names no table
    if (ctes.has(t) || writes.has(t) || /^(stdin|stdout|unnest|generate_series|lateral|select)$/.test(t)) continue;
    reads.add(t);
  }
  if (!writes.size && !reads.size) return null;
  return { writes: [...writes], reads: [...reads], verb: m[2].toLowerCase() };
}
