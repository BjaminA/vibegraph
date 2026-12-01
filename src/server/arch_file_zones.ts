// FILE-CACHE AND SQL ZONES ON THE MAP (2026-10-28): the zones data_zones.ts
// reads, drawn as arch_data_zones.ts draws a store's: one box per zone, an edge
// from each process that writes or reads it, labelled with the operation. A
// cache zone is a FOLDER of families (`company/{cn}/accounts` holding
// `display_snapshot.json` and its meta file); a SQL zone is a schema of tables
// (`md`; unqualified names are `tables`). A process is a cluster whose threads
// reach the file the operation is written in; an operation no drawn process
// reaches is counted, not drawn.

import type { ArchEdgeRecord, ArchNodeRecord, ArchRef } from "../shared/protocol.ts";
import type { DataZones } from "./data_zones.ts";

const MAX_REFS = 8;

interface Op { op: "write" | "read"; file: string; line: number; fn: string; nodeId: string; label: string }

export function fileZoneBoxes(z: DataZones, model: { nodes: ArchNodeRecord[] }, threads: ReadonlyArray<{ entryPointId?: string | null; filesReached?: string[] }>): { nodes: ArchNodeRecord[]; edges: ArchEdgeRecord[]; notes: string[]; unplaced?: number } {
  // which clusters reach a file, through their threads
  const reach = new Map<string, Set<string>>();
  const filesOf = new Map(threads.filter((t) => t.entryPointId).map((t) => [t.entryPointId!, t.filesReached ?? []]));
  for (const c of model.nodes) {
    if (c.kind !== "cluster") continue;
    for (const ep of c.threads) for (const f of filesOf.get(ep) ?? []) (reach.get(f) ?? reach.set(f, new Set()).get(f)!).add(c.id);
  }
  // the shared folder arch_stores.ts found, by its own name (`output_cache/`)
  const cacheStore = model.nodes.find((n) => n.kind === "tool" && n.role === "fs" && n.category === "cache")?.label ?? "the file cache";
  const groups = new Map<string, { label: string; store: string; category: "cache" | "database"; holds: Set<string>; ops: Op[] }>();
  const add = (key: string, label: string, store: string, category: "cache" | "database", holds: string, ops: Op[]) => {
    const g = groups.get(key) ?? groups.set(key, { label, store, category, holds: new Set(), ops: [] }).get(key)!;
    g.holds.add(holds);
    g.ops.push(...ops);
  };
  for (const fz of z.files) {
    const segs = fz.family.split("/");
    const folder = segs.length > 1 ? segs.slice(0, -1).join("/") : fz.family;
    const key = fz.key.split("/").slice(0, Math.max(1, segs.length - 1)).join("/");
    add(`files:${key}`, folder, cacheStore, "cache", segs[segs.length - 1], [...fz.writers, ...fz.readers].map((o) => ({ op: o.op, file: o.file, line: o.line, fn: o.fn, nodeId: o.nodeId, label: fz.family })));
  }
  for (const t of z.tables) {
    const schema = t.table.includes(".") ? t.table.split(".")[0] : "tables";
    add(`sql:${schema}`, schema === "tables" ? "SQL tables" : `${schema} tables`, "the database", "database", t.table, [...t.writers, ...t.readers].map((o) => ({ op: o.op, file: o.file, line: o.line, fn: o.fn, nodeId: o.nodeId, label: t.table })));
  }
  const nodes: ArchNodeRecord[] = [], edges: ArchEdgeRecord[] = [];
  let unplaced = 0;
  for (const [key, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const id = `zone:${key}`;
    const per = new Map<string, Op[]>();
    for (const o of g.ops) {
      const cs = reach.get(o.file);
      if (!cs?.size) { unplaced++; continue; }
      for (const cid of cs) { const k = `${cid}|${o.op}`; per.set(k, [...(per.get(k) ?? []), o]); }
    }
    if (!per.size) continue;
    const holds = [...g.holds].sort();
    const refs: ArchRef[] = g.ops.slice(0, MAX_REFS).map((o) => ({ file: o.file, nodeId: o.nodeId, text: `${o.op} ${o.label} at line ${o.line}` }));
    nodes.push({
      id, kind: "tool", label: g.label, sublabel: `zone of ${g.store} · ${holds.slice(0, 3).join(", ")}${holds.length > 3 ? `, +${holds.length - 3}` : ""}`,
      category: g.category, source: "derived", tool: key, role: g.category === "cache" ? "cache" : "db", origin: "project",
      zoneOf: { store: g.store, holds }, threads: [], refs,
      notes: [`${g.category === "cache" ? "Files under the cache root" : "Tables the code's SQL names"}: ${holds.join(", ")}. Read from the code's own paths and query text (data-zones.md); the order of a write and a read is not proven.`],
    } as ArchNodeRecord);
    for (const [k, os] of [...per].sort((a, b) => a[0].localeCompare(b[0]))) {
      const [cid, op] = k.split("|");
      const what = [...new Set(os.map((o) => o.label))];
      edges.push({
        id: `${cid}->${id}:uses:${op}`, from: cid, to: id, kind: "uses", protocol: op,
        protocolBasis: `the code ${op === "write" ? "writes" : "reads"} ${what.slice(0, 4).join(", ")}${what.length > 4 ? ", …" : ""} (${os[0].file}:${os[0].line})`,
        count: os.length, threads: [], confidence: "called", source: "derived",
        refs: os.slice(0, MAX_REFS).map((o) => ({ file: o.file, nodeId: o.nodeId, text: `${o.fn}: ${op} ${o.label} at line ${o.line}` })),
      });
    }
  }
  const notes = nodes.length ? [`${nodes.length} file-cache or SQL zone(s) drawn from the code's paths and queries${unplaced ? `; ${unplaced} operation(s) in files no drawn process reaches are not drawn` : ""}.`] : [];
  return { nodes, edges, notes, unplaced };
}
