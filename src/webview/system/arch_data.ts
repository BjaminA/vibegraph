// The architecture map's DATA lens (2026-10-30, a field review's §8 G): the
// project's records as boxes, each with its schema badge and its records'
// count; the references between them, labelled with cardinality and coverage;
// and which process reads or writes each, through its threads. A GUI lens, like
// Configuration (arch_config.ts): the model is built here from the data lens's
// record (src/server/data_lens.ts) and the architecture's processes, then laid
// out by the Tools lens's own pipeline. The inspector's list is the drill-down:
// every field with its type, how many records carry it, a reference it makes,
// and the functions that read or write it; then the vocabularies.

import type { ArchModelRecord, ArchNodeRecord, ArchEdgeRecord } from "../../shared/protocol";
import type { DataLens, DataLensBox } from "../../server/data_lens";

const pct = (x: number) => `${Math.round(x * 100)}%`;

function sublabel(b: DataLensBox): string {
  // M-SQL (2026-11-01): a SQL table, from the project's DDL; its rows are not read
  if (b.kind === "table") return `SQL table · ${b.fields.length} column${b.fields.length === 1 ? "" : "s"} · ${b.sql?.from === "code" ? "created by the code" : "from the migrations"}`;
  const n = b.kind === "registry" ? "one file" : `${b.records.toLocaleString("en-GB")} record${b.records === 1 ? "" : "s"}`;
  const schema = b.schema ? `schema${b.schema.drift ? ` · ${b.schema.drift} drift` : ""}` : "no schema";
  return `${n} · ${schema}${b.format === "csv" ? " · CSV" : b.format === "front-matter" ? " · front matter" : ""}`;
}

function members(b: DataLensBox, lens: DataLens): string[] {
  const label = (id: string) => lens.boxes.find((x) => x.id === id)?.label ?? id;
  const out = b.fields.map((f) => [
    `${f.key}: ${f.types.join("|") || "?"}`,
    b.kind === "collection" ? ` in ${pct(f.share)}` : "",
    f.primary ? " · the key" : "", f.values ? ` · one of ${f.values} values` : "", f.date ? " · a date" : "",
    f.ref ? ` · → ${label(f.ref)}` : "",
    f.readIn?.length ? ` · read in ${f.readIn.slice(0, 3).join(", ")}` : "", f.writtenIn?.length ? ` · written in ${f.writtenIn.slice(0, 3).join(", ")}` : "",
  ].join(""));
  if (b.schema) out.unshift(`schema ${b.schema.file} (by ${b.schema.by})${b.schema.drift ? `: ${b.schema.drift} difference(s) from the records` : ""}`);
  if (b.sql) out.unshift(`defined at ${b.sql.at}`);
  for (const v of b.vocabularies) out.push(`vocabulary at ${v.at || "(the records)"}: ${v.kind === "tree" ? `a tree of ${v.nodes}, ${v.depth} deep` : v.kind === "parent" ? `a hierarchy of ${v.nodes}` : v.kind === "lookup" ? `a lookup of ${v.nodes}${v.onto ? ` onto ${v.onto}` : ""}` : `${v.nodes} labelled codes`}`);
  if (b.readBy.length) out.push(`read by ${b.readBy.slice(0, 4).join(", ")}${b.readBy.length > 4 ? ` +${b.readBy.length - 4}` : ""}`);
  if (b.writtenBy.length) out.push(`written by ${b.writtenBy.slice(0, 4).join(", ")}${b.writtenBy.length > 4 ? ` +${b.writtenBy.length - 4}` : ""}`);
  return out;
}

export function dataModel(arch: ArchModelRecord | null, lens: DataLens | null): ArchModelRecord {
  const clusters = (arch?.nodes ?? []).filter((n) => n.kind === "cluster");
  // with no architecture (records and no program) the lens still draws the records
  const base: ArchModelRecord = arch ?? { version: "1", nodes: [], edges: [], groups: [], unplaced: { tests: 0, unmatchedHops: 0, toolsPresentNotCalled: [], unattributedBoundaries: 0 }, notes: [] };
  const empty: ArchModelRecord = { ...base, nodes: [], edges: [], groups: [] };
  if (!lens) return empty;
  const nodes: ArchNodeRecord[] = [], edges: ArchEdgeRecord[] = [];
  const used = new Set<string>();
  // sized by count: a log scale against the largest box, so 10 and 10,000 records both read
  const most = Math.max(1, ...lens.boxes.map((b) => b.records));
  for (const b of lens.boxes) {
    nodes.push({
      // essential: a record nothing on a thread touches is still a record (the Tools pipeline drops unconnected tools)
      id: b.id, kind: "tool", label: b.label, sublabel: sublabel(b), category: "storage", source: "derived", essential: true,
      threads: [...new Set([...b.threads.read, ...b.threads.write])], refs: [], members: members(b, lens),
      // a table's rows are not counted (no database is read): no size bar
      ...(b.kind === "table" ? {} : { weight: Math.log10(b.records + 1) / Math.log10(most + 1) }), dataSource: b.source,
      ...(b.vocabularies.length ? { vocabularies: b.vocabularies.map((v) => ({ at: v.at, kind: v.kind, nodes: v.nodes })) } : {}),
    } as ArchNodeRecord);
    // a process reads or writes the box when one of its threads does
    for (const c of clusters) {
      const r = b.threads.read.some((t) => c.threads.includes(t)), w = b.threads.write.some((t) => c.threads.includes(t));
      if (!r && !w) continue;
      used.add(c.id);
      edges.push({
        id: `${c.id}->${b.id}:data`, from: c.id, to: b.id, kind: "uses", protocol: r && w ? "reads, writes" : r ? "reads" : "writes",
        protocolBasis: "a thread of this process reads or writes these records (the code joined to the data map)",
        details: [], count: 1, threads: [...b.threads.read, ...b.threads.write].filter((t) => c.threads.includes(t)), confidence: "called", refs: [], source: "derived",
      } as ArchEdgeRecord);
    }
  }
  for (const r of lens.references) {
    edges.push({
      id: `${r.from}->${r.to}:${r.field}`, from: r.from, to: r.to, kind: "uses", protocol: `${r.field} → ${r.many ? "many" : "one"}`,
      // M-SQL: a foreign key is declared by the DDL, not measured in the data
      protocolBasis: r.how === "fk" ? "a foreign key the project's DDL declares" : `the field's values name these records (${r.how}): an inclusion dependency in the data`,
      details: r.how === "fk" ? ["a declared foreign key"] : [`${pct(r.coverage)} resolve`, ...(r.agree !== undefined ? [`${pct(r.agree)} agree both ways`] : [])], count: 1, threads: [], confidence: "called", refs: [], source: "derived",
    } as ArchEdgeRecord);
  }
  return { ...empty, nodes: [...clusters.filter((c) => used.has(c.id)), ...nodes], edges };
}
