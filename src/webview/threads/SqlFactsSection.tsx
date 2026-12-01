// M-SQL.5 (2026-11-01) — what a database call's SQL does, in the tooltip, from
// the SQL reader's facts on its IR node (scripts/frontends/sql/read_sql.mjs):
// each statement's verb, the tables it writes and reads with their columns,
// its joins and filters, its placeholders, and every place the host splices a
// value in at run time (said in the warning colour: that is where untrusted
// input would land). Then the SQL whole, as the program holds it. It replaces
// the external-call body for these calls, whose "isn't a module available in
// the analysis environment" was the Python resolver talking about SQL.

import React from "react";
import { Database } from "lucide-react";
import { tableList, type SqlFacts, type SqlStatementFact } from "../../shared/sql_summary";

const row: React.CSSProperties = { fontSize: 12, lineHeight: 1.5, color: "var(--text-secondary)" };
const label: React.CSSProperties = { color: "var(--text-muted)", marginRight: 8 };

const PLACEHOLDER_STYLE: Record<string, string> = {
  $n: "$1", "?": "?", "?n": "?1", "%s": "%s", "%(name)s": "%(name)s", ":name": ":name", "@name": "@name", $name: "$name", bound: "bound by the tag",
};

function Statement({ s }: { s: SqlStatementFact & { joins?: Array<{ left: string; right: string }>; filters?: string[]; returning?: string[]; partial?: number } }) {
  return (
    <div data-sql-statement={s.verb} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-primary)", textTransform: "uppercase" }}>{s.verb}</div>
      {s.writes.length > 0 && (
        <div style={row} data-sql-writes>
          <span style={label}>{s.op === "delete" ? "deletes from" : "writes"}</span>
          <span style={{ color: "var(--accent-io-write)" }}>{tableList(s.writes)}</span>
        </div>
      )}
      {s.reads.length > 0 && (
        <div style={row} data-sql-reads>
          <span style={label}>reads</span>
          <span style={{ color: "var(--accent-io)" }}>{tableList(s.reads)}</span>
        </div>
      )}
      {(s.joins ?? []).length > 0 && (
        <div style={row}><span style={label}>joins</span>{s.joins!.map((j) => `${j.left} = ${j.right}`).join("; ")}</div>
      )}
      {(s.filters ?? []).length > 0 && (
        <div style={row}><span style={label}>filters on</span>{s.filters!.join(", ")}</div>
      )}
      {(s.returning ?? []).length > 0 && (
        <div style={row}><span style={label}>returns</span>{s.returning!.join(", ")}</div>
      )}
      {s.placeholders && (
        <div style={row} data-sql-placeholders={s.placeholders.count}>
          <span style={label}>bound</span>
          {s.placeholders.count} placeholder{s.placeholders.count === 1 ? "" : "s"} ({PLACEHOLDER_STYLE[s.placeholders.style] ?? s.placeholders.style})
        </div>
      )}
      {(s.holes ?? []).map((h) => (
        <div key={`${h.expr}|${h.at}`} style={{ ...row, color: "var(--accent-warning)" }} data-sql-hole={h.at}>
          {h.at === "table" ? "a table named at run time: " : h.at === "clause" ? "SQL the code builds at run time: " : "spliced in at run time: "}
          <span style={{ fontFamily: "var(--font-mono)" }}>{h.expr}</span>
        </div>
      ))}
      {s.read === "text" && (
        <div style={{ ...row, color: "var(--text-muted)" }}>read from its text: the grammar could not parse this statement</div>
      )}
      {!s.read && (s.partial ?? 0) > 0 && (
        <div style={{ ...row, color: "var(--text-muted)" }}>partly read: the grammar could not parse {s.partial} part{s.partial === 1 ? "" : "s"} of it</div>
      )}
    </div>
  );
}

/** `inset`: drawn inside a body that has its own padding (a dynamic call's). */
export function SqlFactsSection({ facts, inset = false }: { facts: SqlFacts; inset?: boolean }) {
  const statements = facts.statements ?? [];
  return (
    <div data-sql-facts style={{ display: "flex", flexDirection: "column", gap: 12, padding: inset ? 0 : "12px 16px", overflowY: inset ? "visible" : "auto", maxHeight: inset ? undefined : "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-muted)" }}>
        <Database size={16} strokeWidth={1.5} />
        <span>
          SQL{statements.length > 1 ? `, ${statements.length} statements` : ""}{facts.on ? `, held by ${facts.on}` : ""}
        </span>
      </div>
      {statements.map((s, i) => <Statement key={i} s={s as never} />)}
      {facts.text && (
        <pre className="vg-code-wrap" data-sql-text style={{
          margin: 0, fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.5,
          color: "var(--text-secondary)", whiteSpace: "pre-wrap",
        }}>{facts.text.trim()}</pre>
      )}
    </div>
  );
}
