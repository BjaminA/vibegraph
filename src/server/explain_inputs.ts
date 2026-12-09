// E8 (PLAN-M-EXPLAIN.md, 2026-12-08): what the Explain page reads, gathered
// once for the CLI, the export and the viewer, so the three cannot disagree.
// Every input is a slice VibeGraph already keeps; nothing here calls a model.
import type { ArchModelRecord } from "../shared/protocol";
import type { Plan, PlanReconcile } from "../shared/plan_types";
import type { ExplainInputs } from "./explain_page.ts";
import { loadPlan } from "./plan_store.ts";
import { reconcilePlan } from "./plan_reconcile.ts";
import { planOnMap } from "./plan_map_md.ts";
import { loadObserved } from "./observed_store.ts";
import { statedFacts } from "./stated_facts.ts";
import { briefWithStaleness, loadBrief } from "./brief_store.ts";
import { briefInputs } from "./brief_inputs.ts";
import { deriveSchedules } from "./derived_schedules.ts";
import { findModelCalls } from "./model_calls.ts";
import { readInfraManifests } from "./infra_manifests.ts";
import { loadConstraints } from "./constraint_store.ts";

export interface ExplainEnv {
  files: Record<string, unknown>;
  entryPoints: ReadonlyArray<{ id: string; kind: string; label: string; file: string }>;
}

/** The page's inputs. `architecture` is the store-applied map; pass the plan
 *  and its reconcile when the caller already has them. */
export function explainInputs(root: string, title: string, env: ExplainEnv, stack: unknown, architecture: ArchModelRecord,
  pre: { plan?: Plan | null; rec?: PlanReconcile | null } = {}): ExplainInputs {
  const plan = pre.plan !== undefined ? pre.plan : loadPlan(root);
  let rec = pre.rec ?? null;
  if (plan && pre.rec === undefined) { try { rec = reconcilePlan(plan, env as never, stack as never, root); } catch { rec = null; } }
  const observed = loadObserved(root);
  let model = architecture;
  try { model = (plan && !plan.closed ? planOnMap(architecture, plan, rec, observed)?.model : null) ?? architecture; } catch { model = architecture; }
  const briefRec = loadBrief(root);
  let brief = briefRec.ratified ?? null;
  try { brief = briefWithStaleness(briefRec, briefRec.ratified?.spec ? briefInputs(root, architecture).facts : null) ?? null; } catch { /* unmarked rather than missing */ }
  const files = Object.keys(env.files);
  let schedules: ExplainInputs["schedules"] = [];
  try { schedules = deriveSchedules({ root, rootAbs: root, files, facts: readInfraManifests(root).facts, irs: env.files as never }); } catch { schedules = []; }
  let modelCalls: ExplainInputs["modelCalls"] = [];
  try { modelCalls = findModelCalls(env.files as never); } catch { modelCalls = []; }
  return {
    title, files, entryPoints: env.entryPoints, model, plan, rec, brief, facts: statedFacts(root), observed,
    schedules, modelCalls, constraints: loadConstraints(root) as never,
  };
}
