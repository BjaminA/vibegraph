// `data-zones [<root>] [--json]` (2026-10-28): the zones the code reads and
// writes: file families under a cache root (src/server/file_zones.ts) and SQL
// tables (src/server/sql_zones.ts), each with its writers, readers and the
// shapes they write or expect, and what that makes checkable
// (src/server/zone_checks.ts). Zero tokens. Exit 1 on a high finding (writers
// that disagree on a zone's shape, or a reader expecting a shape a writer does
// not produce), else 0.
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { dataZonesWithPlacement } from "../../src/server/data_zones.ts";

export const DATA_ZONES_USAGE = `data-zones [<root>] [--json]   the zones the code reads and writes: file families under a cache root and SQL
                                  tables, with their writers, readers and the shapes each writes or expects;
                                  more than one writing process, writers that disagree on a shape, a reader
                                  expecting a shape no writer produces (zero tokens; exit 1 on a high one)`;

const shapeWords = { array: "an array", object: "an object", text: "text", either: "either (it checks which)" };

export function formatDataZonesMd(z) {
  const op = (o) => `${o.fn} (\`${o.file}:${o.line}\`)${o.via ? ` through ${o.via}` : ""}`;
  return [
    "# Data zones (derived: a place to look, not a verdict)",
    "",
    `${z.files.length} file famil${z.files.length === 1 ? "y" : "ies"} under a cache root, ${z.tables.length} SQL table(s); ${z.findings.length} finding(s).`,
    "",
    "What this cannot see:",
    ...z.limits.map((l) => `- ${l}`),
    "",
    `## Findings (${z.findings.length})`,
    "",
    ...(z.findings.length ? z.findings.flatMap((f) => [`- [${f.severity}] ${f.title}`, ...f.evidence.map((e) => `  - ${e}`)]) : ["None matched."]),
    "",
    `## File families (${z.files.length})`,
    "",
    ...(z.files.length ? z.files.flatMap((f) => [
      `### \`${f.family}\`${f.state ? ` (${f.state})` : ""}`, "",
      ...f.writers.map((w) => `- writes: ${op(w)}${w.shape ? `, ${shapeWords[w.shape]} (${w.shapeWhy})` : ", shape not known"}`),
      ...(f.possibleWriters ?? []).map((w) => `- may write (its file name is decided at run time): ${op(w)}, as \`${w.family}\``),
      ...f.readers.map((r) => `- reads: ${op(r)}${r.expects ? `, as ${shapeWords[r.expects]} (${r.expectsWhy})` : ""}`),
      ...((f.fixtures ?? []).length ? [`- test fixtures (not writers or readers): ${[...new Set(f.fixtures.map((x) => `\`${x.file}:${x.line}\``))].slice(0, 4).join(", ")}`] : []),
      ...(f.state && f.state !== "seen" ? [`- ${f.state}: ${f.why}`] : []),
      "",
    ]) : ["None found.", ""]),
    `## SQL tables (${z.tables.length})`,
    "",
    ...(z.tables.length ? z.tables.map((t) => `- \`${t.table}\`: ${tableLine(t, op)}`) : ["None found."]),
    "",
    ...(z.schema ? schemaLines(z.schema) : []),
  ].join("\n");
}

/** M-SQL (2026-11-01): the schema the project's DDL defines */
function schemaLines(s) {
  const col = (c) => [c.name, c.type, c.pk ? "key" : null, c.notNull ? "not null" : null, c.unique ? "unique" : null, c.references ? `→ ${c.references.table}${c.references.column ? `.${c.references.column}` : ""}` : null].filter(Boolean).join(" ");
  return [
    `## SQL schema (${s.tables.length} table(s), ${s.views.length} view(s), from ${s.sequences.map((x) => `\`${x}\``).join(", ") || "code"})`,
    "",
    ...s.tables.map((t) => `- \`${t.name}\`${t.database ? ` in ${t.database}` : ""} (\`${t.at}\`${t.from === "code" ? ", created by the code" : ""}${t.altered.length ? `, altered ${t.altered.length}×` : ""}): ${t.columns.map(col).join("; ") || "no columns read"}${t.foreignKeys.length ? `; references ${t.foreignKeys.map((f) => `${f.columns.join(", ")} → ${f.table}`).join("; ")}` : ""}${t.indexes.length ? `; ${t.indexes.length} index(es)` : ""}`),
    ...s.views.map((v) => `- view \`${v.name}\` (\`${v.at}\`): reads ${v.reads.join(", ") || "nothing read"}`),
    ...s.skipped.map((x) => `- left out: \`${x.file}\`, ${x.why}`),
    "",
  ];
}

/** One table: its writers and the database they go to, its readers, its fixtures; or why no writer is seen */
function tableLine(t, op) {
  // 2026-11-03 (M-BINDINGS): an agreed database by its id; several are each said
  const store = (ops) => {
    const agreed = [...new Set(ops.map((o) => o.store?.database).filter(Boolean))];
    if (agreed.length) return ` (in ${agreed.join(" and ")}, agreed binding${ops.some((o) => !o.store?.database) ? `; ${ops.filter((o) => !o.store?.database).length} place(s) the binding does not reach` : ""})`;
    const s = ops.find((o) => o.store)?.store;
    return s ? ` (to ${s.names.slice(0, 2).join(" or ") || "an unnamed database"}${s.env.length ? `, ${s.env.join(", ")}` : ""})` : "";
  };
  const parts = [];
  if (t.writers.length) parts.push(`written by ${[...new Set(t.writers.map(op))].slice(0, 4).join(", ")}${t.writers.length > 4 ? ", …" : ""}${store(t.writers)}`);
  // a declared line says its own why ("written outside the code read: …", or
  // M-SQL's "defined by the project's .sql files …")
  else parts.push(t.state === "declared" ? t.why : `unseen: ${t.why ?? "no write found"}`);
  parts.push(`read at ${t.readers.length} place(s)${store(t.readers)}`);
  if ((t.fixtures ?? []).length) parts.push(`${t.fixtures.length} test fixture site(s), not counted`);
  if ((t.migrations ?? []).length) parts.push(`${t.migrations.length} statement(s) in the project's .sql files (its schema and seed rows), not counted`);
  return parts.join("; ");
}

export function runDataZones(args) {
  const json = args.includes("--json");
  const root = resolve(args.find((a) => !a.startsWith("--")) ?? ".");
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const z = dataZonesWithPlacement(root, envelope);
  const high = z.findings.some((f) => f.severity === "high");
  return { exitCode: high ? 1 : 0, text: json ? `${JSON.stringify(z, null, 2)}\n` : formatDataZonesMd(z) };
}
