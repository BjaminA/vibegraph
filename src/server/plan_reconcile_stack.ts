// The plan's STACK against the code (moved out of plan_reconcile.ts,
// 2026-12-04, plan feedback 1: "the two badges a reader trusts most" were
// wrong on a greenfield plan).
//
//   - A tool the plan says a process USES (`usedBy`, or a boundary from the
//     process to it) is realised only where THAT process's files reach it.
//     Used elsewhere in the project is said, never counted: an unrelated
//     integration that imports the same client is not the planned host.
//   - A ratified software spec's package names identify the tool, but they are
//     not project-wide evidence on their own: with no planned user, a match
//     only through a spec's package is reported, not realised.
//   - "drifted" means the code HAS the tool and reads it differently (its
//     role). Another tool in the same role is not a drift of this one: the
//     tool is not built, and the note names what fills the role today.

import type { Plan, PlanFinding, PlanTool } from "../shared/plan_types.ts";
import type { StackIndex } from "./stack.ts";
import { listSpecs } from "./software_store.ts";

type RealTool = StackIndex["tools"][number];

export interface StackNames {
  /** a planned tool's names: itself, its `via`, its spec's packages, a same-named store's `reachedThrough` */
  namesOf: (tool: string) => string[];
  /** the real stack records those names find */
  realOf: (tool: string) => RealTool[];
}

/** The planned processes that use a tool: `usedBy`, and the `from` end of every live boundary to it (or to a store reached through it). */
export function toolUsers(plan: Plan, t: PlanTool): string[] {
  const procs = new Set(plan.processes.filter((p) => p.status !== "dropped").map((p) => p.id));
  const storesVia = new Set((plan.stores ?? []).filter((s) => s.status !== "dropped" && (s.id === t.tool || s.reachedThrough.some((r) => r.toLowerCase() === t.tool.toLowerCase()))).map((s) => s.id));
  const out = new Set<string>((t.usedBy ?? []).filter((u) => procs.has(u)));
  for (const b of plan.boundaries) if (b.status !== "dropped" && (b.to === t.tool || storesVia.has(b.to)) && procs.has(b.from)) out.add(b.from);
  return [...out];
}

export function stackNames(plan: Plan, stack: StackIndex, root: string): StackNames & { viaWhy: Map<string, string>; fromSpec: (tool: string, name: string) => boolean } {
  const realTools = stack.tools.filter((t) => t.origin !== "project");
  const toolByName = new Map(realTools.map((t) => [t.tool.toLowerCase(), t]));
  const specs = listSpecs(root).filter((x) => x.status === "ratified");
  const viaWhy = new Map<string, string>();
  const specPkgs = new Map<string, Set<string>>();
  const namesOf = (tool: string) => {
    const spec = specs.find((x) => x.tool.toLowerCase() === tool.toLowerCase());
    const store = (plan.stores ?? []).find((x) => x.id.toLowerCase() === tool.toLowerCase() && x.status !== "dropped");
    const own = new Set([tool, ...(plan.stack.find((x) => x.tool === tool)?.via ?? []), ...(store?.reachedThrough ?? [])].map((n) => n.toLowerCase()));
    specPkgs.set(tool, new Set((spec?.identity.packages ?? []).map((p) => p.toLowerCase()).filter((p) => !own.has(p))));
    for (const pkg of spec?.identity.packages ?? []) viaWhy.set(`${tool}|${pkg.toLowerCase()}`, `its software spec names ${pkg}`);
    for (const r of store?.reachedThrough ?? []) if (!viaWhy.has(`${tool}|${r.toLowerCase()}`)) viaWhy.set(`${tool}|${r.toLowerCase()}`, `the store ${store!.id} is reached through it`);
    return [tool, ...(plan.stack.find((x) => x.tool === tool)?.via ?? []), ...(spec?.identity.packages ?? []), ...(store?.reachedThrough ?? [])];
  };
  const realOf = (tool: string) => namesOf(tool).map((n) => toolByName.get(n.toLowerCase())).filter((r): r is RealTool => !!r);
  const fromSpec = (tool: string, name: string) => { namesOf(tool); return specPkgs.get(tool)?.has(name.toLowerCase()) ?? false; };
  return { namesOf, realOf, viaWhy, fromSpec };
}

/** A set of files plus every project file they import, transitively (a workspace package included). */
export function importClosure(start: string[], graph: { from: string; to: string | null }[]): Set<string> {
  const next = new Map<string, string[]>();
  for (const e of graph) if (e.to) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const seen = new Set(start);
  const todo = [...start];
  while (todo.length) for (const t of next.get(todo.pop()!) ?? []) if (!seen.has(t)) { seen.add(t); todo.push(t); }
  return seen;
}

const files = (rs: RealTool[]) => [...new Set(rs.flatMap((r) => r.files))];
const some = (xs: string[], n = 3) => `${xs.slice(0, n).join(", ")}${xs.length > n ? `, +${xs.length - n} more` : ""}`;

/** The words of tool and package names, a trailing version number dropped ("wave4" → wave, "sqlite3" → sqlite). */
export function nameWords(names: string[]): Set<string> {
  return new Set(names.flatMap((n) => n.toLowerCase().split(/[^a-z0-9]+/)).map((w) => w.replace(/\d+$/, "")).filter((w) => w.length >= 3 && !GENERIC.has(w)));
}
// words that name a kind of package, not which one
const GENERIC = new Set(["client", "clients", "sdk", "api", "web", "core", "lib", "libs", "node", "server", "http", "https", "types", "utils", "common", "plugin", "cli", "app", "tools"]);
/** Roles whose tools all do one job, so any one may stand in for another; in
 *  the rest (platform, http-client, model-api, utility …) two tools are two
 *  different products, related only when their names are. */
const ONE_JOB_ROLES = new Set<string>(["db", "cache", "queue", "web-framework", "frontend", "test", "tensor"]);
/** Two names share a word, or a word of 4+ letters sits inside the other's (wave in wavehub). */
export function namedLike(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) for (const y of b) if (x === y || (x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y))) return true;
  return false;
}

/** One verdict per live planned tool. `owned` = each planned process's own files (null: nothing to look for). */
export function stackFindings(plan: Plan, stack: StackIndex, root: string, owned: Map<string, string[] | null>, names = stackNames(plan, stack, root), reach: (files: string[]) => Set<string> = (fs) => new Set(fs)): PlanFinding[] {
  const out: PlanFinding[] = [];
  const realTools = stack.tools.filter((t) => t.origin !== "project");
  const toolByName = new Map(realTools.map((t) => [t.tool.toLowerCase(), t]));
  const specs = listSpecs(root).filter((x) => x.status === "ratified");
  for (const t of plan.stack.filter((x) => x.status !== "dropped")) {
    const users = toolUsers(plan, t);
    const usersNote = users.length ? "" : " — used by no planned process (set `usedBy`, or a boundary to it, to say which; drop it if none)";
    const spec = specs.find((s) => s.tool.toLowerCase() === t.tool.toLowerCase());
    const extra: Partial<PlanFinding> = {
      ...(users.length ? { usedBy: users } : {}),
      ...(spec ? { spec: { rules: spec.rules.length, core: spec.rules.filter((r) => r.core).slice(0, 2).map((r) => `${r.id}: ${r.text}`), unknowns: (spec.unknowns ?? []).map((u) => `${u.id}: ${u.question}`) } } : {}),
    };
    const direct = toolByName.get(t.tool.toLowerCase());
    // every name it may be found under, and the ones that came only from a spec
    const all = names.realOf(t.tool);
    const add = (f: Omit<PlanFinding, "section" | "id">) => out.push({ section: "stack", id: t.tool, ...extra, ...f } as PlanFinding);
    if (users.length) {
      // Realised only from the files of the processes that use it.
      const mine = reach(users.flatMap((u) => owned.get(u) ?? []));
      const hits = all.filter((r) => r.files.some((f) => mine.has(f)));
      if (hits.length) {
        const where = files(hits).filter((f) => mine.has(f));
        if (direct && hits.includes(direct) && direct.role !== t.role && direct.role !== "unknown") { add({ verdict: "drifted", detail: `planned as ${t.role}; the code of ${users.join(", ")} reads it as ${direct.role} (${some(where)})` }); continue; }
        add({ verdict: "realised", detail: `${hits.some((r) => r !== direct) ? `reached through ${[...new Set(hits.map((r) => r.tool))].join(", ")}` : "used"} from ${users.join(", ")} in ${some(where)}`, tools: [...new Set(hits.map((r) => r.tool))] });
        continue;
      }
      const elsewhere = files(all);
      const unbuilt = users.filter((u) => !(owned.get(u) ?? []).length);
      add({ verdict: "not-built", detail: `not reached from ${users.join(", ")}${unbuilt.length === users.length ? ` (${unbuilt.length === 1 ? "it has" : "they have"} no code yet)` : ""}${elsewhere.length ? `; ${[...new Set(all.map((r) => r.tool))].join(", ")} is used elsewhere (${some(elsewhere)}), which is not counted` : ""}` });
      continue;
    }
    // No planned user: the project as a whole, but a spec's package alone is not evidence.
    const own = all.filter((r) => !names.fromSpec(t.tool, r.tool));
    const specOnly = all.filter((r) => names.fromSpec(t.tool, r.tool));
    if (own.length) {
      if (direct && own.includes(direct) && direct.role !== t.role && direct.role !== "unknown") { add({ verdict: "drifted", detail: `planned as ${t.role}; the code reads it as ${direct.role}${usersNote}` }); continue; }
      const why = [...new Set(own.map((r) => names.viaWhy.get(`${t.tool}|${r.tool.toLowerCase()}`)).filter(Boolean))];
      add({
        verdict: "realised",
        detail: `${direct && own.length === 1 && own[0] === direct ? `used in ${direct.files.length} file(s)${direct.role === "unknown" ? ` (no table knows its role; planned as ${t.role})` : ""}` : `reached through ${[...new Set(own.map((r) => r.tool))].join(", ")} (used in ${files(own).length} file(s))${why.length ? ` — ${why.join("; ")}` : ""}`}${usersNote}`,
        ...(own.some((r) => r !== direct) ? { tools: [...new Set(own.map((r) => r.tool))] } : {}),
      });
      continue;
    }
    if (specOnly.length) {
      add({ verdict: "not-built", detail: `not used as planned: its software spec names ${[...new Set(specOnly.map((r) => r.tool))].join(", ")}, used in ${some(files(specOnly))} — no planned process uses this tool, so a spec's package used elsewhere is not counted${usersNote}` });
      continue;
    }
    // 2026-12-07 (re-checked on a real plan): only a same-role tool NAMED like
    // this one is offered as a possible replacement; listing every one put the
    // GitHub CLI forward as a replacement for a platform it has nothing to do
    // with. In a role whose tools all do one job (a db, a cache) any of them
    // may stand in, so every one is still named (postgres planned, sqlite3 used).
    const same = realTools.filter((r) => r.role === t.role).map((r) => r.tool);
    const mine = nameWords([t.tool, ...(spec?.identity?.packages ?? [])]);
    const related = ONE_JOB_ROLES.has(t.role) ? same : same.filter((x) => namedLike(mine, nameWords([x])));
    const hint = !related.length ? (same.length ? `; the code's ${same.length} other ${t.role} tool(s) are not named like this one` : "")
      : ONE_JOB_ROLES.has(t.role) ? `; for ${t.role} the code has ${some(related, 4)} (say so if it replaces this one)`
      : `; for ${t.role} the code has ${some(related, 4)}, named like this one (say so if it replaces this one)`;
    add({ verdict: "not-built", detail: `not imported or called anywhere yet${hint}${usersNote}` });
  }
  return out;
}
