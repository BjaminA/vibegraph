// THE ARCHITECTURE BEING BUILT, on the map (2026-10-27, Ben: "when the planned
// architecture is being built some sort of animation should occur … stops when
// built so can see how the architecture is changing in real time"). Pure.
//
// What is being built is read from what VibeGraph runs, so the animation has a
// real start and a real end:
//   - a roadmap stage the builder is drafting (status "drafting"), and
//   - an Agent Manager run while Claude Code works (status "running"): its
//     stage's `builds`, and every file it has written so far.
// Each reaches the map through the map's own placement (arch_plan.ts `where`):
// a planned item marks the box it is drawn on (its ghost, or the real box that
// realised it), a boundary its edge, a written file the process whose own
// folder (`at`) or entry file holds it, or a real cluster whose entry file it is.
// A file nothing on the map holds is said, not guessed onto a box.
//
// What the code changed is the other half: after a re-derive, a box that was
// not on the map before, or whose planned item has just been realised, is
// marked ARRIVED once (useArchBuilding.ts clears it).

import type { ArchModelRecord, BuildPlan } from "../../shared/protocol";
import type { Plan, PlanReconcile } from "../../shared/plan_types";
import type { HookedRun } from "../../shared/hooked_run_wire";
import { underPrefix } from "../../server/plan_modules.ts";
import { planRecords, PLAN_ID, type PlanView } from "./arch_plan.ts";

export interface BuildSource {
  /** who is building, in words ("stage s2, in Claude Code") */
  by: string;
  /** the planned items it builds (a roadmap stage's `builds`) */
  ids: string[];
  /** files it has written so far, project-relative */
  files: string[];
}

/** the tools that write a file (a Bash edit is seen through the post-edit hook's line) */
const WRITERS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const fileOfRef = (ref: string) => ref.replace(/^\.\//, "").replace(/:[^:/]*$/, "");

/** What is being built right now. `sessions`: 2026-10-27, Claude Code
 *  sessions at work, seen through their hooks (src/server/live_sessions.ts);
 *  one counts once it has written a file this turn (a question is not a build). */
export function buildingNow(roadmap: Pick<BuildPlan, "items"> | null, run: Pick<HookedRun, "status" | "stage" | "events"> | null,
  sessions: ReadonlyArray<{ session: string; files: string[] }> = []): BuildSource[] {
  const out: BuildSource[] = [];
  for (const it of roadmap?.items ?? []) if (it.status === "drafting") out.push({ by: `stage ${it.id}, the roadmap's builder`, ids: [...(it.builds ?? [])], files: [] });
  if (run?.status === "running") {
    const stage = run.stage ? roadmap?.items.find((i) => i.id === run.stage) : undefined;
    const files = [...new Set(run.events
      .filter((e) => e.file && ((e.kind === "tool" && WRITERS.has(e.tool ?? "")) || (e.kind === "vg" && e.vg === "edit")))
      .map((e) => e.file!))].sort();
    out.push({ by: run.stage ? `stage ${run.stage}, in Claude Code` : "a Claude Code run", ids: [...(stage?.builds ?? [])], files });
  }
  for (const s of sessions) if (s.files.length) out.push({ by: "a Claude Code session, through its hooks", ids: [], files: [...s.files] });
  return out;
}

/** The planned process a written file belongs to: its entry file, else the
 *  deepest `at` folder holding it. A module's folder marks nothing: a library
 *  several processes use is no one process's box (plan_modules.ts). */
export function processOfFile(plan: Plan | null, file: string): string | null {
  const live = (plan?.processes ?? []).filter((p) => p.status !== "dropped");
  const byEntry = live.find((p) => (p.entryPoints ?? []).some((e) => fileOfRef(e) === file));
  if (byEntry) return byEntry.id;
  let best: { id: string; depth: number } | null = null;
  for (const p of live) {
    if (!p.at || !underPrefix(file, p.at.replace(/^\.\//, ""))) continue;
    const depth = p.at.replace(/\/$/, "").split("/").length;
    if (!best || depth > best.depth) best = { id: p.id, depth };
  }
  return best?.id ?? null;
}

export interface BuildingMarks {
  /** box id → who is building there */
  boxes: Map<string, string>;
  /** edge id → who is building it */
  edges: Map<string, string>;
  /** written files no box on this map holds */
  offMap: string[];
  /** planned items no box or edge on this map stands for (a tool, a module, a ghost on Real) */
  unplaced: string[];
}

/** A roadmap stage as a source: what it builds (MapStages.tsx lights it). */
export function stageSource(roadmap: Pick<BuildPlan, "items"> | null, id: string): BuildSource | null {
  const it = roadmap?.items.find((i) => i.id === id);
  return it ? { by: `stage ${it.id}`, ids: [...(it.builds ?? [])], files: [] } : null;
}

/** Every box and edge the sources touch, on the map as `planView` draws it
 *  (Real: only real boxes; Plan: only planned ones; Overlay: both). */
export function buildingMarks(sources: readonly BuildSource[], plan: Plan | null, rec: PlanReconcile | null, real: ArchModelRecord | null, planView: PlanView): BuildingMarks {
  const marks: BuildingMarks = { boxes: new Map(), edges: new Map(), offMap: [], unplaced: [] };
  if (!sources.length) return marks;
  const placed = plan ? planRecords(plan, rec, planView === "plan" ? null : real) : null;
  const boundaryFrom = new Map((plan?.boundaries ?? []).map((b) => [b.id, b.from]));
  const drawn = (box: string | undefined) => !!box && (planView === "real" ? !box.startsWith(PLAN_ID) : planView === "plan" ? box.startsWith(PLAN_ID) : true);
  const add = (m: Map<string, string>, id: string, by: string) => m.set(id, m.has(id) && !m.get(id)!.includes(by) ? `${m.get(id)}; ${by}` : by);
  const markItem = (id: string, by: string): boolean => {
    let hit = false;
    const box = placed?.where.get(id) ?? (boundaryFrom.has(id) ? placed?.where.get(boundaryFrom.get(id)!) : undefined);
    if (drawn(box)) { add(marks.boxes, box!, by); hit = true; }
    const edge = placed?.edgeOf.get(id);
    if (edge && (planView !== "real" || !edge.startsWith(PLAN_ID))) { add(marks.edges, edge, by); hit = true; }
    return hit;
  };
  for (const s of sources) {
    for (const id of s.ids) if (!markItem(id, s.by)) marks.unplaced.push(id);
    for (const f of s.files) {
      const proc = processOfFile(plan, f);
      let hit = proc ? markItem(proc, s.by) : false;
      if (planView !== "plan") for (const n of real?.nodes ?? []) {
        if (n.kind === "cluster" && (n.entryPoints ?? []).some((e) => fileOfRef(e) === f)) { add(marks.boxes, n.id, s.by); hit = true; }
      }
      if (!hit) marks.offMap.push(f);
    }
  }
  return marks;
}

/** A box's arrival signature: its id, and whether its planned item is realised. */
export const arrivalSig = (n: { plannedAs?: { verdict: string } }) => (n.plannedAs?.verdict === "realised" ? "realised" : "");

/** Boxes that arrived between two drawings of the SAME map: new ids, and boxes
 *  whose planned item has just been realised. More than half the map at once
 *  is a reload, not growth, and arrives nothing. */
export function arrivals(prev: ReadonlyMap<string, string>, next: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  if (!prev.size) return out;
  for (const [id, sig] of next) if (!prev.has(id) || (sig === "realised" && prev.get(id) !== "realised")) out.add(id);
  return out.size * 2 > next.size ? new Set() : out;
}
