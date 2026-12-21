// THE SETUP (2026-10-20, Ben: "vibegraph initialise — group the architecture,
// create the brief, run software add on any bespoke software … suggest the
// overall project axioms … the user confirms … then the hooks"). One fixed
// order, read from the project's files at zero tokens, never a model:
//
//   software    a spec for each bespoke tool the code builds on (software_candidates.ts)
//   groups      the architecture groups — the Brief proposes them first
//   brief       the Brief: function, method, key features, names, a start-here path
//   rules       the rules the code must keep (harvested, drafted, ratified)
//   direction   optional: the patterns the code already follows, agreed or dropped
//   hooks       the four hooks in Claude Code, and proof they fired
// and after the setup, not counted in it (2026-10-27, PLAN-M-PLANFLOW C4: one
// sequence, setup_build.ts; with no code yet it comes FIRST and is counted):
//   plan          a plan for what is built next: its objective and principles
//   architecture  the planned processes, agreed
//   scope         the plan scope, agreed before a roadmap
//   roadmap       the roadmap, approved
//   build         its stages built
//
// The plan was step 5, "the objective and the project's principles", until
// 2026-10-21 (Ben: "do we need a plan at this point? … initialise all other
// steps first then suggest the user make a plan as the ultimate step"). On a
// codebase that exists, the ratified Brief already says what the system is for
// and reaches every session at its start; the rules and the direction are its
// axioms, read from the code and checked. A plan is the next piece of work, so
// it is offered once nothing in the setup is left.
//
// Specs come first because the Brief, the plan draft and the rule draft read
// them. Each step says its state (done / waiting for you / to do / optional /
// skipped / later), the facts behind it, and the exact commands — who may run each
// (a person; Claude; either) and which spend tokens. The CLI (`setup`), the
// Claude Code skill (/vibegraph-setup) and the app's "Next" line read this one
// order, so they never disagree about what comes next.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { StackIndexRecord } from "../shared/protocol.ts";
import type { NowPanel } from "../shared/now_wire.ts";
import { lastFires, type HookFire } from "../shared/hook_fires.ts";
import { AGENT_HOOK_FILES } from "../shared/agent_session.ts";
import { listSpecs } from "./software_store.ts";
import { specCoverage, thinSpecNote } from "./software_draft.ts";
import { softwareCandidates, type CandidateReport } from "./software_candidates.ts";
import { loadArchStore, ratifiedAt } from "./arch_store.ts";
import { loadBrief } from "./brief_store.ts";
import { loadConstraints, statedRules } from "./constraint_store.ts";
import { buildSteps } from "./setup_build.ts";
import { loadDirection, staleRules, type Candidate } from "./project_direction.ts";
import { cacheDirFor } from "../../scripts/cache_dir.mjs";
import { githubGranted, githubRef } from "./github_docs.ts";
import { ledgerHeadline, type CoverageLedger } from "../shared/coverage_ledger.ts";
import { droppedConstraints, findDuplicate } from "./constraint_store.ts";
import { backedUpRules } from "./rule_backup.ts";
import { ledgerSummary, type RuleLedger } from "./rule_ledger.ts";
import { decisionSharing, sharingAdvice } from "./stated_files.ts";
import { evidenceShort, type Evidence } from "./evidence_check.ts";
import { whoDecidesText } from "./autonomy.ts";

/** init.mjs's HOOK_MARKER, the word every installed hook command carries.
 *  Not imported: init.mjs → paths.mjs reads import.meta.url at load, which the
 *  server's CommonJS bundle does not have. test:setup pins the two equal. */
export const SETUP_HOOK_MARKER = "--vg-hook";

export type SetupStepId = "coverage" | "software" | "groups" | "brief" | "rules" | "direction" | "hooks" | "shared"
  // 2026-10-27 (PLAN-M-PLANFLOW C4): building it, setup_build.ts
  | "plan" | "architecture" | "scope" | "roadmap" | "build";
/** "later": its turn has not come, an earlier step comes first (2026-10-27) */
export type SetupStatus = "done" | "waiting" | "todo" | "optional" | "skipped" | "later";
export interface SetupCommand { run: string; who: "you" | "claude" | "either"; spends?: boolean; why: string }
export interface SetupStep {
  id: SetupStepId; title: string; status: SetupStatus; core: boolean;
  /** comes after the setup and is not counted in it (the plan) */
  after?: boolean;
  facts: string[]; commands: SetupCommand[];
  /** the app's one-line "Next", and the panel that acts on it (null: the map's Brief card, or the CLI) */
  now: { text: string; panel: NowPanel | null };
}
export interface SetupState {
  steps: SetupStep[];
  next: SetupStep | null;
  /** nothing in the setup is left: the step offered after it (the plan, not started) */
  after: SetupStep | null;
  done: number; of: number; software: CandidateReport | null;
}

// ── what a person set aside: .vibegraph/setup.json ─────────────────────
export interface SetupSkips { version: "1"; software: Record<string, { why: string; at: string }>; steps: Record<string, { why: string; at: string }> }
const SKIPS = join(".vibegraph", "setup.json");
export function loadSkips(root: string): SetupSkips {
  try {
    const raw = JSON.parse(readFileSync(join(root, SKIPS), "utf-8"));
    if (raw?.version === "1") return { version: "1", software: raw.software ?? {}, steps: raw.steps ?? {} };
  } catch { /* none yet */ }
  return { version: "1", software: {}, steps: {} };
}
export function saveSkips(root: string, s: SetupSkips): void {
  const p = join(root, SKIPS);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(s, null, 2) + "\n");
}
/** The steps a person may set aside (the core ones cannot be skipped: each is
 *  done once and says so when there is nothing to do). */
export const SKIPPABLE_STEPS: SetupStepId[] = ["direction", "coverage"];

const cmd = (run: string, who: SetupCommand["who"], why: string, spends = false): SetupCommand => ({ run: `vibegraph-knowledge ${run}`, who, why, ...(spends ? { spends } : {}) });

/** The setup's state. `stack` absent (a caller without the derived stack):
 *  the software step is left out rather than guessed. `census` (the direction
 *  census of the code now) lets the direction step name stale proposals. */
export function setupState(root: string, opts: { stack?: Pick<StackIndexRecord, "tools"> | null; census?: Candidate[] | null; ledger?: CoverageLedger | null; rules?: RuleLedger | null;
  /** 2026-10-27: how many source files were parsed; 0 = no code yet (the building steps come first) */
  codeFiles?: number;
  /** 2026-11-03: what a token-spending step would be given (evidence_check.ts); the CLI counts it */
  evidence?: Evidence | null;
  /** 2026-11-11 (h014): autonomous mode, so the waiting decisions are the agent's (setup.mjs passes it; the GUI does not) */
  auto?: boolean } = {}): SetupState {
  const forWhom = whoDecidesText(opts.auto === true, "a person", "you (autonomous mode)");
  const skips = loadSkips(root);
  const steps: SetupStep[] = [];
  let software: CandidateReport | null = null;

  // ── what was not read (optional, first: RC2) — everything below rests on what was ──
  if (opts.ledger) {
    const head = ledgerHeadline(opts.ledger);
    const title = "What VibeGraph did not read";
    const largest = [...opts.ledger.deferred.map((f) => `${f.file} (${f.lines} lines): ${f.reason}`), ...opts.ledger.notRead.map((g) => `${g.kind}: ${g.files} file(s), ${g.lines} lines`)].slice(0, 4);
    steps.push(skips.steps.coverage
      ? { id: "coverage", title, status: "skipped", core: false, facts: [`set aside: ${skips.steps.coverage.why}`], commands: [], now: { text: "", panel: "setup" } }
      : head
        ? { id: "coverage", title, status: "optional", core: false, facts: [head, ...largest],
          commands: [cmd("coverage", "either", "zero tokens: every file the walk saw, and why each one was or was not read"), cmd("setup skip coverage --why \"…\"", "either", "seen, and nothing there needs reading")],
          now: { text: "See what VibeGraph did not read", panel: "setup" } }
        : { id: "coverage", title, status: "done", core: false, facts: [`every code file the walk saw was read (${opts.ledger.parsed.files} files)`], commands: [], now: { text: "", panel: "setup" } });
  }

  // ── software ──
  if (opts.stack) {
    const specs = listSpecs(root);
    software = softwareCandidates(root, opts.stack, specs, skips.software);
    const drafts = specs.filter((s) => s.status !== "ratified");
    const ratified = specs.filter((s) => s.status === "ratified");
    const facts: string[] = [];
    const commands: SetupCommand[] = [];
    let status: SetupStatus = "done";
    let now: SetupStep["now"] = { text: "", panel: "plan" };
    if (drafts.length) {
      status = "waiting";
      facts.push(`draft spec${drafts.length === 1 ? "" : "s"} waiting for ${forWhom}: ${drafts.map((s) => s.tool).join(", ")}`);
      for (const s of drafts) {
        const cov = specCoverage(s);
        if (cov.thin) {
          facts.push(thinSpecNote(s.tool, cov));
          commands.push(cmd(`software add ${s.tool} ${s.sources.map((x) => `--from ${x.ref}`).join(" ")} --from <the API reference page>`, "claude", "re-draft with a fuller source; the thin draft is replaced", true));
        }
        commands.push(cmd(`software show ${s.tool}`, "either", "read it, every quote beside its rule"), cmd(`software ratify ${s.tool}`, "you", `nothing uses a spec until ${whoDecidesText(opts.auto === true, "a person ratifies it", "it is ratified")}`));
      }
      now = { text: `Ratify the software spec${drafts.length === 1 ? ` for ${drafts[0].tool}` : "s"}`, panel: "plan" };
    }
    // Not knowing what a package is comes first: its role decides whether it needs a spec.
    if (software.unclassified.length) {
      if (status === "done") status = "todo";
      const shown = software.unclassified.slice(0, 10).map((u) => u.name);
      facts.push(`${software.unclassified.length} package(s) the code calls that no table knows and nobody has classified: ${shown.join(", ")}${software.unclassified.length > shown.length ? ", …" : ""} — what each IS decides whether it needs a spec`);
      commands.push(cmd("classify --apply", "claude", "one model call files every unknown package under a role (a platform, a database… or a UI or utility library), each labelled a model's", true));
      if (!drafts.length) now = { text: `Classify the ${software.unclassified.length} package${software.unclassified.length === 1 ? "" : "s"} no table knows`, panel: "setup" };
    }
    if (software.candidates.length) {
      if (status === "done") status = "todo";
      const what = { platform: "a backend platform SDK", classified: "classified by a model", stated: "classified by a person", table: "a table knows its role — a spec adds its current API and rules" };
      for (const c of software.candidates) {
        const docs = c.docs.length ? `docs: ${c.docs[0].url} (from ${c.docs[0].from})` : "no docs source found — the person supplies one";
        facts.push(`${c.name} (${c.packages.join(", ")}) — ${c.kind === "table" ? `${c.role}; ${what.table}` : `${what[c.kind]}${c.kind === "platform" ? "" : ` as ${c.role}`}`}, called on ${c.calledOn} thread(s); ${docs}`);
        commands.push(cmd(`software add ${c.name} --from ${c.docs[0]?.url ?? "<its docs page or a file>"}`, "claude", "one model call; keeps only what the docs say, quoted", true));
      }
      // 2026-10-22 — docs in a GitHub repository: a private one needs the person's login (github_docs.ts)
      for (const owner of [...new Set(software.candidates.map((c) => (c.docs[0] ? githubRef(c.docs[0].url)?.owner : undefined)).filter((o): o is string => !!o))].filter((o) => !githubGranted(root, o))) {
        commands.push(cmd(`setup grant github ${owner}`, "you", `if a github.com/${owner} repository is private: read it with your GitHub login (gh, GITHUB_TOKEN)`));
      }
      if (software.more) facts.push(`and ${software.more} more candidate(s) — set aside or specified, they appear here in turn`);
      commands.push(cmd(`setup skip software <name> --why "<why it needs no spec>"`, "either", "a package the project uses in an ordinary way"));
      if (status === "todo" && !software.unclassified.length) now = { text: `Write a spec for ${software.candidates[0].name} — software the code builds on`, panel: "setup" };
    }
    if (status === "done") facts.push(ratified.length ? `${ratified.length} spec(s) ratified: ${ratified.map((s) => s.tool).join(", ")}` : "no bespoke software found: every package the code calls is one the tables or a classification already describe");
    if (software.skipped.length) facts.push(`set aside: ${software.skipped.map((s) => `${s.name} (${s.why})`).join(", ")}`);
    if (software.commands.length) facts.push(`also seen, commands no table knows (not held open): ${software.commands.map((c) => c.name).join(", ")}`);
    steps.push({ id: "software", title: "Software specs — what the code builds on, from its own docs", status, core: true, facts, commands, now });
  }

  // ── groups and the Brief ──
  const store = loadArchStore(root);
  const brief = loadBrief(root);
  const groupsAt = ratifiedAt(store);
  const proposedGroups = brief.proposed?.groups?.length ?? 0;
  steps.push(groupsAt
    ? { id: "groups", title: "Architecture groups", status: "done", core: true, facts: [`${store.groups.length} group(s), ratified${groupsAt.at ? ` ${groupsAt.at.slice(0, 10)}` : ""}`], commands: [], now: { text: "", panel: null } }
    : proposedGroups || store.proposal
      ? { id: "groups", title: "Architecture groups", status: "waiting", core: true, facts: [`${proposedGroups || store.proposal?.groups.length || 0} proposed group(s) wait for ${forWhom}`],
        // 2026-10-21: groups are proposed by the architecture proposal (brief_groups_first.ts);
        // a groups section of a Brief is still decided through the Brief
        commands: proposedGroups
          ? [cmd("brief codebase show", "either", "the proposal"), cmd("brief codebase ratify groups", "you", "or the Brief card on the map")]
          : [cmd("architecture", "either", "the map with the proposal drawn on it, zero tokens"), cmd("architecture --ratify", "you", "or Ratify on the map; --reject drops it")],
        now: { text: "Decide the proposed architecture groups", panel: null } }
      : opts.evidence && evidenceShort(opts.evidence)
        // 2026-11-03 (M-DECLARED.2): too little to draft from; supply it first, zero tokens
        ? { id: "groups", title: "Architecture groups", status: "todo", core: true,
          facts: [`no groups yet, and too little to draft them from: ${opts.evidence.documents} trusted document(s), ${opts.evidence.zones} data zone(s), ${opts.evidence.deployment} deployment fact(s)`],
          commands: [cmd("sources trust --tracked", "you", "trust the committed documents"), cmd("io-effects gaps", "either", "the reads and writes no catalogue entry covers"), cmd("schedule snapshot", "either", "what runs on a schedule"), cmd("brief codebase", "claude", "stops and says what is missing until there is more", true)],
          now: { text: "Give the groups something to draft from", panel: null } }
        : { id: "groups", title: "Architecture groups", status: "todo", core: true, facts: ["no groups yet: proposed first, from the derived map, the deployment files and the docs"],
        commands: [cmd("brief codebase --estimate", "either", "how many tokens it will take"), cmd("brief codebase", "claude", `proposes the groups, the same call as the map's Propose groups (${whoDecidesText(opts.auto === true, "a person decides them", "you decide them, autonomous mode")})`, true)], now: { text: "Propose the architecture groups (the Brief)", panel: null } });

  const proposedSpec = !!brief.proposed?.spec;
  steps.push(brief.ratified?.spec
    ? { id: "brief", title: "The Brief", status: "done", core: true, facts: [`ratified ${brief.ratified.at.slice(0, 10)}`], commands: [], now: { text: "", panel: null } }
    : proposedSpec
      ? { id: "brief", title: "The Brief", status: "waiting", core: true, facts: [`a drafted Brief waits for ${forWhom}`],
        commands: [cmd("brief codebase show", "either", "the draft and its review sheet"), cmd("brief codebase ratify", "you", "or the Brief card on the map")], now: { text: "Decide the drafted Brief", panel: null } }
      : { id: "brief", title: "The Brief", status: "todo", core: true, facts: [groupsAt ? "the groups are settled: the Brief reads the codebase through them" : "after the groups"],
        commands: [cmd("brief codebase", "claude", "function, method, key features, names, scopes and a start-here path, each cited", true)], now: { text: "Write the Brief", panel: null } });

  // ── rules ──
  const stated = statedRules(loadConstraints(root));
  // a rule the agent ratified in autonomous mode is in force, not waiting (h014); with the mode off none carries the stamp
  const settled = (c: { source: string; ratified?: { by?: string } }) => c.source === "human" || c.ratified?.by === "agent";
  const human = stated.filter(settled);
  const agent = stated.filter((c) => !settled(c));
  const changes = stated.reduce((n, c) => n + ((c as { proposals?: unknown[] }).proposals?.length ?? 0), 0);
  // RC5 — what became of the rules the project writes down, what a re-init lost, what could not be read
  const back = backedUpRules(root).filter((r) => !findDuplicate(stated, r.text));
  const dropped = droppedConstraints(root);
  const unread = (opts.rules?.counts["next-round"] ?? 0) + (opts.rules?.counts.queued ?? 0);
  const ruleFacts = [
    ...(opts.rules?.entries.length ? [ledgerSummary(opts.rules)] : []),
    ...(back.length ? [`${back.length} rule${back.length === 1 ? "" : "s"} ratified before ${back.length === 1 ? "is" : "are"} not in constraints.json`] : []),
    ...(dropped.length ? [`constraints.json holds ${dropped.length} entr${dropped.length === 1 ? "y" : "ies"} this version could not read: ${dropped.slice(0, 2).map((d) => `${d.id ?? "(no id)"} (${d.reason.slice(0, 80)})`).join("; ")}`] : []),
  ];
  const ruleCommands = [
    ...(back.length ? [cmd("constraints restore", "you", "see them, then --all or --take to put them back")] : []),
    ...(ruleFacts.length ? [cmd("constraints ledger", "either", "every written rule and what became of it")] : []),
  ];
  if (!agent.length && !changes && back.length && !human.length) {
    steps.push({ id: "rules", title: "Rules the code must keep", status: "waiting", core: true, facts: ruleFacts, commands: ruleCommands,
      now: { text: `Restore the ${back.length} rule${back.length === 1 ? "" : "s"} you ratified before`, panel: "rules" } });
  } else steps.push(agent.length || changes
    ? { id: "rules", title: "Rules the code must keep", status: "waiting", core: true,
      facts: [`${agent.length} rule(s) stated by a model wait for ${forWhom}${changes ? `; ${changes} proposed change(s) to stated rules` : ""}; ${human.length} ratified`, ...ruleFacts],
      commands: [cmd("constraints list", "either", "each with its reason and check"), cmd("constraints ratify <id>", "you", "or the Rules panel"), cmd("constraints remove <id>", "you", "a rule that is not one"), ...ruleCommands],
      now: { text: `${agent.length + changes} proposed rule${agent.length + changes === 1 ? " waits" : "s wait"} for you`, panel: "rules" } }
    : human.length
      ? { id: "rules", title: "Rules the code must keep", status: "done", core: true, facts: [`${human.length} ratified rule(s), ${human.filter((c) => c.check || c.checks?.length).length} with a check`, ...ruleFacts],
        commands: [...ruleCommands, ...(unread ? [cmd("constraints draft", "claude", `the next round: ${unread} written rule${unread === 1 ? "" : "s"} not proposed yet`, true)] : [])], now: { text: "", panel: "rules" } }
      : { id: "rules", title: "Rules the code must keep", status: "todo", core: true, facts: ["no stated rules yet", ...ruleFacts],
        commands: [cmd("constraints harvest", "either", "rule-shaped sentences in the project's own prose, zero tokens"),
          { run: "/vibegraph-rules", who: "claude", spends: true, why: "a Claude Code skill: states the real ones, each citing its sentence" },
          cmd("constraints draft", "claude", "rules from the architecture, each citing the facts it was shown", true), ...ruleCommands],
        now: { text: "State a rule the code must keep", panel: "rules" } });

  // ── direction (optional) ──
  const d = loadDirection(root);
  const dirProposed = d.rules.filter((r) => r.status === "proposed").length;
  const dirAgreed = d.rules.filter((r) => r.status === "agreed").length;
  // with the census now: a proposal the code no longer says is re-read before
  // anyone decides it (the live run offered "52 files use fetch through
  // lib/utils.ts" after the facts under it had become 4)
  const stale = opts.census ? [...staleRules(d, opts.census)].filter(([id]) => d.rules.find((r) => r.id === id)?.status === "proposed").map(([id]) => id) : [];
  steps.push(skips.steps.direction
    ? { id: "direction", title: "The direction the code already takes", status: "skipped", core: false, facts: [`set aside: ${skips.steps.direction.why}`], commands: [], now: { text: "", panel: "direction" } }
    : dirProposed
      ? { id: "direction", title: "The direction the code already takes", status: "waiting", core: false,
        facts: [`${dirProposed} proposed rule(s) read from the code wait for ${forWhom}`, ...(stale.length ? [`${stale.join(", ")}: read from the code as it was at the census, and the code says otherwise now — re-read before deciding`] : [])],
        commands: [...(stale.length ? [cmd("direction project census", "either", "zero tokens: re-reads the proposals from the code as it is now")] : []), cmd("direction project", "either", "each with its why"), cmd("direction project agree <id>", "you", "or the Direction panel")], now: { text: "Agree or drop the direction read from the code", panel: "direction" } }
      : dirAgreed || d.censusAt
        ? { id: "direction", title: "The direction the code already takes", status: "done", core: false, facts: [`${dirAgreed} agreed`], commands: [], now: { text: "", panel: "direction" } }
        : { id: "direction", title: "The direction the code already takes", status: "optional", core: false, facts: ["not read yet"],
          commands: [cmd("direction project census", "either", "zero tokens: funnels, guarded writes, agreed principles"), cmd("setup skip direction --why \"…\"", "either", "not wanted")],
          now: { text: "Read the project's direction from its code", panel: "direction" } });

  // ── hooks ──
  const hooks = hookState(root);
  // 2026-10-30, a field review: "done" needs a fire from a person's session; a
  // headless one (`claude -p`, an SDK) proves the hooks run, not that they reach the person
  steps.push(hooks.fired
    ? { id: "hooks", title: `Hooks in ${hooks.where}`, status: "done", core: true, facts: [`installed; last fired ${hooks.fired.slice(0, 16).replace("T", " ")}`],
      commands: [cmd("hook log", "either", "after a session: what each hook delivered, routed and caught")], now: { text: "", panel: null } }
    : hooks.headless
      ? { id: "hooks", title: `Hooks in ${hooks.where}`, status: "waiting", core: true, facts: [`installed; fired only from headless sessions (claude -p or an SDK), last ${hooks.headless.slice(0, 16).replace("T", " ")}`],
        commands: [cmd("doctor", "either", "installed, runnable from this side, fired?")], now: { text: `Start a ${hooks.where} session in the editor or a terminal to see the hooks fire there`, panel: null } }
    : hooks.installed
      ? { id: "hooks", title: `Hooks in ${hooks.where}`, status: "waiting", core: true, facts: [`installed, not fired since — they apply from the next ${hooks.where} session`],
        commands: [cmd("doctor", "either", "installed, runnable from this side, fired?")], now: { text: `Start a ${hooks.where} session to see the hooks fire`, panel: null } }
      : { id: "hooks", title: `Hooks in ${hooks.where}`, status: "todo", core: true, facts: ["not installed"],
        commands: [cmd("init --hooks", "you", "writes .claude/settings.local.json (per person, never committed)"), cmd("hook install --target wsl", "you", "instead, for a Windows Claude Code on a WSL project")],
        now: { text: "Install the hooks: vibegraph-knowledge init --hooks", panel: null } });

  // 2026-10-23: the decisions travel with the code only when git carries
  // them (stated_files.ts); not counted: it is a matter of the project's git
  const sharing = decisionSharing(root);
  const shareAdvice = sharingAdvice(sharing);
  if (sharing) steps.push(shareAdvice
    ? { id: "shared", title: "The decisions travel with the code", status: "optional", core: false, facts: [shareAdvice],
      commands: [cmd("doctor", "either", "says it again, with the rest of the set-up's health")], now: { text: sharing.ignored.length ? "Commit the decisions under .vibegraph/: the project's .gitignore ignores them" : "Commit the decisions under .vibegraph/", panel: null } }
    : { id: "shared", title: "The decisions travel with the code", status: "done", core: false, facts: [`${sharing.tracked.length} decision file(s) under .vibegraph/ are committed`], commands: [], now: { text: "", panel: null } });

  // ── building it: plan, architecture, scope, roadmap, build (setup_build.ts,
  // PLAN-M-PLANFLOW C4). After the setup and not counted, on a codebase that
  // exists; FIRST and counted when there is no code yet, where the steps that
  // read the code wait for some (they keep a decision that waits, though) ──
  if (opts.codeFiles === 0) {
    const reads = new Set<SetupStepId>(["software", "groups", "brief", "rules", "direction"]);
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (!reads.has(s.id) || s.status === "waiting") continue;
      steps[i] = { ...s, status: "later", core: false, facts: ["no code yet: this reads the code, so it comes once there is some"], commands: [], now: { text: "", panel: s.now.panel } };
    }
    steps.unshift(...buildSteps(root, { first: true }));
  } else steps.push(...buildSteps(root));

  const core = steps.filter((s) => s.core);
  const next = steps.find((s) => s.status === "waiting" || s.status === "todo") ?? null;
  // the one offer after the setup is the plan: once a plan exists, the rest of
  // building it is the plan's to take up (listed, each opened from its chip),
  // and the app's Now says to start a task until one of them is started
  const after = next ? null : steps.find((s) => s.after && s.status === "optional" && s.id === "plan") ?? null;
  return { steps, next, after, done: core.filter((s) => s.status === "done").length, of: core.length, software };
}

/** Are the hooks installed, and when did one last fire since? */
function hookState(root: string): { installed: boolean; fired: string | null; headless: string | null; where: string } {
  // 2026-12-21: in any agent's hook file (agent_session.ts); before, only Claude Code's was read,
  // so a project whose hooks were Codex's read "not installed"
  const has = AGENT_HOOK_FILES.map((h) => ({ label: h.label, path: join(root, ...h.file) })).filter((h) => {
    try { return readFileSync(h.path, "utf-8").includes(SETUP_HOOK_MARKER); } catch { return false; }
  });
  const where = has.length ? has.map((h) => h.label).join(" and ") : AGENT_HOOK_FILES[0].label;
  if (!has.length) return { installed: false, fired: null, headless: null, where };
  try {
    const since = Math.min(...has.map((h) => statSync(h.path).mtimeMs));
    const last = lastFires(JSON.parse(readFileSync(join(cacheDirFor(root), "hooks-fired.json"), "utf-8")) as Record<string, HookFire>, since);
    return { installed: true, fired: last.editor, headless: last.editor ? null : last.any, where };
  } catch { return { installed: true, fired: null, headless: null, where }; }
}
