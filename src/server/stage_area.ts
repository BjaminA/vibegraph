// A roadmap stage's AREA (2026-10-27, PLAN-M-PLANFLOW C3): the folders its
// code belongs in. A stage names the planned items it `builds`; the plan says
// where each item's code lives (a process's `at`, the modules it `uses`, its
// `entryPoints`; a module's `at`; a store's project folders; a thread through
// its process; a boundary through the process at its `from` end, where the
// call is written). Zero tokens, nothing guessed: an item that says nowhere
// its code lives gives no path, and the result says which ones.
//
// Read by the roadmap drafter's gate (an id the plan does not hold is
// dropped), the roadmap check, and the Agent Manager's end-of-run chip.

import type { BuildPlan, BuildPlanItem } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import type { RunGateChip } from "../shared/run_summary_wire.ts";
import { underPrefix } from "./plan_modules.ts";

export interface StageArea {
  /** path prefixes (a folder or a file) the stage's code belongs in */
  paths: string[];
  /** ids it builds that say nowhere their code lives (a tool, a process with no `at`) */
  unplaced: string[];
  /** ids the plan does not hold (dropped, renamed, never planned) */
  unknown: string[];
}

const live = <T extends { status?: string }>(xs: readonly T[] | undefined): T[] => (xs ?? []).filter((x) => x.status !== "dropped");
const clean = (p: string) => p.replace(/^\.\//, "");
/** `api/app.py:create_app` → `api/app.py`; a bare path stays */
const fileOfRef = (ref: string) => clean(ref.replace(/:[^:/]*$/, ""));
/** a store reached through a project folder (`packages/store-client/`), not a
 *  package name (`@acme/store`) or a funnel's module path (`lib.store`) */
const isProjectPath = (s: string) => s.includes("/") && !s.startsWith("@");

/** Every id a stage may build, with what kind of item it is: the plan's live
 *  processes, modules, threads, boundaries, stores (and their zones) and tools. */
export function buildableIds(plan: Plan | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!plan) return out;
  const put = (id: string, kind: string) => { if (!out.has(id)) out.set(id, kind); };
  for (const p of live(plan.processes)) put(p.id, "process");
  for (const m of live(plan.modules)) put(m.id, "module");
  for (const t of live(plan.threads)) put(t.id, "thread");
  for (const b of live(plan.boundaries)) put(b.id, "boundary");
  for (const s of live(plan.stores)) { put(s.id, "store"); for (const z of s.zones ?? []) put(`${s.id}/${z.id}`, "zone"); }
  for (const t of live(plan.stack)) put(t.tool, "tool");
  return out;
}

/** The folders a stage's code belongs in, from what it builds. */
export function stageArea(builds: readonly string[] | undefined, plan: Plan | null): StageArea {
  const paths = new Set<string>();
  const unplaced: string[] = [];
  const unknown: string[] = [];
  const ids = buildableIds(plan);
  const procPaths = (id: string): string[] => {
    const p = live(plan?.processes).find((x) => x.id === id);
    if (!p) return [];
    const mods = (p.uses ?? []).map((u) => live(plan?.modules).find((m) => m.id === u)?.at).filter((x): x is string => !!x);
    return [...(p.at ? [p.at] : []), ...mods, ...(p.entryPoints ?? []).map(fileOfRef)].map(clean);
  };
  for (const id of builds ?? []) {
    const kind = ids.get(id);
    if (!kind) { unknown.push(id); continue; }
    let found: string[] = [];
    if (kind === "process") found = procPaths(id);
    else if (kind === "module") found = live(plan?.modules).filter((m) => m.id === id).map((m) => clean(m.at));
    else if (kind === "thread") {
      const t = live(plan?.threads).find((x) => x.id === id)!;
      found = [...(t.entryPoint ? [fileOfRef(t.entryPoint)] : []), ...(t.process ? procPaths(t.process) : [])];
    } else if (kind === "boundary") {
      const b = live(plan?.boundaries).find((x) => x.id === id)!;
      found = procPaths(b.from);
    } else if (kind === "store" || kind === "zone") {
      const s = live(plan?.stores).find((x) => x.id === id.split("/")[0])!;
      found = s.reachedThrough.filter(isProjectPath).map(clean);
    }
    if (found.length) for (const f of found) paths.add(f);
    else unplaced.push(id);
  }
  return { paths: [...paths].sort(), unplaced, unknown };
}

/** The changed files inside the area and outside it. */
export function areaFiles(files: readonly string[], area: StageArea): { inside: string[]; outside: string[] } {
  const inside: string[] = [];
  const outside: string[] = [];
  for (const f of files) (area.paths.some((p) => underPrefix(f, p)) ? inside : outside).push(f);
  return { inside, outside };
}

/** The roadmap drafter's gate: an id the plan does not hold is dropped, as an
 *  unshown quote is. Mutates the plan; returns how many were dropped. */
export function gateBuilds(roadmap: BuildPlan, plan: Plan | null): number {
  const ids = buildableIds(plan);
  let dropped = 0;
  for (const it of roadmap.items) {
    if (!it.builds) continue;
    const kept = [...new Set(it.builds.filter((b) => ids.has(b)))];
    dropped += it.builds.length - kept.length;
    if (kept.length) it.builds = kept; else delete it.builds;
  }
  return dropped;
}

/** The plan's buildable items as prompt lines: id, kind, and where it lives. */
export function buildablePromptLines(plan: Plan | null): string[] {
  const out: string[] = [];
  for (const [id, kind] of buildableIds(plan)) {
    const area = stageArea([id], plan);
    out.push(`  - ${id} (${kind})${area.paths.length ? `: code under ${area.paths.join(", ")}` : ""}`);
  }
  return out;
}

/** The end-of-run chip: did a stage's run stay inside the stage's area? Null
 *  when the run builds no stage, or changed nothing. */
export function stageAreaGate(stage: string | undefined, roadmap: Pick<BuildPlan, "items"> | null, plan: Plan | null, changedFiles: readonly string[]): RunGateChip | null {
  if (!stage || !changedFiles.length) return null;
  const item: BuildPlanItem | undefined = roadmap?.items.find((it) => it.id === stage);
  if (!item) return null;
  const name = `inside stage ${stage}'s area`;
  if (!item.builds?.length) {
    return { name, result: "the stage names nothing it builds, so the run's files cannot be checked against an area", ok: null, source: "verified" };
  }
  const area = stageArea(item.builds, plan);
  const gone = area.unknown.length ? `; ${area.unknown.join(", ")} ${area.unknown.length === 1 ? "is" : "are"} no longer in the plan` : "";
  if (!area.paths.length) {
    return { name, result: `what it builds (${item.builds.join(", ")}) says nowhere its code lives`, ok: null, source: "verified", note: `give the planned process an \`at\` folder${gone}` };
  }
  const { outside } = areaFiles(changedFiles, area);
  const where = area.paths.join(", ");
  if (!outside.length) {
    return { name, result: `all ${changedFiles.length} changed file${changedFiles.length === 1 ? "" : "s"} under ${where}`, ok: true, source: "verified", ...(gone ? { note: gone.slice(2) } : {}) };
  }
  return {
    name, result: `${outside.length} of ${changedFiles.length} changed file${changedFiles.length === 1 ? "" : "s"} outside ${where}`, ok: false, source: "verified",
    note: `outside: ${outside.slice(0, 8).join(", ")}${outside.length > 8 ? ` and ${outside.length - 8} more` : ""} (not wrong in itself: what to read first)${gone}`,
  };
}
