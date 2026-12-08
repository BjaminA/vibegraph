// vg-readme Phase 0, per architecture group: would nested context files, one
// a group, fit? The same one-line-an-item renderings as context_facts.mjs,
// split by the cluster that owns each entry point. Zero tokens.
//
//   node --experimental-strip-types --no-warnings bench/context_groups.mjs <root> [--show]
//
// Counts only by default (groups are g1, g2, … by size); --show adds the
// group labels and roots, for a local look. An entry point no cluster holds
// (a test, mostly) is counted under "ungrouped".

import { resolve } from "node:path";
import { loadEnvelope } from "../scripts/quality_check.mjs";
import { pipelineHere } from "../scripts/cli/pipeline.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";

const len = (lines) => (lines.length ? lines.join("\n").length + 1 : 0);

/** The folder a nested file would sit in: the first `depth` segments of the entry's file. */
const folderOf = (file, depth) => file.split("/").slice(0, -1).slice(0, depth).join("/") || "(root)";

export function groupSizes(absRoot, by = "cluster", depth = 2) {
  const { envelope: env } = loadEnvelope(absRoot, null, pipelineHere(absRoot), { cache: true });
  const arch = archModelForEnvelope(env, buildStackIndex(env, absRoot), buildCrossingIndex(env), absRoot, () => null);
  const ep = new Map((env.entryPoints ?? []).map((e) => [e.id, e]));
  const thread = new Map((env.threads ?? []).map((t) => [t.entryPointId, t]));
  const label = new Map(arch.nodes.map((n) => [n.id, n.label]));
  const clusters = arch.nodes.filter((n) => n.kind === "cluster");
  const held = new Set(clusters.flatMap((c) => c.entryPoints ?? []));
  let buckets;
  if (by === "folder") {
    // a folder has no edges of its own: its boundaries are those of the clusters its entries sit in
    const byFolder = new Map();
    for (const e of ep.values()) {
      const f = folderOf(e.file, depth);
      if (!byFolder.has(f)) byFolder.set(f, []);
      byFolder.get(f).push(e.id);
    }
    buckets = [...byFolder].map(([f, eps]) => ({ id: `folder:${f}`, label: f, root: f, eps }));
  } else {
    buckets = [
      ...clusters.map((c) => ({ id: c.id, label: c.label, root: c.root ?? "", eps: c.entryPoints ?? [] })),
      { id: "ungrouped", label: "ungrouped", root: "", eps: [...ep.keys()].filter((id) => !held.has(id)) },
    ];
  }
  return buckets.map((b) => {
    const es = b.eps.map((id) => ep.get(id)).filter(Boolean);
    const entry = es.map((e) => `- ${e.file}:${e.label} (${e.kind}${e.framework ? `/${e.framework}` : ""})`);
    const purpose = es.filter((e) => e.summary).map((e) => `- ${e.file}:${e.label}: ${String(e.summary).split("\n")[0]}`);
    const owners = new Set(by === "folder" ? clusters.filter((c) => (c.entryPoints ?? []).some((id) => b.eps.includes(id))).map((c) => c.id) : [b.id]);
    const bound = arch.edges.filter((e) => owners.has(e.from))
      .map((e) => `- ${label.get(e.from)} -> ${label.get(e.to) ?? e.to}: ${e.protocol}${e.payloadSummary ? ` · ${e.payloadSummary}` : ""}`);
    const unc = new Map();
    for (const id of b.eps) for (const n of thread.get(id)?.nodes ?? []) {
      if (n.kind !== "dynamic" && n.kind !== "unresolved") continue;
      const f = n.file ?? thread.get(id).seed?.file ?? "?";
      if (!unc.has(f)) unc.set(f, new Set());
      unc.get(f).add(`${n.kind}:${n.label ?? n.id}`);
    }
    const uncertainty = [...unc].map(([f, s]) => `- ${f}: ${s.size} uncertain`);
    const parts = { entry_points: len(entry), thread_purposes: len(purpose), boundaries: len(bound), uncertainty: len(uncertainty) };
    return { ...b, entries: es.length, parts, total: Object.values(parts).reduce((a, x) => a + x, 0) };
  }).sort((a, b) => b.total - a.total);
}

if (process.argv[1] && resolve(process.argv[1]).endsWith("context_groups.mjs")) {
  const a = process.argv.slice(2);
  const show = a.includes("--show");
  const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
  const root = a.find((x, i) => !x.startsWith("--") && !["--by", "--depth"].includes(a[i - 1])) ?? ".";
  const rows = groupSizes(resolve(root), opt("--by", "cluster"), Number(opt("--depth", "2")));
  let k = 0;
  const out = rows.map((r) => ({
    group: r.id === "ungrouped" ? "ungrouped" : show ? `${r.label} (${r.root || "root"})` : `g${++k}`,
    entries: r.entries, ...r.parts, total: r.total,
  }));
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
}
