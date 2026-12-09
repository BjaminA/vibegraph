// E5 (PLAN-M-EXPLAIN.md, 2026-12-08): the plan in the export. The Overlay the
// map draws (arch_plan.ts overlayModel) as prose: each planned item once, on
// the real box that realised it or as a planned box the code does not have
// yet, each planned boundary with its plan-check verdict and its edge grammar
// (status PLANNED, protection and interaction from its protocol, checks from
// its rules), and what has no place on the map. PLANNED throughout: it is the
// person's plan, not the code.
import type { ArchModelRecord } from "../shared/protocol";
import type { Plan, PlanReconcile } from "../shared/plan_types";
import { channelLines } from "../shared/edge_grammar.ts";
import { overlayModel, PLAN_ID } from "../webview/system/arch_plan.ts";
import { withObserved } from "./observed_map.ts";
import type { ObservedFile } from "./observed_store.ts";

export interface PlanOnMap { model: ArchModelRecord; md: string }

/** The overlay model and its page section; null when there is no plan. A
 *  planned line with a current observation about it reads OBSERVED (E6). */
export function planOnMap(real: ArchModelRecord, plan: Plan | null, rec: PlanReconcile | null, observed: ObservedFile | null = null, now: Date = new Date()): PlanOnMap | null {
  if (!plan) return null;
  const model = withObserved(overlayModel(real, plan, rec), observed, now);
  return { model, md: planMapMd(model, plan, rec) };
}

const label = (m: ArchModelRecord, id: string) => m.nodes.find((n) => n.id === id)?.label ?? id;

export function planMapMd(m: ArchModelRecord & { planUnplaced?: { rules: string[]; questions: string[]; boundaries: string[]; stages: string[] } }, plan: Plan, rec: PlanReconcile | null = null): string {
  const out = [
    `## The plan on the map (PLANNED, revision ${plan.revision})`,
    "",
    "The plan is the person's design, not the code. Each planned item appears once: on the real box that realised it, or as a planned box the code does not have yet.",
    ...(plan.objective ? ["", `Objective (STATED): ${plan.objective}`] : []),
  ];
  const realised = m.nodes.filter((n) => !n.id.startsWith(PLAN_ID) && n.plannedAs);
  if (realised.length) {
    out.push("", "### Realised by the code");
    for (const n of realised) out.push(`- ${n.plannedAs!.label} (${n.plannedAs!.id}) → ${n.label} — ${n.plannedAs!.verdict}`);
  }
  const ghosts = m.nodes.filter((n) => n.source === "planned");
  if (ghosts.length) {
    out.push("", "### Planned, not in the code yet");
    for (const n of ghosts) out.push(`- ${n.label} (${n.kind}${n.category ? `, ${n.category}` : ""}) — ${n.planVerdict ?? "unverified"}`);
  }
  const edges = m.edges.filter((e) => e.planBoundary);
  if (edges.length) {
    out.push("", "### Planned boundaries");
    for (const e of edges) {
      const f = rec?.findings.find((x) => x.section === "boundaries" && x.id === e.planBoundary);
      const v = ` — ${f?.verdict ?? "unverified"}${e.source === "planned" ? "" : " (drawn on the code's own line, its marks derived)"}`;
      out.push(`- ${e.planBoundary}: ${label(m, e.from)} → ${label(m, e.to)} · ${e.protocol}${v}${e.planCarries?.length ? ` · carries ${e.planCarries.join(", ")}` : ""}`);
      const c = e.channels ? { ...e.channels, interaction: { ...e.channels.interaction, opener: label(m, e.channels.interaction.opener) } } : null;
      for (const line of c ? channelLines(c) : []) out.push(`  - ${line}`);
      // on the code's own line the marks are derived; the plan's rules about it are said beside them
      if (e.source !== "planned") for (const r of e.planRules ?? []) out.push(`  - planned rule (PLANNED, not a check the code shows): ${r}`);
    }
  }
  const u = m.planUnplaced;
  const rest = u ? [...u.rules.map((r) => `rule ${r}`), ...u.questions.map((q) => `open question ${q}`), ...u.boundaries.map((b) => `boundary ${b}`), ...u.stages.map((s) => `stage ${s}`)] : [];
  if (rest.length) {
    out.push("", "### In the plan, with no place on the map");
    for (const r of rest) out.push(`- ${r}`);
  }
  return out.join("\n") + "\n";
}
