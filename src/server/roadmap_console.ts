// THE ROADMAP FROM A CONVERSATION (2026-10-27, PLAN-M-PLANFLOW C5, "the
// conversation as the console"). Two MCP tools (src/mcp/roadmap_tool.ts): the
// roadmap read as text (its stages in order, who builds each and why, what
// the zero-token check warns), and a stage PREPARED for building. Preparing
// starts nothing: a Claude Code stage opens in the Agent Manager with its
// task, a Python stage opens the roadmap panel, and a person presses Start or
// Run roadmap. A model may propose the work; a person starts it, as at every
// other door here (the Agent Manager's Start, MCP vibegraph_start_work_run).

import type { BuildPlan } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { stageBuilder, builderWords, type StageBuilderId } from "./stage_builder.ts";

type LanguageOf = (file: string) => { id: string; label: string } | null;
export interface ConsoleInputs {
  roadmap: BuildPlan | null; pending: BuildPlan | null; plan: Plan | null; files: readonly string[]; languageOf: LanguageOf;
  /** the roadmap check's flags (roadmap_check.ts), when it could run */
  flags?: ReadonlyArray<{ stage: string | null; level: string; text: string }>;
}

export function roadmapText(i: ConsoleInputs): string {
  const r = i.roadmap ?? i.pending;
  if (!r) return "No roadmap yet. It is drafted in the roadmap panel once the plan scope is agreed (vibegraph_plan_scope).";
  const built = r.items.filter((x) => x.status === "built").length;
  const lines = [`Roadmap (${i.roadmap ? `approved${r.ratifiedAt ? ` ${r.ratifiedAt.slice(0, 10)}` : ""}` : "a PROPOSAL: a person approves it in the roadmap panel"}): ${r.items.length} stage(s), ${built} built.`, ""];
  r.items.forEach((it, n) => {
    const who = stageBuilder(it, i.files, i.languageOf, i.plan);
    lines.push(`${n + 1}. ${it.id} [${it.status}] ${it.capability}`);
    lines.push(`   built by ${builderWords(who.builder)} (${who.chosen ? "chosen on the roadmap" : `default: ${who.why}`})${it.builds?.length ? `; builds ${it.builds.join(", ")}` : ""}${it.needs.length ? `; needs ${it.needs.join(", ")}` : ""}`);
    for (const f of (i.flags ?? []).filter((x) => x.stage === it.id && x.level === "warn")) lines.push(`   check: ${f.text}`);
  });
  const general = (i.flags ?? []).filter((x) => x.stage === null && x.level === "warn");
  if (general.length) lines.push("", ...general.map((f) => `check: ${f.text}`));
  lines.push("", "To build a stage, call vibegraph_build_stage: it prepares the stage, and the person presses Start (Claude Code) or Run roadmap (the Python builder). It starts nothing itself.");
  return lines.join("\n");
}

export type Prepared = { text: string; ready: { stage: string; builder: StageBuilderId } } | { error: string };

export function prepareStage(i: ConsoleInputs, stage: unknown): Prepared {
  if (!i.roadmap) return { error: i.pending ? "the roadmap is a proposal: a person approves it in the roadmap panel first" : "no approved roadmap" };
  const it = i.roadmap.items.find((x) => x.id === stage);
  if (!it) return { error: `no stage ${String(stage).slice(0, 80)}; the stages are ${i.roadmap.items.map((x) => x.id).join(", ")}` };
  if (it.status === "built") return { error: `${it.id} is already built` };
  if (it.status === "drafting" || it.status === "gated") return { error: `${it.id} is being built now (${it.status})` };
  const missing = it.needs.filter((n) => i.roadmap!.items.find((x) => x.id === n)?.status !== "built");
  if (missing.length) return { error: `${it.id} needs ${missing.join(", ")} built first` };
  const who = stageBuilder(it, i.files, i.languageOf, i.plan);
  return who.builder === "claude-code"
    ? { ready: { stage: it.id, builder: who.builder }, text: `Stage ${it.id} is ready in the Agent Manager with its task (Claude Code: ${who.why}). Nothing has started: the person presses Start there, and their Accept at the end marks the stage built.` }
    : { ready: { stage: it.id, builder: who.builder }, text: `Stage ${it.id} is built by the Python builder (${who.why}); the roadmap panel is open. Nothing has started: the person presses Run roadmap, and accepts each increment at its gate.` };
}
