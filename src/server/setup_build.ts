// THE BUILDING SEQUENCE (2026-10-27, PLAN-M-PLANFLOW C4; Ben: "do c4"): the
// setup's one step list (setup_state.ts) carried past "a plan" through the
// steps that take a plan to built code, each with its state, the facts behind
// it, its commands and the panel that acts on it:
//
//   plan          what the next piece of work is for: the objective, principles
//   architecture  the planned processes, agreed (described, drafted, agreed)
//   scope         the plan scope, agreed (in / out / done when / assumes)
//   roadmap       the roadmap, approved (build-plan.json)
//   build         its stages built
//
// One order for the setup guide, the app's "Next", `vibegraph-knowledge setup`
// and /vibegraph-setup, so building is one surface instead of the Plan panel,
// the describe bar, the architecture gate and the roadmap panel each holding a
// part; each step still opens the panel that acts on it, and no panel changed.
// A step whose turn has not come is "later" and says what it waits for. On a
// codebase that exists, a step nobody has started is offered ("optional"),
// never "next": a plan with an objective and no processes is a whole plan.

import type { SetupCommand, SetupStep } from "./setup_state.ts";
import { loadPlan } from "./plan_store.ts";
import { OBSERVED_OBJECTIVE } from "./plan_observe.ts";
import { loadScope } from "./plan_scope_store.ts";
import { scopeState } from "../shared/plan_scope_types.ts";
import { loadBuildPlan } from "./build_plan.ts";

const cmd = (run: string, who: SetupCommand["who"], why: string, spends = false): SetupCommand => ({ run: `vibegraph-knowledge ${run}`, who, why, ...(spends ? { spends } : {}) });
const list = (xs: string[], n = 6) => `${xs.slice(0, n).join(", ")}${xs.length > n ? ", …" : ""}`;

/** `first`: the project has no code yet, so this sequence is the setup's main
 *  path (counted, and first); otherwise it comes after the setup, not counted. */
export function buildSteps(root: string, opts: { first?: boolean } = {}): SetupStep[] {
  const first = !!opts.first;
  const base = { core: first, ...(first ? {} : { after: true }) };
  const steps: SetupStep[] = [];
  const waitFor = (id: SetupStep["id"], title: string, what: string): SetupStep => ({ id, title, status: "later", ...base, facts: [what], commands: [], now: { text: "", panel: null } });
  // not started: the main path with no code yet, an offer after the setup otherwise
  const unstarted = first ? "todo" as const : "optional" as const;

  // ── plan: what the next piece of work is for ──
  const plan = loadPlan(root);
  const objective = plan?.objective && plan.objective !== OBSERVED_OBJECTIVE ? plan.objective : null;
  const proposedObjective = (plan?.open ?? []).filter((q) => q.text.startsWith("Proposed objective:"));
  const agreedRules = (plan?.policies ?? []).filter((p) => p.status === "agreed" || p.status === "promoted");
  const proposedPrinciples = (plan?.policies ?? []).filter((p) => p.status === "proposed");
  const title = "A plan for what you build next";
  const drafted = "proposes the objective and 3–7 principles from the project's prose, the Brief and the specs, each quoted";
  steps.push(proposedObjective.length || proposedPrinciples.length
    ? { id: "plan", title, status: "waiting", ...base,
      facts: [...(objective ? [`objective: ${objective}`] : []), ...(proposedObjective.length ? ["a proposed objective waits for a person"] : []), ...(proposedPrinciples.length ? [`${proposedPrinciples.length} proposed principle(s) wait for a person`] : [])],
      // adopting a proposal is one step that also closes it (the live run's
      // session told the person to retype it with set-objective, which left the
      // proposal open)
      commands: [cmd("plan review", "either", "every proposal on one page"),
        ...(proposedObjective.length ? proposedObjective.slice(0, 2).map((q) => cmd(`inbox agree objective:${q.id}`, "you", `adopt ${q.id} as the objective (or Adopt in the Plan panel)`)) : [cmd("plan edit '{\"op\":\"set-objective\",\"text\":\"…\"}'", "you", "state the objective yourself, one concrete line")]),
        cmd("plan agree policies <id>", "you", "a principle the project keeps"), cmd("plan promote <id>", "you", "a principle with a check becomes a rule that is enforced")],
      now: { text: proposedObjective.length ? "Adopt the plan's objective and agree its principles" : "Agree the plan's principles", panel: "plan" } }
    // no plan. Starting it is a person's step (the live run's session drafted,
    // was told "no plan yet", and tried `plan init "placeholder"`, refused). With
    // no code yet, describing what to build starts it (the describe bar).
    : !plan
      ? first
        ? { id: "plan", title, status: "todo", ...base,
          facts: ["describe what you want to build: the description starts the plan, and an architecture drafted from it waits for you to agree"],
          commands: [cmd("plan init \"<objective>\"", "you", "or start the plan with the objective yourself, one concrete line")],
          now: { text: "Describe what you want to build", panel: "describe" } }
        : { id: "plan", title, status: "optional", ...base,
          facts: ["after the setup: what the next piece of work is for, and the processes, threads, stores and principles it adds, checked against the code as it is built"],
          commands: [cmd("plan observe", "you", "starts the plan from the code (zero tokens); the objective is left for the draft"),
            cmd("plan init \"<objective>\"", "you", "or start it with the objective yourself, one concrete line"),
            cmd("plan draft --direction", "claude", `once the plan exists: ${drafted}`, true)],
          now: { text: "Plan what you build next", panel: "plan" } }
      : objective
        ? { id: "plan", title, status: "done", ...base, facts: [`objective: ${objective}`, `${agreedRules.length} principle(s) agreed, ${agreedRules.filter((p) => p.status === "promoted").length} promoted to enforced rules`], commands: [], now: { text: "", panel: "plan" } }
        // the plan exists with its objective left open: set by an edit, never `plan init`
        : { id: "plan", title, status: "todo", ...base, facts: ["the plan is started; its objective is not stated"],
          commands: [cmd("plan draft --direction", "claude", drafted, true), cmd("plan edit '{\"op\":\"set-objective\",\"text\":\"…\"}'", "you", "or state it yourself, one concrete line")],
          now: { text: "State what the plan is for", panel: "plan" } });

  // ── architecture: the planned processes, agreed ──
  const archTitle = "The architecture: the processes it is made of";
  const procs = (plan?.processes ?? []).filter((p) => p.status !== "dropped");
  const agreedProcs = procs.filter((p) => p.status === "agreed");
  const proposedProcs = procs.filter((p) => p.status === "proposed");
  if (!plan) steps.push(waitFor("architecture", archTitle, "after the plan is started"));
  else if (proposedProcs.length) steps.push({ id: "architecture", title: archTitle, status: "waiting", ...base,
    facts: [`${proposedProcs.length} proposed process(es) wait for you: ${list(proposedProcs.map((p) => p.id))}`, ...(agreedProcs.length ? [`${agreedProcs.length} agreed`] : [])],
    commands: [cmd("plan review", "either", "every proposal on one page"), cmd("plan agree processes <id>", "you", "a process the work adds (or the architecture gate, or the Plan panel)")],
    now: { text: "Agree the planned architecture", panel: "plan" } });
  else if (agreedProcs.length) steps.push({ id: "architecture", title: archTitle, status: "done", ...base,
    facts: [`${agreedProcs.length} process(es) agreed: ${list(agreedProcs.map((p) => `${p.id}${p.at ? ` (${p.at})` : ""}`))}`], commands: [], now: { text: "", panel: "plan" } });
  else steps.push({ id: "architecture", title: archTitle, status: unstarted, ...base,
    facts: ["no planned process yet: what the work is made of, and where each part's code will live (`at`)"],
    commands: [cmd("plan draft --from <docs>", "claude", "drafts processes, boundaries and stores from documents, each quoted", true),
      cmd("plan edit '{\"op\":\"add\",\"section\":\"processes\",\"item\":{\"id\":\"api\",\"kind\":\"backend\",\"label\":\"API\",\"serves\":\"…\",\"at\":\"api/\"}}'", "either", "or name a process yourself (from Claude Code it is a proposal)")],
    now: first ? { text: "Describe what you want to build", panel: "describe" } : { text: "Plan the processes the work adds", panel: "plan" } });

  // ── scope: in, out, done when, assumes (agreed before a roadmap) ──
  const scopeTitle = "The plan scope: what is in, what is out, what done means";
  const scope = scopeState(loadScope(root));
  if (!agreedProcs.length) steps.push(waitFor("scope", scopeTitle, "after the architecture is agreed"));
  else if (scope.state === "agreed") steps.push({ id: "scope", title: scopeTitle, status: "done", ...base,
    facts: [`${scope.agreed} line(s) agreed${scope.stale ? `; ${scope.stale} STALE: what they cite changed` : ""}`], commands: [cmd("plan scope show", "either", "the scope, each line with who agreed it")], now: { text: "", panel: "roadmap" } });
  else if (scope.state === "proposed") steps.push({ id: "scope", title: scopeTitle, status: "waiting", ...base,
    facts: [scope.blocks ?? "lines wait for you"],
    commands: [cmd("plan scope show", "either", "each line with what it cites"), cmd("plan scope agree <line|all>", "you", "or Agree in the roadmap panel's scope card, or the inbox")],
    now: { text: scope.proposed ? "Agree the plan scope" : "Say what the plan scope builds: agree or add an \"in\" line", panel: "roadmap" } });
  else steps.push({ id: "scope", title: scopeTitle, status: unstarted, ...base,
    facts: ["a roadmap is drafted only from an agreed scope; the draft reads the plan, ratified specs, stated rules, the map and confirmed documents"],
    commands: [cmd("plan scope draft", "claude", "one model call; every line cites what it was shown, and waits for you", true), cmd("plan scope add <kind> \"<text>\"", "either", "or write a line yourself (from Claude Code it is a proposal)")],
    now: { text: "Draft the plan scope", panel: "roadmap" } });

  // ── roadmap: the stages, approved ──
  const roadmapTitle = "The roadmap: the stages that build it";
  const roadmap = loadBuildPlan(root);
  if (scope.state !== "agreed") steps.push(waitFor("roadmap", roadmapTitle, "after the plan scope is agreed"));
  else if (roadmap) steps.push({ id: "roadmap", title: roadmapTitle, status: "done", ...base,
    facts: [`${roadmap.items.length} stage(s)${roadmap.ratifiedAt ? `, approved ${roadmap.ratifiedAt.slice(0, 10)}` : ""}`], commands: [], now: { text: "", panel: "roadmap" } });
  else steps.push({ id: "roadmap", title: roadmapTitle, status: "todo", ...base,
    facts: ["drafted in the roadmap panel from the agreed scope, checked before you approve it"], commands: [],
    now: { text: "Draft the roadmap", panel: "roadmap" } });

  // ── build: the stages built ──
  const buildTitle = "Build: each stage, checked before it is accepted";
  if (!roadmap) steps.push(waitFor("build", buildTitle, "after the roadmap is approved"));
  else {
    const items = roadmap.items;
    const built = items.filter((i) => i.status === "built").length;
    const skipped = items.filter((i) => i.status === "skipped").length;
    const failed = items.filter((i) => i.status === "failed");
    if (failed.length) steps.push({ id: "build", title: buildTitle, status: "waiting", ...base,
      facts: [`${built} of ${items.length} stage(s) built`, ...failed.slice(0, 3).map((f) => `stage ${f.id} failed${f.failReason ? `: ${f.failReason}` : ""}`)],
      commands: [], now: { text: `Stage ${failed[0].id} failed: build it with Claude Code, or mark it built`, panel: "roadmap" } });
    else if (built + skipped === items.length) steps.push({ id: "build", title: buildTitle, status: "done", ...base,
      facts: [`all ${items.length} stage(s) built${skipped ? ` (${skipped} skipped)` : ""}`], commands: [cmd("plan check", "either", "the plan against the code: realised, drifted, not built")], now: { text: "", panel: "roadmap" } });
    else steps.push({ id: "build", title: buildTitle, status: "todo", ...base,
      facts: [`${built} of ${items.length} stage(s) built`], commands: [cmd("plan check", "either", "the plan against the code as it is built")],
      now: { text: built ? "Build the next stage" : "Run the roadmap", panel: "roadmap" } });
  }
  return steps;
}
