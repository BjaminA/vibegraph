// "Suggest the objective" from the Plan panel (2026-10-26, from field use: a
// person planning a new app had to write the objective cold, while
// `plan draft --direction`, which reads the project's own prose and proposes
// one, was reachable only from a terminal). One model call over the same
// documents and gate as the CLI's (plan_draft.ts planDraftOutcome): the
// objective lands as the "Proposed objective: …" question the panel's Adopt
// sets, with principles and process names as proposals, each quoting its
// source. The press is a person's, so with no plan yet it starts one, as
// `plan observe` does, and saves it only once the draft lands.

import { loadPlan, savePlan } from "./plan_store.ts";
import { applyPlanOps } from "./plan_ops.ts";
import { ratifiedSpecs, readSources } from "./software_store.ts";
import { buildPlanDraftPrompt, planDraftOutcome } from "./plan_draft.ts";
import { autonomousMode } from "./autonomy.ts";
import { textSources } from "./sources.ts";
import { unconfirmedNote } from "./doc_trust.ts";
import { OBSERVED_OBJECTIVE } from "./plan_observe.ts";
import { OBJECTIVE_QUESTION } from "../shared/plan_types.ts";
import { projectProse, projectKnowledge, DIRECTION_HINT } from "../../scripts/cli/project_prose.mjs";

export interface DirectionRunResult { ok: boolean; error?: string; detail?: string }

export async function planDirectionRun(root: string, run: (prompt: string) => Promise<string | null>, step: (text: string) => void = () => {}): Promise<DirectionRunResult> {
  let plan = loadPlan(root);
  if (!plan) {
    const r0 = applyPlanOps(null, [{ op: "set-objective", text: OBSERVED_OBJECTIVE }, { op: "add", section: "open", item: { text: OBJECTIVE_QUESTION } }], "human");
    if (r0.error || !r0.plan) return { ok: false, error: r0.error ?? "the plan could not be started" };
    plan = r0.plan;
  }
  const docs = [...projectProse(root), ...projectKnowledge(root)];
  const specs = ratifiedSpecs(root);
  // 2026-10-27: the project's documents count once a person confirms them (doc_trust.ts)
  const unconfirmed = unconfirmedNote(root);
  if (!docs.length && !specs.length) return { ok: false, error: unconfirmed ? `nothing confirmed to read: ${unconfirmed}` : "there is nothing to read: no README, CLAUDE.md, HANDOVER.md, docs/ or commit subjects, and no ratified software spec. State the objective yourself" };
  if (unconfirmed) step(unconfirmed);
  step(`reading ${docs.length} document${docs.length === 1 ? "" : "s"}${specs.length ? ` and ${specs.length} software spec${specs.length === 1 ? "" : "s"}` : ""}: ${docs.map((d) => d.ref).slice(0, 4).join(", ")}${docs.length > 4 ? ", …" : ""}`);
  const reply = await run(buildPlanDraftPrompt(plan, specs, docs, DIRECTION_HINT));
  if (reply === null) return { ok: false, error: "the model returned nothing; nothing was written" };
  // 2026-10-27: as named sources (sources.ts), so each item records which one it quotes
  const texts = [...textSources(docs, "doc"), ...specs.flatMap((s) => textSources(readSources(root, s), "spec", s.tool))];
  const out = planDraftOutcome(plan, reply, texts, { autonomous: autonomousMode(root) });
  if ("error" in out) return { ok: false, error: out.error };
  const saved = savePlan(root, out.plan);
  if (saved.error) return { ok: false, error: saved.error };
  const objective = out.plan.open.some((q) => q.text.startsWith("Proposed objective:"));
  return { ok: true, detail: `${objective ? "an objective proposed: adopt it under the plan's questions. " : "no objective the documents support. "}${out.lines[0].replace(/^plan rev \d+: /, "")}${unconfirmed ? `. ${unconfirmed}` : ""}` };
}
