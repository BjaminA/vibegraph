// WHO BUILDS A ROADMAP STAGE (2026-10-27, PLAN-M-PLANFLOW C5; Ben: "all
// followup", the plan's recommendation taken). Two builders exist: the
// roadmap's own Python builder (a changeset through the verification floor,
// one gate per increment; it writes Python only) and the Agent Manager's
// Claude Code session (any language, the hooks checking every edit, the
// person's Accept at the end). A stage may name one (`builder`, a person's
// choice on the roadmap row); otherwise the default is read from the code:
//
//   claude-code  its folders (stage_area.ts) hold code that is not Python, it
//                builds a planned frontend with no Python in its folders, or
//                the project has code and none of it is Python
//   python       otherwise (its folders hold Python, or there is no code yet)
//
// Pure and import-light: the run loop (server.ts) and the roadmap row
// (RoadmapPanel.tsx) read the same answer.

import type { BuildPlanItem } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { stageArea } from "./stage_area.ts";
import { underPrefix } from "./plan_modules.ts";

export type StageBuilderId = "python" | "claude-code";
export const STAGE_BUILDERS: readonly StageBuilderId[] = ["python", "claude-code"];
export interface StageBuilder { builder: StageBuilderId; chosen: boolean; why: string }
type LanguageOf = (file: string) => { id: string; label: string } | null;

export function stageBuilder(item: Pick<BuildPlanItem, "builder" | "builds">, files: readonly string[], languageOf: LanguageOf, plan: Plan | null): StageBuilder {
  if (item.builder) return { builder: item.builder, chosen: true, why: "chosen on the roadmap" };
  const area = stageArea(item.builds, plan).paths;
  const inArea = area.length ? files.filter((f) => area.some((p) => underPrefix(f, p))) : [];
  const langs = inArea.map(languageOf).filter((l): l is { id: string; label: string } => !!l);
  const other = langs.find((l) => l.id !== "python");
  if (other) return { builder: "claude-code", chosen: false, why: `its folders hold ${other.label}` };
  const frontend = (plan?.processes ?? []).find((p) => p.status !== "dropped" && p.kind === "frontend" && (item.builds ?? []).includes(p.id));
  if (frontend && !langs.length) return { builder: "claude-code", chosen: false, why: `it builds the frontend ${frontend.id}` };
  const coded = files.map(languageOf).filter(Boolean);
  if (coded.length && !coded.some((l) => l!.id === "python")) return { builder: "claude-code", chosen: false, why: "the project has no Python" };
  return { builder: "python", chosen: false, why: langs.length ? "its folders hold Python" : coded.length ? "a Python project" : "no code yet: the builder starts it in Python" };
}

export const builderWords = (b: StageBuilderId) => (b === "python" ? "the Python builder" : "Claude Code");

/** A person's choice on the roadmap row: a builder, or null for the default. */
export function setStageBuilder<P extends { items: BuildPlanItem[] }>(plan: P, itemId: unknown, builder: unknown): { plan: P } | { error: string } {
  if (typeof itemId !== "string" || !plan.items.some((i) => i.id === itemId)) return { error: "no such stage" };
  if (builder !== null && !STAGE_BUILDERS.includes(builder as StageBuilderId)) return { error: "a builder is python or claude-code (null: the default)" };
  const items = plan.items.map((i) => {
    if (i.id !== itemId) return i;
    const { builder: _was, ...rest } = i;
    return builder ? { ...rest, builder: builder as StageBuilderId } : rest;
  });
  return { plan: { ...plan, items } };
}
