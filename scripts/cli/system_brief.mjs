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
// Every box gets a scope: a full one for a silent box, a purpose line (what
// it is for) for the rest. Silent boxes past the first call's are scoped in
// batches in the same run; --only scopes runs just the batches (any box with
// no scope yet); --stale re-drafts the stale lines AND the stale scopes.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { buildStackIndex } from "../../src/server/stack.ts";
import { buildCrossingIndex } from "../../src/server/crossings.ts";
import { archModelForEnvelope } from "../../src/server/arch_envelope.ts";
import { briefInputs, briefEstimate, staleScopeBoxes } from "../../src/server/brief_inputs.ts";
import { buildBriefPrompt } from "../../src/server/brief_prompt.ts";
import { parseBrief } from "../../src/server/brief_validate.ts";
import { loadBrief, saveBrief, proposeBrief, decideBrief, sectionSummary, briefWithStaleness, allLines } from "../../src/server/brief_store.ts";
import { BRIEF_SECTIONS, BRIEF_SCOPE_BATCHES } from "../../src/shared/brief_types.ts";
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
import { agentAnswersItself, inSessionAutonomous, whoDecidesText } from "../../src/server/autonomy.ts";

export const SYSTEM_BRIEF_USAGE = `brief codebase [<root>] [--estimate] [--dry-run] [--only spec|groups|scopes|path] [--stale] [--note "<correction>"]… [--reply <file>] [--skip-groups] [--anyway]
                                  THE BRIEF: one model call (SPENDS TOKENS; --estimate says how many first) writes the system's
                                  function / method / key features, names, what each box does (a purpose line for every box, a full scope
                                  for the silent ones, in batches in the same run) and a start-here path — cited,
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
    lines.push(`a full brief: ≈ ${e.calls} call${e.calls === 1 ? "" : "s"}, ~${Math.round(e.tokens / 1000)}k input tokens (${e.silent} silent box(es) to scope, a purpose line for ${e.purposes} more); the reply adds a few thousand`);
    return done(0);
  }
  const rec = loadBrief(absRoot);
  // B13 — brief again with notes: the person's corrections, stated input the model must answer
  const notes = [].concat(values.note ?? []).filter((n) => typeof n === "string" && n.trim());
  const asks = (inp) => inp.facts.silent.length + (inp.facts.purposeBoxes?.length ?? 0);

  // the calls this run makes: { only, inp, restate?, what }
  const runs = [];
  if (values.stale) {
    // --stale: the ratified lines and scopes whose code changed, each a small call
    const staleLines = staleBriefLineList(rec, briefInputs(absRoot, model, { only: "spec", pending: rec.proposed, notes }).facts);
    const staleScopes = staleScopeBoxes(absRoot, model);
    if (!staleLines.length && !staleScopes.length) { lines.push("no ratified line or scope of the Brief is stale"); return done(0); }
    // 2026-10-12 — a SCOPED pack: only what those lines rest on, not the project
    if (staleLines.length) runs.push({ only: "spec", restate: staleLines.map((l) => l.text), what: `re-briefing ${staleLines.length} stale line${staleLines.length === 1 ? "" : "s"}`,
      inp: briefInputs(absRoot, model, { only: "spec", pending: rec.proposed, notes, focus: staleFocus(model, staleLines) }) });
    if (staleScopes.length) runs.push({ only: "scopes", what: `re-scoping ${staleScopes.length} stale box${staleScopes.length === 1 ? "" : "es"} (${staleScopes.slice(0, 4).join(", ")}${staleScopes.length > 4 ? ", …" : ""})`,
      inp: briefInputs(absRoot, model, { only: "scopes", pending: rec.proposed, rescope: staleScopes }) });
    if (values.estimate) {
      for (const r of runs) lines.push(`${r.what}: 1 call, ~${Math.round(r.inp.facts.estimate / 1000)}k input tokens; the reply is a few lines`);
      return done(0);
    }
  } else {
    const inp = briefInputs(absRoot, model, { only, pending: rec.proposed, notes });
    if (only === "scopes" && !asks(inp)) { lines.push("every box has a scope already (pending or ratified)"); return done(0); }
    runs.push({ only, inp, what: "the brief" });
  }
  for (const r of runs) for (const e of r.inp.errors) messages.push(`vocabulary: ${e}`);
  if (values["dry-run"]) {
    for (const r of runs) lines.push(buildBriefPrompt(r.inp.facts, r.inp.vocab, r.inp.opVocab, { only: r.only, skipGroups, guidance: values.guidance, restate: r.restate, current: currentSpec(rec), absolutes: r.inp.absolutes }));
    return done(0);
  }
  // 2026-11-03 (M-DECLARED.2): count what the model will be given first (evidence_check.ts);
  // in autonomous mode a saved reply spends tokens as a spawn would, so the same gate
  const short = values.anyway || (values.reply && !agentAnswersItself(absRoot, env)) ? null : evidenceShort(evidenceOf(absRoot, envelope));
  if (short) { messages.push(...short); return done(4); }

  /** One call: prompt, reply, the gate, stored PROPOSED. Returns an exit code. */
  const draft = (r, batch) => {
    const now = loadBrief(absRoot);
    const prompt = buildBriefPrompt(r.inp.facts, r.inp.vocab, r.inp.opVocab, { only: r.only, skipGroups, guidance: values.guidance, restate: r.restate, current: currentSpec(now), absolutes: r.inp.absolutes });
    let text, label = "saved reply";
    if (values.reply && !batch) text = readFileSync(resolve(values.reply), "utf-8");
    else {
      messages.push(`asking a model — this SPENDS TOKENS: ~${Math.round(r.inp.facts.estimate / 1000)}k input tokens${batch ? ` (scopes batch ${batch})` : ""}, ${r.inp.facts.boxes.size} boxes, ${r.inp.facts.silent.length} silent box(es) to scope, ${r.inp.facts.purposeBoxes?.length ?? 0} purpose line(s)`);
      const s = spawnClassifier({ prompt, model: values.model, cwd: absRoot, env });
      if (!s.ok) { messages.push(s.error); return 3; }
      text = s.text; label = s.model;
    }
    const parsed = parseBrief(text, r.inp.facts, r.inp.vocab, r.inp.opVocab, { model: label, only: r.only, absolutes: r.inp.absolutes });
    if (!parsed.brief) { messages.push(parsed.error ?? "the reply was not a usable brief"); return 3; }
    if (r.restate) parsed.brief.restates = r.restate;
    const next = proposeBrief(now, parsed.brief, r.only);
    if (r.restate && next.proposed) next.proposed.restates = r.restate;
    saveBrief(absRoot, next);
    const p = next.proposed;
    if (batch) {
      const got = parsed.brief.scopes.filter((x) => !x.purposeOnly).length;
      lines.push(`  scopes batch ${batch}: ${got} scope(s), ${parsed.brief.scopes.length - got} purpose line(s), ${parsed.brief.refused.length} refused`);
      return 0;
    }
    lines.push(`brief PROPOSED in .vibegraph/brief.json (from ${label}):`);
    for (const s of BRIEF_SECTIONS) { const t = sectionSummary(p, s); if (t) lines.push(`  ${s}: ${t}`); }
    for (const l of allLines(parsed.brief.spec)) lines.push(`    [${l.words.join(", ")}] ${l.text}${l.cites.length ? ` (${l.cites.length} citation${l.cites.length === 1 ? "" : "s"})` : " (INFERRED — no citation)"}`);
    if (parsed.brief.refused.length) lines.push(`  refused ${parsed.brief.refused.length}:`, ...parsed.brief.refused.slice(0, 12).map((x) => `    ${x.item}: ${x.reason}`));
    if (parsed.brief.omitted.length) lines.push(`  left out: ${parsed.brief.omitted.slice(0, 4).join("; ")}`);
    if (allLines(p.spec).length) lines.push(...reviewText(reviewBrief(p.spec, r.inp.facts, { omitted: p.omitted, absolutes: r.inp.absolutes, scheme: p.scheme })).map((x) => `  ${x}`));
    return 0;
  };

  for (const r of runs) { const code = draft(r, 0); if (code) return done(code); }
  // 2026-12-09 — the rest in the SAME run: the silent boxes past the first
  // call's, in batches (each repeats the facts pack; a batch also asks any
  // purpose line still missing). Purpose lines alone are not worth a call: the
  // main call asked for them all. A batch that scopes nothing new ends it.
  // A saved reply is one call.
  if (!values.reply && !values.stale && (!only || only === "scopes")) {
    let asked = "";
    for (let b = 1; b <= BRIEF_SCOPE_BATCHES; b++) {
      const inp = briefInputs(absRoot, model, { only: "scopes", pending: loadBrief(absRoot).proposed });
      const ask = [...inp.facts.silent, ...(inp.facts.purposeBoxes ?? [])].join(",");
      if (!inp.facts.silent.length || ask === asked) { if (ask) lines.push(`  ${asks(inp)} box(es) the model left unscoped: \`brief codebase --only scopes\` asks again`); break; }
      asked = ask;
      const code = draft({ only: "scopes", inp }, b);
      if (code) return done(code);
    }
  } else if (values.reply && !values.stale) {
    const left = asks(briefInputs(absRoot, model, { only: "scopes", pending: loadBrief(absRoot).proposed }));
    if (left) lines.push(`  ${left} box(es) still without a scope: \`brief codebase --only scopes\` (a saved reply is one call)`);
  }
  lines.push(`  decide: vibegraph-knowledge brief codebase ratify|reject [section], or the inbox — ${whoDecidesText(inSessionAutonomous(absRoot, env), "a person's step", "yours in autonomous mode: ratify what the code or documents bear out, reject the rest")}`);
  return done(0);
}

const currentSpec = (rec) => (rec.proposed && allLines(rec.proposed.spec).length ? rec.proposed.spec : rec.ratified?.spec ?? null);
