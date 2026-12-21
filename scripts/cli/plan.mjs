// `plan …` (2026-09-30): the hypothetical project — a planned architecture,
// primary threads, stack, data boundaries and rules, kept in
// .vibegraph/plan.json apart from the real layer (src/server/plan_*.ts).
// Zero tokens. Whoever runs this command is a PERSON: items they add may be
// agreed, and only this command (or the Plan panel) agrees or promotes. An
// agent proposes through MCP (vibegraph_plan_edit), or here with `--as agent`.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { loadPlan, savePlan, demoteOrphanedPromotions } from "../../src/server/plan_store.ts";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { applyPlanOps, parsePlanOp } from "../../src/server/plan_ops.ts";
import { formatPlanMd } from "../../src/server/plan_render.ts";
import { reconcilePlan } from "../../src/server/plan_reconcile.ts";
import { proposeLayers } from "../../src/server/plan_layers.ts";
import { formatPlanAffected, planAffected } from "../../src/server/plan_affected.ts";
import { formatBacklog, planBacklog, reviewOps } from "../../src/server/plan_review.ts";
import { headText } from "./head_text.mjs";
import { workingTreeDelta } from "./check.mjs";
import { importGraph, workspacePackages } from "../../src/server/import_graph.ts";
import { promotePolicy } from "../../src/server/plan_promote.ts";
import { OBJECTIVE_QUESTION, PLAN_SECTIONS } from "../../src/shared/plan_types.ts";
import { actorOf, personRefusal } from "./actor.mjs";
import { autonomousMode } from "../../src/server/autonomy.ts";
import { fileSharing } from "../../src/server/stated_files.ts";
import { observeSkeleton, OBSERVED_OBJECTIVE } from "../../src/server/plan_observe.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { cliPath } from "./winpath.mjs";
import { PLAN_CAPS, PLAN_FIELD_LIMITS } from "../../src/shared/plan_types.ts";
import { staleQuotes } from "../../src/server/plan_grounding.ts";
import { planExportHtml, planExportMd } from "../../src/server/plan_export.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";

/** 2026-12-04 (plan feedback 8) — every limit an edit is checked against, said up front. */
export const PLAN_LIMITS_TEXT = [
  `caps (live items): processes ${PLAN_CAPS.processes}, boundaries ${PLAN_CAPS.boundaries}, stack ${PLAN_CAPS.stack}, threads ${PLAN_CAPS.threads}, policies ${PLAN_CAPS.policies}, open ${PLAN_CAPS.open}, stores ${PLAN_CAPS.stores}, principals ${PLAN_CAPS.principals}, flows ${PLAN_CAPS.flows}, modules ${PLAN_CAPS.modules}; primary steps per thread ${PLAN_CAPS.primarySteps}`,
  `field lengths (characters): id ${PLAN_FIELD_LIMITS.id}, label ${PLAN_FIELD_LIMITS.label}, at ${PLAN_FIELD_LIMITS.at}, host ${PLAN_FIELD_LIMITS.host}, protocol ${PLAN_FIELD_LIMITS.protocol}, a step ${PLAN_FIELD_LIMITS.step}, entry ${PLAN_FIELD_LIMITS.entry}, a rule's text ${PLAN_FIELD_LIMITS.ruleText} and why ${PLAN_FIELD_LIMITS.why}, serves and other one-line fields ${PLAN_CAPS.line}, a question ${PLAN_CAPS.question}, the objective ${PLAN_CAPS.objective}, groundedIn ${PLAN_FIELD_LIMITS.groundedIn}; carries up to ${PLAN_FIELD_LIMITS.carries} keys of ${PLAN_FIELD_LIMITS.carryKey}`,
];

export const PLAN_USAGE = `plan init "<objective>" | observe | show | check | export --md|--html [--out <file>] | edit '<op>' [--dry-run] | agree|drop <section> <id> | promote <rule id> | layers [--apply] | affected [--uncommitted] | review | close|reopen
                                  [--root <dir>] [--json] [--as agent]   the HYPOTHETICAL project (.vibegraph/plan.json): objective,
                                  processes, stack, data boundaries, primary threads, planned rules, open questions; zero tokens
                                  (except \`plan draft --from <docs>\`, which SPENDS TOKENS: items drafted from documents, each quoted).
                                  \`check\` compares it with the code (realised / drifted / not built); planned rules are advice
                                  until \`promote\` copies one into constraints.json`;

const HELP = `usage: vibegraph-knowledge ${PLAN_USAGE}

  init "<objective>"          start a plan (one line: what it is for)
  observe                     zero tokens: the direction the code already takes — its processes, who each runs as, the
                              stores and zones it touches — as PROPOSED items, each grounded in the fact it came from;
                              with no plan yet it starts one (a person's step) whose objective says it is not stated
  draft --direction           SPENDS TOKENS: from the project's own prose (README, CLAUDE.md, HANDOVER.md, docs/,
                              recent commit subjects) a model proposes the objective, 3–7 principles and names for the
                              observed boxes, each line quoting its source (--dry-run, --reply)
  draft --from <url|file> …   SPENDS TOKENS: a model drafts items from the documents and every ratified software
                              spec; a quote not in them drops the item; all land proposed (--dry-run, --reply)
  show [--json]               the plan, objective first
  check [--json]              the plan against the code: each item realised / drifted / not built
  export --md|--html [--out <file>] [--check]   one page to share (a PR, a stand-up): objective, a line per
                              process, boundaries, threads as arrows, rules and open questions with their status
                              (--check adds plan check's verdicts); written to --out, else printed
  edit '<op>' | --file <f>    apply one op (JSON) or a JSON array of them; sections: ${PLAN_SECTIONS.join(", ")}
                              a batch is checked whole: every refused op is listed with its place and the limit
                              it broke, and nothing is written; --dry-run checks it and writes nothing either way
                                {"op":"add","section":"threads","item":{"id":"POST /readings","entry":"route","serves":"…","primary":["validate","b1:insert"]}}
                                {"op":"update","section":"processes","id":"api","fields":{"at":"api/"}}
                                {"op":"update","section":"threads","id":"provision-tenant","fields":{"entryPoint":"bin/provision.ts"}}
                                {"op":"rename","section":"threads","from":"old id","to":"new id"}   (references follow)
                                {"op":"to-store","id":"db","reachedThrough":["@acme/store-client"]}   a db/cache process becomes a store
                              sections also: stores (shared resources) — see docs/guide/PLAN-ARCHITECTURE.md
                                {"op":"set-objective","text":"…"}
                              more fields: a process's \`at\` is its code folder (null while undecided) and \`host\`
                              where it runs; a tool's \`usedBy\` names the processes that use it; a rule's or a
                              question's \`about\` names one item or a list; a step "@p-wave:policy allows x" happens on p-wave
                              limits — ${PLAN_LIMITS_TEXT.join("\n                              ")}
  agree <section> <id>        a person agrees to a proposed item
  drop <section> <id>         drop an item (kept for the record)
  close open <qN> [--note "…"]   a person closes an answered question (kept under "Closed and dropped")
  drop open <qN> [--note "…"]    a person drops a question that is not needed (kept the same way)
  reopen open <qN>            a closed or dropped question is open again
  promote <rule id>           copy a planned rule into .vibegraph/constraints.json (human-stated), where it is checked and may gate
  review [--agree <s:id,…|all|s:*>] [--reject <…>]   every pending proposal on one page — a new item in full, a change to an
                              agreed item as a diff, the evidence for each; decide several at once (rejecting a change
                              restores the agreed version)
  affected [--uncommitted] [<file>…]   the plan items whose named steps, routers, access functions, rule
                              targets or entry points the change touches — and any name now GONE (renamed?)
  layers [--apply]            one LAYER rule per planned module, read off today's import graph ("rules imports only zod");
                              --apply adds them as proposed planned rules, to tighten and agree
  close | reopen              stop / resume sending the plan to hooked sessions
  --as agent                  record the edit as a model's proposal (what MCP does)`;

export function runPlan(args) {
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { root: { type: "string" }, json: { type: "boolean" }, note: { type: "string" }, file: { type: "string" }, as: { type: "string" }, "dry-run": { type: "boolean" }, md: { type: "boolean" }, html: { type: "boolean" }, out: { type: "string" }, check: { type: "boolean" }, apply: { type: "boolean" }, uncommitted: { type: "boolean" }, agree: { type: "string" }, reject: { type: "string" } } });
  } catch (e) { return { exitCode: 2, text: `${e.message}\n\n${HELP}\n` }; }
  const [sub, ...rest] = parsed.positionals;
  const root = resolve(cliPath(parsed.values.root ?? "."));
  // Claude Code running this is a model, whatever it asks for (actor.mjs).
  const by = parsed.values.as === "agent" ? "agent" : actorOf();
  // 2026-12-08: with the project's autonomous mode on, an agent's edits land
  // agreed, marked as the agent's (plan_ops.ts); a person may reject them
  const auto = by === "agent" && autonomousMode(root);
  const proposalWords = auto ? " (agreed by the agent: autonomous mode)" : " (as a proposal)";
  const done = (text, exitCode = 0) => ({ exitCode, text: text.endsWith("\n") ? text : `${text}\n` });
  const apply = (ops, { dry = false } = {}) => {
    const r = applyPlanOps(loadPlan(root), ops, by, undefined, { autonomous: auto });
    if (r.error) return done(`refused: ${r.error}`, 1);
    // 2026-12-04 (plan feedback 10): a quote an edit carries is checked against
    // the sources it names now, not only at the next `plan check`
    const touched = new Set(ops.flatMap((o) => (o.op === "add" ? [`${o.section}:${o.item?.id ?? o.item?.tool ?? ""}`] : o.op === "update" ? [`${o.section}:${o.id}`] : [])));
    const quoteNotes = staleQuotes(r.plan, root).filter((q) => touched.has(`${q.section}:${q.id}`))
      .map((q) => `note: ${q.section} ${q.id}: its quote ${q.state === "edited" ? "is from before this edit (quote it again, or set groundedIn to null)" : q.state === "gone" ? `rests on ${q.sources.join(", ")}, which is not there` : `is not in ${q.sources.join(", ")}`}`);
    if (dry) return done([`dry run — nothing written; it would make plan rev ${r.plan.revision}: ${r.changes.join("; ")}`, ...quoteNotes].join("\n"));
    const saved = savePlan(root, r.plan);
    if (saved.error) return done(`refused: ${saved.error}`, 1);
    return done([`plan rev ${r.plan.revision}: ${r.changes.join("; ")}${by === "agent" ? proposalWords : ""}`, ...quoteNotes].join("\n"));
  };

  if (!sub || sub === "help" || sub === "--help") return done(HELP, sub ? 0 : 2);
  if (sub === "observe") {
    // 2026-10-06 (M2) — the observed skeleton: zero tokens, every item proposed
    const existing = loadPlan(root);
    if (!existing && personRefusal() && !auto) return done(`refused: \`plan observe\` would START a plan — ${personRefusal()}`, 1);
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    // the map as a person stated it: a ratified name is the process label
    const model = archModelForEnvelope(envelope, buildStackIndex(envelope, root), buildCrossingIndex(envelope), root);
    const { ops, notes } = observeSkeleton(model, existing);
    let base = existing;
    if (!base) {
      const r0 = applyPlanOps(null, [{ op: "set-objective", text: OBSERVED_OBJECTIVE }, { op: "add", section: "open", item: { text: OBJECTIVE_QUESTION } }], auto ? "agent" : "human", undefined, { autonomous: auto });
      if (r0.error) return done(`refused: ${r0.error}`, 1);
      base = r0.plan;
    }
    if (!ops.length) { if (!existing) savePlan(root, base); return done(`nothing new observed${notes.length ? `\n${notes.join("\n")}` : ""}`); }
    // observed items are the agent's: agreed at once in autonomous mode
    const observedAuto = autonomousMode(root);
    const r = applyPlanOps(base, ops, "agent", undefined, { autonomous: observedAuto });
    if (r.error) return done(`refused: ${r.error}`, 1);
    const saved = savePlan(root, r.plan);
    if (saved.error) return done(`refused: ${saved.error}`, 1);
    const sharing = existing ? null : fileSharing(root, ".vibegraph/plan.json", "the plan");
    return done([`plan rev ${r.plan.revision}: observed from the code, zero tokens — ${ops.length} item(s) ${observedAuto ? "AGREED by the agent (autonomous mode: drop or reject what does not belong)" : "PROPOSED (agree the few that matter; the rest stays proposed)"}`,
      ...ops.map((o) => `  ${o.section} ${o.item.id ?? o.item.tool}: ${o.item.label ?? ""}${o.item.runsAs ? ` · runs as ${o.item.runsAs}` : ""}`), ...notes.map((n) => `  note: ${n}`),
      ...(existing ? [] : ["the objective is not stated: state it (plan edit '{\"op\":\"set-objective\",\"text\":\"…\"}') or draft it: plan draft --direction"]),
      ...(sharing ? [`note: ${sharing.text}`] : [])].join("\n"));
  }
  if (sub === "init") {
    if (!rest[0]) return done("plan init needs the objective, in one line", 2);
    if (loadPlan(root)) return done("a plan already exists — `plan show`, or change its objective with set-objective", 1);
    const r = apply([{ op: "set-objective", text: rest[0] }]);
    // 2026-10-26: say at once when git will not carry the plan
    const sharing = r.exitCode === 0 ? fileSharing(root, ".vibegraph/plan.json", "the plan") : null;
    return sharing ? { ...r, text: `${r.text}note: ${sharing.text}\n` } : r;
  }
  // A rule promoted into a constraint that has since gone is demoted first.
  const demoted = demoteOrphanedPromotions(root, new Set(loadConstraints(root).map((c) => c.id)));
  const plan = loadPlan(root);
  if (!plan) return done("no plan yet — start one: vibegraph-knowledge plan init \"<objective>\"", 1);
  if (demoted.length) process.stderr.write(`note: ${demoted.join(", ")} had been promoted into constraint(s) that no longer exist — planned rules again (agreed)
`);
  if (sub === "show") return done(parsed.values.json ? JSON.stringify(plan, null, 2) : formatPlanMd(plan));
  if (sub === "export") {
    // 2026-12-04 (plan feedback 13): one page to share, written where git carries it
    let rec = null;
    if (parsed.values.check) { const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true }); rec = reconcilePlan(plan, envelope, buildStackIndex(envelope, root), root); }
    const page = parsed.values.html ? planExportHtml(plan, rec) : planExportMd(plan, rec);
    if (!parsed.values.out) return done(page);
    const out = resolve(cliPath(parsed.values.out));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, page);
    const rel = relative(root, out).replace(/\\/g, "/");
    const inside = !!rel && !rel.startsWith("..");
    const sharing = inside && !rel.startsWith(".vibegraph/") ? fileSharing(root, rel, "the exported plan") : null;
    return done([`wrote ${inside ? rel : out}`,
      ...(rel.startsWith(".vibegraph/") ? ["note: .vibegraph/ is where VibeGraph keeps its own files; to share the page, write it to a tracked folder (docs/plan.md)"] : sharing?.level === "ignored" ? [`note: ${sharing.text}`] : [])].join("\n"));
  }
  if (sub === "check") {
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    const rec = reconcilePlan(plan, envelope, buildStackIndex(envelope, root), root);
    return done(parsed.values.json ? JSON.stringify(rec, null, 2) : formatPlanMd(plan, rec));
  }
  if (sub === "edit") {
    let raw;
    try { raw = JSON.parse(parsed.values.file ? readFileSync(parsed.values.file, "utf-8") : rest[0] ?? ""); }
    catch (e) { return done(`edit needs an op as JSON (or --file): ${e.message}`, 2); }
    const ops = [];
    for (const x of Array.isArray(raw) ? raw : [raw]) {
      const p = parsePlanOp(x);
      if (!p.ok) return done(`refused: ${p.error}`, 2);
      ops.push(p.op);
    }
    return apply(ops, { dry: !!parsed.values["dry-run"] });
  }
  // 2026-10-05 — a question is closed (answered) or dropped (not needed) by a
  // person, with an optional note, and kept on the record; reopen brings it back.
  if ((sub === "close" || sub === "drop" || sub === "reopen") && rest[0] === "open") {
    const id = rest[1];
    if (!id) return done(`${sub} open needs the question's id (q3)`, 2);
    const note = parsed.values.note;
    return apply([sub === "reopen" ? { op: "reopen-question", id } : { op: sub === "close" ? "close-question" : "drop-question", id, ...(note ? { note } : {}) }]);
  }
  if (sub === "agree" || sub === "drop") {
    const [section, id] = rest;
    if (!PLAN_SECTIONS.includes(section) || !id) return done(`${sub} needs a section (${PLAN_SECTIONS.join("|")}) and an id`, 2);
    return apply([{ op: sub, section, id }]);
  }
  if (sub === "review") {
    // Every pending proposal on one page, with its diff and its evidence.
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    const backlog = planBacklog(plan, reconcilePlan(plan, envelope, buildStackIndex(envelope, root), root), loadConstraints(root));
    const agree = (parsed.values.agree ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const reject = (parsed.values.reject ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    if (!agree.length && !reject.length) return done(parsed.values.json ? JSON.stringify(backlog, null, 2) : formatBacklog(backlog));
    if (by === "agent" && !auto) return done("refused: only a person decides a proposal (or the agent, in autonomous mode: `vibegraph-knowledge autonomous status`)", 1);
    const r = reviewOps(backlog, agree, reject);
    return r.error ? done(`refused: ${r.error}`, 1) : apply(r.ops);
  }
  if (sub === "affected") {
    // Which plan items name something this change touches — and which name is gone.
    let files = rest;
    if (parsed.values.uncommitted) {
      try { files = [...files, ...workingTreeDelta(root).entries.map((e) => e.file)]; }
      catch (e) { return done(`affected --uncommitted needs a git repository: ${e.message}`, 2); }
    }
    if (!files.length) return done("name the changed files, or pass --uncommitted", 2);
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    const impact = planAffected(plan, envelope.files, files, (f) => headText(root, f));
    return done(parsed.values.json ? JSON.stringify(impact, null, 2) : formatPlanAffected(impact));
  }
  if (sub === "layers") {
    // The import graph as it is today, as each module's starting layer rule.
    const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
    const p = proposeLayers(plan, importGraph(envelope.files, workspacePackages(root)));
    if (!parsed.values.apply || !p.ops.length) return done(`${p.lines.join("\n")}${p.ops.length ? "\n(add them as proposed planned rules with --apply)" : ""}`);
    const r = apply(p.ops);
    return r.exitCode ? r : done(`${p.lines.join("\n")}\n${r.text}`);
  }
  if (sub === "close" || sub === "reopen") return apply([{ op: sub }]);
  if (sub === "promote") {
    if (by === "agent" && !auto) return done("refused: only a person promotes a planned rule into constraints.json (or the agent, in autonomous mode: `vibegraph-knowledge autonomous status`)", 1);
    const r = promotePolicy(root, plan, rest[0], undefined, { agent: auto });
    return r.error ? done(`refused: ${r.error}`, 1) : done(r.message);
  }
  return done(`unknown plan subcommand: ${sub}\n\n${HELP}`, 2);
}
