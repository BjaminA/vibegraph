// AN OBSERVED SKELETON (2026-10-06, direction review M2, step 1). A project
// with no plan still has a direction its code already takes: the processes it
// runs, who each runs as, the stores and zones it reads and writes. This reads
// them off the derived map — zero tokens — as plan operations an AGENT would
// make, so every item lands PROPOSED, `groundedIn` the fact it came from.
// What a plan has no section for (decision structures, outside callers) stays
// on the map and is listed, not invented.
//
// The person then states the objective (or adopts a drafted one), and agrees
// the few lines that matter; the rest stays proposed until touched.

import type { ArchModelRecord, ArchNodeRecord } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { PLAN_CAPS } from "../shared/plan_types.ts";
import { identitiesOf, identityOf, rootOf } from "../shared/arch_fact_label.ts";
import type { PlanOp } from "./plan_ops.ts";

// in the shared types since 2026-10-26, so the Plan panel can tell it from a stated one
export { OBSERVED_OBJECTIVE } from "../shared/plan_types.ts";
const SERVES = "observed in the code: say what part of the objective it serves";
const slug = (s: string) => s.toLowerCase().replace(/^\$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
const fileOf = (ep: string) => ep.replace(/:[^:]*$/, "");

/** Entry file names that name no process: every package has one. */
const GENERIC_ENTRY = new Set(["index", "main", "app", "server", "cli", "start", "run", "entry", "bin", "mod"]);

/** The id a process gets: its entry file's name for a runtime process (its
 *  package's, when the name is `index` or `main`, which every package has), its
 *  package otherwise. */
function processId(c: ArchNodeRecord): string {
  if (c.runtime && c.entryPoints?.length) {
    const base = slug(fileOf(c.entryPoints[0]).split("/").pop()!.replace(/\.[^.]+$/, ""));
    if (!GENERIC_ENTRY.has(base) || rootOf(c) === ".") return base;
    return base === "index" || base === "main" ? slug(rootOf(c)) : slug(`${rootOf(c)}-${base}`);
  }
  return slug(`${rootOf(c) === "." ? "root" : rootOf(c)}-${c.id.split(":")[1] ?? "code"}`);
}
const kindOf = (c: ArchNodeRecord): "frontend" | "backend" | "library" =>
  /frontend|page|web|react|next/i.test(c.id + (c.frameworks ?? []).join(" ")) ? "frontend" : c.entryPoints?.length ? "backend" : "library";

// 2026-10-28: the ONE answer to "what plan process is this cluster?". The
// skeleton proposes it and the new-process sensor (plan_sensors.ts) raises it;
// the sensor had its own copy that named a process after its entry file's
// basename (`index`), called a script another one starts a backend, and left
// the port out, while the cluster it read held all three.

/** A process another process starts is a subprocess, not a server. */
export const processKind = (c: ArchNodeRecord): "frontend" | "backend" | "library" | "subprocess" =>
  c.runtime && !c.runtime.how.includes("listens") && c.runtime.how.includes("spawned") ? "subprocess" : kindOf(c);

/** How a cluster runs, in words: "listens on 3004", "started by a.mjs". */
export function runtimeHow(c: ArchNodeRecord): string {
  return c.runtime
    ? c.runtime.how.map((h) => (h === "spawned" ? `started by ${(c.runtime!.by ?? []).join(", ")}` : `listens${c.runtime!.port ? ` on ${c.runtime!.port}` : ""}`)).join("; ")
    : `${c.entryPoints?.length ?? 0} entry point(s)`;
}

/** The clusters a plan process can stand for, runtime first. */
export const processClusters = (model: ArchModelRecord): ArchNodeRecord[] =>
  model.nodes.filter((n) => n.kind === "cluster" && n.entryPoints?.length)
    .sort((a, b) => Number(!!b.runtime) - Number(!!a.runtime) || a.id.localeCompare(b.id));

/** One id per process, cluster id -> plan id: `server` twice (three packages
 *  each run a server.ts) becomes `<package>-server`, an id the plan already
 *  holds is not reused, and a plan process covering the same entry file IS
 *  this process. */
export function processIds(model: ArchModelRecord, plan: Plan | null): Map<string, string> {
  const clusters = processClusters(model);
  const planned = (plan?.processes ?? []);
  const covers = (pid: string, c: ArchNodeRecord) => planned.some((p) => p.id === pid && (p.entryPoints ?? []).some((e) => c.entryPoints!.some((x) => fileOf(x) === fileOf(e))));
  const idOf = new Map<string, string>();
  const taken = new Set<string>();
  const baseCount = new Map<string, number>();
  for (const c of clusters) baseCount.set(processId(c), (baseCount.get(processId(c)) ?? 0) + 1);
  for (const c of clusters) {
    // a plan process that already starts from this cluster's file IS it, under the id the plan gave it
    const own = planned.find((p) => (p.entryPoints ?? []).some((e) => c.entryPoints!.some((x) => fileOf(x) === fileOf(e))) && !taken.has(p.id));
    if (own) { taken.add(own.id); idOf.set(c.id, own.id); continue; }
    const base = processId(c);
    let id = base;
    if (!covers(id, c) && (baseCount.get(base)! > 1 || taken.has(id) || planned.some((p) => p.id === id))) id = slug(`${rootOf(c) === "." ? "root" : rootOf(c)}-${base}`);
    for (let i = 2; !covers(id, c) && (taken.has(id) || planned.some((p) => p.id === id)); i++) id = `${slug(`${rootOf(c)}-${base}`)}-${i}`;
    taken.add(id);
    idOf.set(c.id, id);
  }
  return idOf;
}

/** The principal a cluster's process runs as, by plan id: `<process>-run` for an
 *  identity it creates each run, else its one identity; null when the code
 *  shows none, or several. */
export function principalIdOf(c: ArchNodeRecord, processId: string): string | null {
  const who = identityOf(c);
  if (!who) return null;
  return c.identity!.some((i) => i.kind === "created") ? `${processId}-run` : slug(who);
}

/** The plan process a cluster stands for. Its label is the map's, so a name a
 *  person stated (arch_store) is kept; what it serves is the one blank, since
 *  purpose is not in the code. */
export function processItem(c: ArchNodeRecord, id: string, runsAs?: string): Record<string, unknown> {
  return {
    id, kind: processKind(c), label: c.label.slice(0, 80), serves: SERVES,
    at: c.runtime ? fileOf(c.entryPoints![0]) : `${rootOf(c) === "." ? "" : `${rootOf(c)}/`}`.replace(/^$/, "./"),
    entryPoints: c.entryPoints!.slice(0, 8), ...(runsAs ? { runsAs } : {}),
    groundedIn: `observed: ${c.id} (${runtimeHow(c)})`.slice(0, 400),
  };
}

export function observeSkeleton(model: ArchModelRecord, plan: Plan | null): { ops: PlanOp[]; notes: string[] } {
  const ops: PlanOp[] = [];
  const notes: string[] = [];
  const has = (section: keyof Plan, id: string) => ((plan?.[section] as Array<{ id?: string }> | undefined) ?? []).some((x) => x.id === id);
  const clusters = processClusters(model);
  const planned = (plan?.processes ?? []);
  const covers = (pid: string, c: ArchNodeRecord) => planned.some((p) => p.id === pid && (p.entryPoints ?? []).some((e) => c.entryPoints!.some((x) => fileOf(x) === fileOf(e))));
  const idOf = processIds(model, plan);
  const processId_ = (c: ArchNodeRecord) => idOf.get(c.id)!;
  // principals: one per identity the code shows
  const principalOf = new Map<string, string>();
  for (const c of clusters) {
    const who = identityOf(c);
    const several = identitiesOf(c);
    if (!who && several.length > 1) notes.push(`${c.label}: the code shows ${several.length} identities (${several.slice(0, 4).join(", ")}${several.length > 4 ? ", …" : ""}), so no single principal is proposed`);
    if (!who) continue;
    const created = c.identity!.find((i) => i.kind === "created");
    const shown = created ?? c.identity!.find((i) => i.name === who) ?? c.identity![0];
    const pid = principalIdOf(c, processId_(c))!;
    principalOf.set(c.id, pid);
    if (has("principals", pid) || ops.some((o) => o.op === "add" && o.section === "principals" && (o.item as any).id === pid)) continue;
    ops.push({ op: "add", section: "principals", item: { id: pid, kind: "service", label: created ? `own identity per run of ${processId_(c)}` : `runs as ${who}`, groundedIn: `observed: ${shown.evidence}`.slice(0, 400) } });
  }
  // processes: what runs, where, as whom
  let kept = 0;
  for (const c of clusters) {
    const id = processId_(c);
    if (covers(id, c)) continue;
    if (kept >= PLAN_CAPS.processes) { notes.push(`${c.label}: over the cap of ${PLAN_CAPS.processes} processes — not proposed`); continue; }
    kept++;
    ops.push({ op: "add", section: "processes", item: processItem(c, id, principalOf.get(c.id)) });
  }
  // stores and their zones: what the code reads and writes
  const zones = model.nodes.filter((n) => n.zoneOf);
  const stores = new Map<string, ArchNodeRecord[]>();
  for (const z of zones) stores.set(z.zoneOf!.store, [...(stores.get(z.zoneOf!.store) ?? []), z]);
  for (const [sid, zs] of stores) {
    const id = slug(sid);
    if (has("stores", id)) continue;
    if (zs.length > PLAN_CAPS.zones) notes.push(`store ${sid}: ${zs.length} zone groups, the first ${PLAN_CAPS.zones} proposed (the cap)`);
    const via = [...new Set(model.edges.filter((e) => zs.some((z) => z.id === e.to)).map((e) => model.nodes.find((n) => n.id === e.from)).filter((n): n is ArchNodeRecord => !!n && n.kind === "tool").map((n) => n.tool ?? n.label))];
    ops.push({ op: "add", section: "stores", item: {
      id, kind: "document-store", label: sid, reachedThrough: via.length ? via.slice(0, 4) : [sid],
      zones: zs.slice(0, PLAN_CAPS.zones).map((z) => ({ id: slug(z.label), holds: z.zoneOf!.holds.slice(0, 6) })),
      groundedIn: `observed: ${zs.length} zone(s) the code reads or writes`,
    } });
  }
  const decisions = model.nodes.filter((n) => n.decision).length;
  if (decisions) notes.push(`${decisions} decision structure(s) are on the map (Decisions lens); a plan has no section for them`);
  return { ops, notes };
}
