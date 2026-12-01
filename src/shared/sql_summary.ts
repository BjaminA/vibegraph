// WHAT A STATEMENT DOES, IN ONE LINE (2026-11-01, M-SQL.5), from the SQL
// reader's facts on a node (`sql.statements`, scripts/frontends/sql/
// read_sql.mjs): the thread contract's boundary line and the tooltip say it
// the same way. Webview-safe.
//
//   write orders (customer_id, total) · 2 placeholders
//   delete sessions · read sessions (user_id) · interpolated: user_id (value)

export interface SqlTableFact { table: string; columns?: string[] }
export interface SqlStatementFact {
  verb: string;
  op?: string | null;
  writes: SqlTableFact[];
  reads: SqlTableFact[];
  placeholders?: { style: string; count: number };
  holes?: Array<{ expr: string; at: string }>;
  read?: string;
}
export interface SqlFacts { text?: string; form?: string; on?: string; statements?: SqlStatementFact[]; unread?: string }

const MAX_COLUMNS = 6;
const MAX_STATEMENTS = 3;

export function tableList(xs: SqlTableFact[]): string {
  return xs.map((t) => (t.columns?.length
    ? `${t.table} (${t.columns.slice(0, MAX_COLUMNS).join(", ")}${t.columns.length > MAX_COLUMNS ? ", …" : ""})`
    : t.table)).join(", ");
}

export function statementSummary(s: SqlStatementFact): string {
  const parts: string[] = [];
  if (s.writes.length) parts.push(`${s.op === "delete" ? "delete" : "write"} ${tableList(s.writes)}`);
  if (s.reads.length) parts.push(`read ${tableList(s.reads)}`);
  if (!parts.length) parts.push(s.verb);
  if (s.placeholders) parts.push(`${s.placeholders.count} placeholder${s.placeholders.count === 1 ? "" : "s"}`);
  if (s.holes?.length) parts.push(`interpolated: ${s.holes.map((h) => `${h.expr} (${h.at})`).join(", ")}`);
  if (s.read === "text") parts.push("read from its text (the grammar could not parse it)");
  return parts.join(" · ");
}

/** The node's statements in one line, or null when it holds none read. */
export function sqlSummary(sql: SqlFacts | null | undefined): string | null {
  const st = sql?.statements;
  if (!st?.length) return null;
  const shown = st.slice(0, MAX_STATEMENTS).map(statementSummary).join("; ");
  return st.length > MAX_STATEMENTS ? `${shown}; +${st.length - MAX_STATEMENTS} more statements` : shown;
}
