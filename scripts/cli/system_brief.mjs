// `vibegraph-knowledge brief codebase` (2026-10-08) — the Brief: one model call that
// writes the system's spec (function / method / key features), group changes,
// names, scopes for the boxes the code says little about, and a start-here
// path, every claim cited and vocabulary-checked, all PROPOSED until a person
// ratifies it (src/server/brief_*.ts).
//
//   brief codebase [<root>] [--estimate] [--dry-run] [--only spec|groups|scopes|path] [--stale] [--note "<text>"]… [--reply <file>] [--model <m>] [--guidance "<text>"]
//   brief codebase show [<root>]                           the pending and ratified brief, with the review sheet
//   brief codebase ratify|reject [<section>] [<root>]      a person's step
//
// THE ONE TOKEN-SPENDING STEP is the draft; it says so, and --estimate says
// how much first. (`brief <entry id>` is the thread brief, brief.mjs.)
// --only scopes runs the silent boxes not yet scoped, one
// batch per call, adding to the pending brief.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { briefInputs, briefEstimate } from "../../src/server/brief_inputs.ts";
import { buildBriefPrompt } from "../../src/server/brief_prompt.ts";
import { parseBrief } from "../../src/server/brief_validate.ts";
import { loadBrief, saveBrief, proposeBrief, decideBrief, sectionSummary, briefWithStaleness, allLines } from "../../src/server/brief_store.ts";
import { BRIEF_SECTIONS } from "../../src/shared/brief_types.ts";
import { reviewBrief, reviewText } from "../../src/server/brief_review.ts";
import { personName } from "../../src/server/person.ts";
import { isLifted } from "./autonomous.mjs";
import { groupsStep } from "../../src/server/brief_groups_first.ts";
import { reaffirmBrief, setBriefSync, staleBriefLineList, staleFocus } from "../../src/server/brief_sync.ts";
import { spawnClassifier } from "./classify.mjs";
import { runArchitecture } from "./architecture.mjs";
import { cliPath } from "./winpath.mjs";
import { archBaseline } from "../../src/server/arch_drift.ts";
import { applyArchStore } from "../../src/server/arch_store.ts";
import { readInfraManifests } from "../../src/server/infra_manifests.ts";
import { loadPlan } from "../../src/server/plan_store.ts";
import { evidenceOf, evidenceShort } from "../../src/server/evidence_check.ts";
import { inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";

export const SYSTEM_BRIEF_USAGE = `brief codebase [<root>] [--estimate] [--dry-run] [--only spec|groups|scopes|path] [--stale] [--note "<correction>"]… [--reply <file>] [--skip-groups] [--anyway]
                                  THE BRIEF: one model call (SPENDS TOKENS; --estimate says how many first) writes the system's
                                  function / method / key features, names, scopes and a start-here path — cited,
                                  vocabulary-checked, its data claims checked against the map, PROPOSED with a review sheet;
                                  GROUPS FIRST: with no settled groups the call is the architecture proposal (architecture
                                  --propose) — decide the groups, then draft again and the brief reads the codebase through
                                  them (--skip-groups: one call, as before);
                                  --note: brief again, the model must answer each correction (cited as note:<n>)
      brief codebase show [<root>]                      the pending brief and the ratified one (STALE lines marked)
      brief codebase ratify|reject [spec|groups|scopes|path] [<root>]   a person decides (all sections when none is named)
      brief codebase reaffirm [--line "<text>"]… [<root>]  a person: these STALE lines still hold (all stale ones when none
                                  is named) — their citations are stamped against the code as it is now; zero tokens
      brief codebase sync on|off [<root>]   a person: when the code a ratified line cites changes, the running app re-drafts
                                  the stale lines (one scoped call, at most one per 10 minutes) and keeps them PROPOSED`;

const ONLY = ["spec", "groups", "scopes", "path"];

export function runSystemBrief({ root, sub, section, values, pipeline, env = process.env }) {
  const absRoot = resolve(cliPath(root ?? "."));
  const lines = [], messages = [];
  const done = (exitCode = 0) => ({ lines, messages, exitCode });

  if (sub === "sync") {
    if (section !== "on" && section !== "off") { messages.push("brief codebase sync on|off"); return done(2); }
    lines.push(setBriefSync(absRoot, section === "on", isLifted() ? "agent" : personName(absRoot)).detail);
    return done(0);
  }
  if (sub === "ratify" || sub === "reject") {
    if (section && !BRIEF_SECTIONS.includes(section)) { messages.push(`no section ${section} — one of ${BRIEF_SECTIONS.join(", ")}`); return done(2); }
    // ratifying the groups starts drift from the map as it is now (read only when asked)
    const archBaselineNow = (store) => {
      const { envelope } = loadEnvelope(absRoot, values.envelope, pipeline ?? {}, { cache: true });
      const derived = archModelForEnvelope(envelope, buildStackIndex(envelope, absRoot), buildCrossingIndex(envelope), absRoot, undefined, { applyStore: false });
      return archBaseline(applyArchStore(derived, store), readInfraManifests(absRoot).facts, loadPlan(absRoot));
    };
    const r = decideBrief(absRoot, section ?? "all", sub, isLifted() ? "agent" : personName(absRoot), new Date(), { archBaseline: archBaselineNow, ...(isLifted() ? { via: "autonomous" } : {}) });
    (r.ok ? lines : messages).push(r.detail);
    return done(r.ok ? 0 : 1);
  }

  const { envelope } = loadEnvelope(absRoot, values.envelope, pipeline ?? {}, { cache: true });
  const model = archModelForEnvelope(envelope, buildStackIndex(envelope, absRoot), buildCrossingIndex(envelope), absRoot);

  if (sub === "reaffirm") {
    const r = reaffirmBrief(absRoot, briefInputs(absRoot, model).facts, isLifted() ? "agent" : personName(absRoot), [].concat(values.line ?? []).filter(Boolean));
    (r.ok ? lines : messages).push(r.detail);
    return done(r.ok ? 0 : 1);
  }
  if (sub === "show") {
    const rec = loadBrief(absRoot);
    const inpShow = briefInputs(absRoot, model, { notes: rec.proposed?.notes });
    if (rec.proposed) {
      lines.push(`PROPOSED (from ${rec.proposed.model}, ${rec.proposed.at.slice(0, 16)}):`);
      for (const s of BRIEF_SECTIONS) { const t = sectionSummary(rec.proposed, s); if (t) lines.push(`  ${s}: ${t}`); }
      for (const l of allLines(rec.proposed.spec)) lines.push(`    [${l.words.join(", ")}] ${l.text}${l.cites.length ? "" : " (INFERRED)"}`);
      if (rec.proposed.refused.length) lines.push(`  refused: ${rec.proposed.refused.length} item(s) — ${rec.proposed.refused.slice(0, 3).map((r) => `${r.item}: ${r.reason}`).join("; ")}`);
      if (allLines(rec.proposed.spec).length) lines.push(...reviewText(reviewBrief(rec.proposed.spec, inpShow.facts, { omitted: rec.proposed.omitted, absolutes: inpShow.absolutes, scheme: rec.proposed.scheme })).map((l) => `  ${l}`));
      lines.push("  decide: vibegraph-knowledge brief codebase ratify|reject [spec|groups|scopes|path]  (or the inbox)");
    }
    const r = briefWithStaleness(rec, inpShow.facts);
    if (r?.spec) {
      lines.push(`RATIFIED (by ${r.by}, ${r.at.slice(0, 10)}, from ${r.model}):`);
      for (const [t, part] of [["Function", "function"], ["Method", "method"], ["Key features", "feature"]]) {
        for (const l of r.spec[part]) lines.push(`  ${t}: ${l.text}${l.stale?.length ? `  [STALE: ${l.stale.join(", ")} changed]` : ""}`, ...(l.staleWhy ?? []).map((w) => `      ${w}`));
      }
      lines.push(...reviewText(reviewBrief(r.spec, inpShow.facts, { absolutes: inpShow.absolutes, scheme: r.scheme })).map((l) => `  ${l}`));
    }
    if (!rec.proposed && !r?.spec) lines.push("no brief yet — `vibegraph-knowledge brief codebase --estimate`, then `vibegraph-knowledge brief codebase`");
    return done(0);
  }

  if (values.only && !ONLY.includes(values.only)) { messages.push(`--only takes ${ONLY.join(", ")}`); return done(2); }
  // groups first (brief_groups_first.ts): unsettled groups are proposed alone, and decided, before the brief
  const gs = groupsStep(absRoot, loadBrief(absRoot), model, { only: values.only, stale: values.stale, skip: values["skip-groups"] === true });
  if (gs.step === "wait") { messages.push(gs.why); return done(1); }
  if (gs.step === "groups") {
    // 2026-10-21 — proposed the ONE way, the architecture proposal (`architecture
    // --propose`, arch_propose.ts): the derived map, the deployment files, the
    // docs and the plan, with rules a later box joins by. The Brief's own groups
    // section grouped worse on a real project (brief_groups_first.ts).
    lines.push(`groups first: ${gs.why}`);
    const arch = (opts) => runArchitecture({ root: absRoot, envelope: values.envelope, pipeline, action: "propose", model: values.model, env, anyway: values.anyway === true, ...opts });
    if (values.estimate) {
      const prompt = arch({ dryRun: true }).lines.join("\n");
      lines.push(`the groups: 1 call, ~${Math.round(prompt.length / 4000)}k input tokens (the architecture proposal); the Brief is a second call, once a person has decided them`);
      return done(0);
    }
    const r = arch({ replyFile: values.reply, dryRun: values["dry-run"] === true });
    lines.push(...r.lines.filter((l) => !l.startsWith("decide it:")));
    messages.push(...r.messages);
    if (r.exitCode === 0 && !values["dry-run"]) lines.push(`  decide them: vibegraph-knowledge architecture --ratify | --reject, or on the map — ${whoDecidesText(inSessionAutonomous(absRoot, env), "a person's step", "yours in autonomous mode: ratify what the code or documents bear out, reject the rest")}`, "  then draft the brief: `vibegraph-knowledge brief codebase` (it reads the codebase through the groups you agreed)");
    return done(r.exitCode);
  }
  if (gs.step === "brief" && gs.note) lines.push(`note: ${gs.note}`);
  const only = values.only;
  const skipGroups = gs.step === "brief" && gs.skipGroups;
  if (values.estimate && !values.stale) {
    const e = briefEstimate(absRoot, model);
    lines.push(`a full brief: ≈ ${e.calls} call${e.calls === 1 ? "" : "s"}, ~${Math.round(e.tokens / 1000)}k input tokens (${e.silent} silent box(es) to scope); the reply adds a few thousand`);
    return done(0);
  }
  const rec = loadBrief(absRoot);
  // B13 — brief again with notes: the person's corrections, stated input the model must answer
  const notes = [].concat(values.note ?? []).filter((n) => typeof n === "string" && n.trim());
  let inp = briefInputs(absRoot, model, { only: values.stale ? "spec" : only, pending: rec.proposed, notes });
  for (const e of inp.errors) messages.push(`vocabulary: ${e}`);
  if (only === "scopes" && !inp.facts.silent.length) { lines.push("every silent box is scoped already (pending or ratified)"); return done(0); }
  // --stale: re-brief only the ratified lines whose citations changed (a small call)
  let restate;
  if (values.stale) {
    const staleLines = staleBriefLineList(rec, inp.facts);
    restate = staleLines.map((l) => l.text);
    if (!restate.length) { lines.push("no ratified line of the Brief is stale"); return done(0); }
    // 2026-10-12 — a SCOPED pack: only what those lines rest on, not the project
    inp = briefInputs(absRoot, model, { only: "spec", pending: rec.proposed, notes, focus: staleFocus(model, staleLines) });
    if (values.estimate) {
      lines.push(`re-briefing ${restate.length} stale line${restate.length === 1 ? "" : "s"}: 1 call, ~${Math.round(inp.facts.estimate / 1000)}k input tokens (a scoped pack: only what those lines rest on); the reply is a few lines`);
      return done(0);
    }
  }
  const current = rec.proposed && allLines(rec.proposed.spec).length ? rec.proposed.spec : rec.ratified?.spec ?? null;
  const prompt = buildBriefPrompt(inp.facts, inp.vocab, inp.opVocab, { only: restate ? "spec" : only, skipGroups, guidance: values.guidance, restate, current, absolutes: inp.absolutes });
  if (values["dry-run"]) { lines.push(prompt); return done(0); }
  let text, label = "saved reply";
  if (values.reply) {
    // autonomous mode in a session: the agent's reply spends tokens as a spawn would, so the same evidence gate
    const short = values.anyway || !inSessionAutonomous(absRoot, env) ? null : evidenceShort(evidenceOf(absRoot, envelope));
    if (short) { messages.push(...short); return done(4); }
    text = readFileSync(resolve(values.reply), "utf-8");
  } else {
    // 2026-11-03 (M-DECLARED.2): count what the model will be given first (evidence_check.ts)
    const short = values.anyway ? null : evidenceShort(evidenceOf(absRoot, envelope));
    if (short) { messages.push(...short); return done(4); }
    messages.push(`asking a model — this SPENDS TOKENS: ~${Math.round(inp.facts.estimate / 1000)}k input tokens, ${inp.facts.boxes.size} boxes, ${inp.facts.silent.length} silent box(es) to scope`);
    const r = spawnClassifier({ prompt, model: values.model, cwd: absRoot, env });
    if (!r.ok) { messages.push(r.error); return done(3); }
    text = r.text; label = r.model;
  }
  const parsed = parseBrief(text, inp.facts, inp.vocab, inp.opVocab, { model: label, only: restate ? "spec" : only, absolutes: inp.absolutes });
  if (!parsed.brief) { messages.push(parsed.error ?? "the reply was not a usable brief"); return done(3); }
  if (restate) parsed.brief.restates = restate;
  const next = proposeBrief(rec, parsed.brief, restate ? "spec" : only);
  if (restate && next.proposed) next.proposed.restates = restate;
  saveBrief(absRoot, next);
  const p = next.proposed;
  lines.push(`brief PROPOSED in .vibegraph/brief.json (from ${label}):`);
  for (const s of BRIEF_SECTIONS) { const t = sectionSummary(p, s); if (t) lines.push(`  ${s}: ${t}`); }
  for (const l of allLines(parsed.brief.spec)) lines.push(`    [${l.words.join(", ")}] ${l.text}${l.cites.length ? ` (${l.cites.length} citation${l.cites.length === 1 ? "" : "s"})` : " (INFERRED — no citation)"}`);
  if (parsed.brief.refused.length) lines.push(`  refused ${parsed.brief.refused.length}:`, ...parsed.brief.refused.slice(0, 12).map((r) => `    ${r.item}: ${r.reason}`));
  if (parsed.brief.omitted.length) lines.push(`  left out: ${parsed.brief.omitted.slice(0, 4).join("; ")}`);
  if (inp.facts.silentRest.length && only !== "scopes") lines.push(`  ${inp.facts.silentRest.length} silent box(es) left for \`brief --only scopes\``);
  if (allLines(p.spec).length) lines.push(...reviewText(reviewBrief(p.spec, inp.facts, { omitted: p.omitted, absolutes: inp.absolutes, scheme: p.scheme })).map((l) => `  ${l}`));
  lines.push(`  decide: vibegraph-knowledge brief codebase ratify|reject [section], or the inbox — ${whoDecidesText(inSessionAutonomous(absRoot, env), "a person's step", "yours in autonomous mode: ratify what the code or documents bear out, reject the rest")}`);
  return done(0);
}
