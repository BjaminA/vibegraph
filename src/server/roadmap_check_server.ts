// The roadmap check's inputs, read for the running app (src/server/roadmap_check.ts):
// the plan, every software spec, the stated rules and the plan's policies, the
// code's third-party tools, functions, files and languages, and the
// configuration names the project declares. The roadmap itself comes from the
// panel (a pending draft is not on disk yet), so it is validated here.

import { loadPlan } from "./plan_store.ts";
import { listSpecs } from "./software_store.ts";
import { loadConstraints } from "./constraint_store.ts";
import { readEnvDeclarations } from "./env_declarations.ts";
import { checkRoadmap, type RoadmapCheckInput, type RoadmapCheckResult } from "./roadmap_check.ts";
import { loadScope } from "./plan_scope_store.ts";
import { projectSources } from "./project_sources.ts";

export interface RoadmapCheckCtx {
  root: string;
  /** the live parse, project-relative */
  files: Record<string, { nodes?: Array<{ type?: string; name?: string }> }>;
  languageOf: (file: string) => { label: string } | null;
  tools: Array<{ tool: string; origin: string }>;
}

function validRoadmap(x: unknown): RoadmapCheckInput["roadmap"] | null {
  const r = x as { description?: unknown; items?: unknown };
  if (!r || typeof r.description !== "string" || !Array.isArray(r.items) || r.items.length > 200) return null;
  const items = [];
  for (const it of r.items as Array<Record<string, unknown>>) {
    if (!it || typeof it.id !== "string" || typeof it.capability !== "string" || !Array.isArray(it.needs)) return null;
    const builds = Array.isArray(it.builds) ? it.builds.filter((b): b is string => typeof b === "string").slice(0, 12) : undefined;
    const groundedBy = Array.isArray(it.groundedBy) ? it.groundedBy.filter((b): b is string => typeof b === "string").slice(0, 8) : undefined;
    items.push({ id: it.id, capability: it.capability.slice(0, 2000), needs: it.needs.filter((n): n is string => typeof n === "string"), groundedIn: typeof it.groundedIn === "string" ? it.groundedIn : null, ...(builds ? { builds } : {}), ...(groundedBy ? { groundedBy } : {}), status: "pending" as const });
  }
  return { description: r.description.slice(0, 20_000), items };
}

/** The strings a rule's checkable half names (a function, a guard, a tool). */
function targetsOf(checks: unknown[]): string[] {
  const out: string[] = [];
  for (const c of checks) for (const k of ["target", "guard", "tool"]) { const v = (c as Record<string, unknown> | null)?.[k]; if (typeof v === "string") out.push(v.split(/[.:/]/).pop() ?? v); }
  return out;
}

export function roadmapCheckFor(roadmap: unknown, ctx: RoadmapCheckCtx): RoadmapCheckResult | { error: string } {
  const r = validRoadmap(roadmap);
  if (!r) return { error: "not a roadmap: a description and items, each with an id, a capability and needs" };
  const plan = loadPlan(ctx.root);
  const rules: RoadmapCheckInput["rules"] = [];
  for (const c of loadConstraints(ctx.root)) {
    const p = c.policy;
    rules.push({
      id: c.id, text: c.text, targets: targetsOf([c.check, ...(c.checks ?? [])].filter(Boolean)),
      ...(p && (p.rule === "forbid" || p.rule === "replace-with") ? { forbid: { tool: p.tool, ...(p.with ? { with: p.with } : {}) } } : {}),
    });
  }
  for (const p of plan?.policies ?? []) if (p.status !== "dropped" && p.status !== "promoted") rules.push({ id: `plan:${p.id}`, text: p.text, targets: targetsOf(p.check ? [p.check] : []) });
  const languages: Record<string, number> = {};
  const functions: RoadmapCheckInput["functions"] = [];
  for (const [file, ir] of Object.entries(ctx.files)) {
    const l = ctx.languageOf(file);
    if (l) languages[l.label] = (languages[l.label] ?? 0) + 1;
    for (const n of ir.nodes ?? []) if (n.type === "function_def" && typeof n.name === "string") functions.push({ name: n.name, file });
  }
  let envDeclared: string[] = [];
  try { envDeclared = readEnvDeclarations(ctx.root).map((d) => d.name); } catch { /* none readable */ }
  const scope = (loadScope(ctx.root)?.lines ?? []).filter((l) => l.status === "agreed").map((l) => ({ id: l.id, kind: l.kind, text: l.text, ...(l.plan ? { plan: l.plan } : {}) }));
  // what a stage's quote may rest on now (sources.ts): the roadmap's description and the agreed scope
  const sources = projectSources(ctx.root, { description: r.description, kinds: ["description", "scope"] });
  return checkRoadmap({
    roadmap: r, plan, rules, functions, languages, envDeclared, scope, sources,
    files: Object.keys(ctx.files),
    specs: listSpecs(ctx.root).map((s) => ({ tool: s.tool, packages: s.identity.packages, ratified: s.status === "ratified" })),
    tools: ctx.tools.filter((t) => t.origin === "third-party" || t.origin === "unknown").map((t) => t.tool),
  });
}
