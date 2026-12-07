// The plan's THREADS and TOOLS across the map's boxes (2026-12-04, plan
// feedback 2, 4 and 5). arch_plan.ts places each planned item on a box; this
// module reads what crosses between them:
//
//   - a thread's PATH: the box of its process, the boxes at both ends of every
//     boundary a step names (`b1:insert`), and the box a step is placed on
//     (`@p-wave:policy allows publish-post`). The map's Flows list lights it,
//     and while it is lit each placed step is drawn on its box.
//   - the TRAFFIC on a box: threads that start there, and threads that pass
//     through (a thread's badge used to count only the first).
//   - PIVOTAL boxes: on most of the plan's threads (at least three, and at
//     least half), or a cut point of the planned graph (taking it away splits
//     the boxes the plan joins) that two or more threads cross. Said with
//     why, never guessed from a name.
//   - a planned tool's USERS: a "uses" edge from each process in `usedBy`
//     (a boundary to the tool is already an edge), and the store or database
//     process that a tool is the client of, so one card carries both.

import type { ArchEdgeRecord } from "../../shared/protocol";
import type { Plan, PlanReconcile, PlanTool } from "../../shared/plan_types";
import { stepPlace } from "../../shared/plan_types.ts";
import type { RealFlow } from "./arch_real";

/** A planned thread's path: a Flows-list entry, plus the steps placed on each box. */
export type PlanPath = RealFlow & { stepsAt: Record<string, string[]>; start: string | null };

const live = <T extends { status?: string }>(xs: T[] | undefined) => (xs ?? []).filter((x) => x.status !== "dropped");

/** The planned store, or database / cache process, a tool is the client of:
 *  a store reached through it (or named after it), else a db / cache process
 *  whose id or label holds the tool's name as a word. */
export function toolHome(plan: Plan, tool: string): string | null {
  const t = tool.toLowerCase();
  const store = live(plan.stores).find((s) => s.id.toLowerCase() === t || s.reachedThrough.some((r) => r.toLowerCase() === t));
  if (store) return store.id;
  const word = new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i");
  const proc = live(plan.processes).find((p) => (p.kind === "db" || p.kind === "cache") && (word.test(p.id) || word.test(p.label)));
  return proc?.id ?? null;
}

/** Each live thread's path across the boxes, with its steps found or not. */
export function planThreadPaths(plan: Plan, rec: PlanReconcile | null, where: ReadonlyMap<string, string>, edgeOf: ReadonlyMap<string, string>): PlanPath[] {
  const bounds = new Map(live(plan.boundaries).map((b) => [b.id, b]));
  const out: PlanPath[] = [];
  for (const t of live(plan.threads)) {
    const f = rec?.findings.find((x) => x.section === "threads" && x.id === t.id);
    const missing = new Set(f?.missing ?? []);
    const proc = t.process ?? f?.process;
    const start = (proc && where.get(proc)) || null;
    const nodes = new Set<string>(start ? [start] : []);
    const edges = new Set<string>();
    const stepsAt: Record<string, string[]> = {};
    const steps: PlanPath["steps"] = [];
    for (const s of t.primary) {
      const at = stepPlace(s);
      const crossing = /^([\w.-]+):/.exec(s);
      const b = !at && crossing ? bounds.get(crossing[1]) : undefined;
      steps.push({ text: at ? `${at.text} @${at.at}` : s, found: !missing.has(s) });
      if (at) {
        const box = where.get(at.at);
        if (box) { nodes.add(box); (stepsAt[box] ??= []).push(at.text); }
      } else if (b) {
        for (const end of [b.from, (b.zone && where.has(`${b.to}/${b.zone}`)) ? `${b.to}/${b.zone}` : b.to]) { const box = where.get(end); if (box) nodes.add(box); }
        const e = edgeOf.get(b.id);
        if (e) edges.add(e);
      }
    }
    out.push({ id: t.id, label: `${t.id}: ${t.serves}`, verdict: f?.verdict ?? "unverified", nodes: [...nodes], edges: [...edges], steps, stepsAt, start });
  }
  return out;
}

export interface BoxTraffic { starts: string[]; through: string[] }

/** Per box: the threads that start there and the ones that pass through. */
export function boxTraffic(paths: PlanPath[]): Map<string, BoxTraffic> {
  const out = new Map<string, BoxTraffic>();
  const at = (box: string) => out.get(box) ?? (out.set(box, { starts: [], through: [] }), out.get(box)!);
  for (const p of paths) for (const box of p.nodes) (box === p.start ? at(box).starts : at(box).through).push(p.id);
  return out;
}

/** The boxes whose removal splits the planned graph (articulation points). */
export function cutPoints(boxes: string[], links: Array<[string, string]>): Set<string> {
  const adj = new Map<string, Set<string>>(boxes.map((b) => [b, new Set<string>()]));
  for (const [a, b] of links) if (a !== b && adj.has(a) && adj.has(b)) { adj.get(a)!.add(b); adj.get(b)!.add(a); }
  const disc = new Map<string, number>(), low = new Map<string, number>(), cut = new Set<string>();
  let time = 0;
  const visit = (u: string, parent: string | null) => {
    disc.set(u, time); low.set(u, time); time++;
    let children = 0;
    for (const v of adj.get(u)!) {
      if (!disc.has(v)) {
        children++;
        visit(v, u);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (parent !== null && low.get(v)! >= disc.get(u)!) cut.add(u);
      } else if (v !== parent) low.set(u, Math.min(low.get(u)!, disc.get(v)!));
    }
    if (parent === null && children > 1) cut.add(u);
  };
  for (const b of boxes) if (!disc.has(b)) visit(b, null);
  return cut;
}

/** Why a box is pivotal, or nothing: on most threads, or a cut point. */
export function pivotalWhy(box: string, traffic: BoxTraffic | undefined, threads: number, cuts: ReadonlySet<string>): string | null {
  const on = traffic ? traffic.starts.length + traffic.through.length : 0;
  const most = threads >= 3 && on >= 3 && on * 2 >= threads;
  if (most && cuts.has(box)) return `on ${on} of ${threads} threads, and a cut point: taking it away splits the plan's graph`;
  if (most) return `on ${on} of ${threads} threads`;
  // a cut point alone is every middle box of a chain-shaped plan: it counts
  // here only when threads also cross it
  if (cuts.has(box) && on >= 2) return `a cut point on ${on} threads: taking it away splits the plan's graph`;
  return null;
}

/** A tool's planned users: plan check's (usedBy plus boundaries), else its own `usedBy`. */
export function toolUsersOf(t: PlanTool, rec: PlanReconcile | null): string[] {
  return rec?.findings.find((f) => f.section === "stack" && f.id === t.tool)?.usedBy ?? t.usedBy ?? [];
}

/** "uses" edges from each process in a tool's `usedBy` to the tool's box, where no edge joins them yet. */
export function usesEdges(plan: Plan, where: ReadonlyMap<string, string>, have: ArchEdgeRecord[]): ArchEdgeRecord[] {
  const joined = new Set(have.map((e) => `${e.from}>${e.to}`));
  const out: ArchEdgeRecord[] = [];
  for (const t of live(plan.stack)) {
    const to = where.get(t.tool);
    for (const u of t.usedBy ?? []) {
      const from = where.get(u);
      if (!from || !to || from === to || joined.has(`${from}>${to}`)) continue;
      joined.add(`${from}>${to}`);
      out.push({
        id: `plan:uses:${u}>${t.tool}`, from, to, kind: "uses", protocol: "uses",
        protocolBasis: `planned: ${u} uses ${t.tool} (its usedBy)`, count: 1, threads: [], confidence: "path", refs: [], source: "planned",
      } as ArchEdgeRecord);
    }
  }
  return out;
}
