// The Brief on the live server (2026-10-08): the map's Brief card asks for the
// state, the estimate, a draft (the one token-spending step) and a person's
// decision. The same functions the CLI uses (brief_inputs / _prompt /
// _validate / _store); server.ts only routes the WS messages here.

import type { ArchModelRecord } from "../shared/protocol.ts";
import type { ArchBaseline, ArchStore } from "./arch_store.ts";
import { BRIEF_SECTIONS, type BriefBody, type BriefSection } from "../shared/brief_types.ts";
import { reviewBrief } from "./brief_review.ts";
import { gapDossier, gapList, gapPrompt, parseGapReply } from "./gap_explain.ts";
import { proposeClaim } from "./claim_store.ts";
import { linesReader } from "./node_scope.ts";
import { briefInputs, briefEstimate, staleScopeBoxes, type BriefInputs } from "./brief_inputs.ts";
import { buildBriefPrompt, type BriefOnly } from "./brief_prompt.ts";
import { groupsStep } from "./brief_groups_first.ts";
import { reaffirmBrief, setBriefSync, staleBriefLineList, staleFocus, syncDue, markSyncRun } from "./brief_sync.ts";
import { parseBrief } from "./brief_validate.ts";
import { loadBrief, saveBrief, proposeBrief, decideBrief, sectionSummary, briefWithStaleness, allLines } from "./brief_store.ts";
import { BRIEF_SCOPE_BATCHES } from "../shared/brief_types.ts";
import { modelNothingText } from "./model_failure_state.ts";

export interface BriefCtx {
  root: () => string | null;
  model: () => ArchModelRecord | null;
  claudeAvailable: () => boolean;
  run: (prompt: string) => Promise<string | null>;
  modelLabel: () => string;
  who: () => string;
  changed: () => void;
  /** the drift baseline a ratification of the groups starts from */
  archBaseline?: (store: ArchStore) => ArchBaseline | undefined;
}

/** What the card draws: the ratified spec (stale lines marked, with what
 *  changed), the pending sections, and the review sheet of each (B13). */
export function briefState(ctx: BriefCtx): Record<string, unknown> {
  const root = ctx.root(), model = ctx.model();
  if (!root) return { available: false, reason: "the Brief needs a project directory" };
  const rec = loadBrief(root);
  const p = rec.proposed;
  const inp = model ? briefInputs(root, model, { notes: p?.notes }) : null;
  const ratified = inp && rec.ratified?.spec ? briefWithStaleness(rec, inp.facts) : rec.ratified;
  const review = (spec: BriefBody["spec"] | undefined, omitted?: string[], scheme?: number) => (inp && spec && allLines(spec).length ? reviewBrief(spec, inp.facts, { omitted, absolutes: inp.absolutes, scheme }) : null);
  // groups first: what a plain Draft does next (brief_groups_first.ts)
  const gs = model ? groupsStep(root, rec, model) : null;
  return {
    available: true, claude: ctx.claudeAvailable(),
    groupsFirst: gs && gs.step !== "brief" ? { step: gs.step, why: gs.why } : null,
    sync: rec.sync ?? null,
    ratified: ratified ?? null,
    ratifiedReview: review(ratified?.spec, undefined, ratified?.scheme),
    proposed: p ? {
      model: p.model, at: p.at, spec: p.spec, refused: p.refused.length, refusedList: p.refused.slice(0, 30), omitted: p.omitted, notes: p.notes ?? [],
      sections: BRIEF_SECTIONS.map((s) => ({ section: s, summary: sectionSummary(p, s) })).filter((x) => x.summary),
      review: review(p.spec, p.omitted, p.scheme),
    } : null,
  };
}

export function briefEstimateFor(ctx: BriefCtx): { ok: boolean; calls?: number; tokens?: number; silent?: number; error?: string } {
  const root = ctx.root(), model = ctx.model();
  if (!root || !model) return { ok: false, error: "the map is not built yet" };
  return { ok: true, ...briefEstimate(root, model) };
}

/** A draft (or `only` a section, or `stale` lines and scopes), stored
 *  PROPOSED. After a full draft (or `only: "scopes"`) the silent boxes past the
 *  first call's, and any box still with no scope, are scoped in batches. */
export async function briefDraft(ctx: BriefCtx, opts: { only?: BriefOnly; stale?: boolean; guidance?: string; notes?: string[]; skipGroups?: boolean } = {}): Promise<{ ok: boolean; error?: string; detail?: string }> {
  const root = ctx.root(), model = ctx.model();
  if (!root || !model) return { ok: false, error: "the map is not built yet" };
  if (!ctx.claudeAvailable()) return { ok: false, error: "the claude CLI is unavailable — the Brief needs one model call" };
  const rec = loadBrief(root);
  // groups first (brief_groups_first.ts)
  const gs = groupsStep(root, rec, model, { only: opts.only, stale: opts.stale, skip: opts.skipGroups });
  if (gs.step === "wait") return { ok: false, error: gs.why };
  const only: BriefOnly | undefined = gs.step === "groups" ? "groups" : opts.stale ? undefined : opts.only;
  const skipGroups = gs.step === "brief" && gs.skipGroups;
  const notes = (opts.notes ?? []).filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim().slice(0, 400)).slice(0, 12);
  const asks = (inp: BriefInputs) => inp.facts.silent.length + (inp.facts.purposeBoxes?.length ?? 0);
  const runs: Array<{ only?: BriefOnly; inp: BriefInputs; restate?: string[] }> = [];
  if (opts.stale && gs.step !== "groups") {
    const lines = staleBriefLineList(rec, briefInputs(root, model, { only: "spec", pending: rec.proposed, notes }).facts);
    const boxes = staleScopeBoxes(root, model);
    if (!lines.length && !boxes.length) return { ok: false, error: "no ratified line or scope of the Brief is stale" };
    // 2026-10-12 — a SCOPED pack: only what those lines rest on, not the project
    if (lines.length) runs.push({ only: "spec", restate: lines.map((l) => l.text), inp: briefInputs(root, model, { only: "spec", pending: rec.proposed, notes, focus: staleFocus(model, lines) }) });
    if (boxes.length) runs.push({ only: "scopes", inp: briefInputs(root, model, { only: "scopes", pending: rec.proposed, rescope: boxes }) });
  } else {
    const inp = briefInputs(root, model, { only, pending: rec.proposed, notes });
    if (only === "scopes" && !asks(inp)) return { ok: false, error: "every box has a scope already" };
    runs.push({ only, inp });
  }
  const once = async (r: (typeof runs)[number]): Promise<{ ok: boolean; error?: string; brief?: NonNullable<ReturnType<typeof parseBrief>["brief"]> }> => {
    const now = loadBrief(root);
    const current = now.proposed && allLines(now.proposed.spec).length ? now.proposed.spec : now.ratified?.spec ?? null;
    const text = await ctx.run(buildBriefPrompt(r.inp.facts, r.inp.vocab, r.inp.opVocab, { only: r.only, skipGroups, guidance: opts.guidance?.slice(0, 400), restate: r.restate, current, absolutes: r.inp.absolutes }));
    if (text === null) return { ok: false, error: modelNothingText() };
    const parsed = parseBrief(text, r.inp.facts, r.inp.vocab, r.inp.opVocab, { model: ctx.modelLabel(), only: r.only, absolutes: r.inp.absolutes });
    if (!parsed.brief) return { ok: false, error: parsed.error };
    if (r.restate) parsed.brief.restates = r.restate;
    const next = proposeBrief(now, parsed.brief, r.only);
    if (r.restate && next.proposed) next.proposed.restates = r.restate;
    saveBrief(root, next);
    ctx.changed();
    return { ok: true, brief: parsed.brief };
  };
  let first: Awaited<ReturnType<typeof once>> | null = null;
  for (const r of runs) { const x = await once(r); if (!x.ok) return { ok: false, error: x.error }; first ??= x; }
  if (gs.step === "groups") return { ok: true, detail: `groups first — ${sectionSummary(loadBrief(root).proposed!, "groups") ?? "no group change proposed"}; decide them, then draft the brief` };
  // the silent boxes past the first call's, in batches (system_brief.mjs has
  // the same loop): purpose lines alone are not worth a call; a batch that
  // fails leaves the proposal as it is and says so
  let batches = 0, batchNote = "";
  if (!opts.stale && (!only || only === "scopes")) {
    let asked = "";
    for (let b = 1; b <= BRIEF_SCOPE_BATCHES; b++) {
      const inp = briefInputs(root, model, { only: "scopes", pending: loadBrief(root).proposed });
      const ask = [...inp.facts.silent, ...(inp.facts.purposeBoxes ?? [])].join(",");
      if (!inp.facts.silent.length || ask === asked) break;
      asked = ask;
      const x = await once({ only: "scopes", inp });
      if (!x.ok) { batchNote = ` — scopes batch ${b} failed (${x.error}); the rest: \`brief codebase --only scopes\``; break; }
      batches++;
    }
  }
  const scopes = loadBrief(root).proposed?.scopes ?? [];
  return { ok: true, detail: `${allLines(first!.brief!.spec).length} spec line(s), ${scopes.filter((x) => !x.purposeOnly).length} scope(s), ${scopes.filter((x) => x.purposeOnly).length} purpose line(s), ${first!.brief!.refused.length} refused${batches ? `, ${batches} scopes batch(es)` : ""}${batchNote}${gs.step === "brief" && gs.note ? ` — ${gs.note}` : ""}` };
}

/** "Explain this gap" (2026-10-08): the estimate, or the one model call on gap
 *  `n` (1-based, `claim gaps` order), its claim stored PROPOSED · inferred. */
export async function briefExplainGap(ctx: BriefCtx, n: number, estimateOnly: boolean): Promise<{ ok: boolean; error?: string; detail?: string; tokens?: number }> {
  const root = ctx.root(), model = ctx.model();
  if (!root || !model) return { ok: false, error: "the map is not built yet" };
  const readLines = linesReader(root);
  const { facts } = briefInputs(root, model);
  const gap = gapList(facts)[n - 1];
  if (!gap) return { ok: false, error: `no open facts gap ${n}` };
  const d = gapDossier(model, facts, gap, readLines);
  if (estimateOnly) return { ok: true, tokens: d.estimate, detail: `1 call, ~${Math.round(d.estimate / 1000)}k tokens, ${d.shown.size} lines of code shown` };
  if (!ctx.claudeAvailable()) return { ok: false, error: "the claude CLI is unavailable — explaining a gap needs one model call" };
  const text = await ctx.run(gapPrompt(d));
  if (text === null) return { ok: false, error: modelNothingText() };
  const parsed = parseGapReply(text, d);
  if (!parsed.ok) return { ok: false, error: parsed.reason };
  const r = proposeClaim(root, model, facts, readLines, { ...parsed.claim, cites: parsed.cites, why: `${parsed.why} (${ctx.modelLabel()})`, by: "agent" });
  if (!r.ok) return { ok: false, error: `the claim was refused: ${r.reasons.join("; ")}` };
  ctx.changed();
  return { ok: true, detail: `claim ${r.claim!.id} PROPOSED · inferred — decide it in the inbox` };
}

export function briefDecide(ctx: BriefCtx, section: string, decision: "ratify" | "reject"): { ok: boolean; error?: string; detail?: string } {
  const root = ctx.root();
  if (!root) return { ok: false, error: "the Brief needs a project directory" };
  if (section !== "all" && !BRIEF_SECTIONS.includes(section as BriefSection)) return { ok: false, error: `no section ${section}` };
  const r = decideBrief(root, section as BriefSection | "all", decision, ctx.who(), new Date(), { archBaseline: ctx.archBaseline });
  if (r.ok) ctx.changed();
  return r.ok ? { ok: true, detail: r.detail } : { ok: false, error: r.detail };
}

/** A person: these ratified lines still hold (every stale one when none is named). Zero tokens. */
export function briefReaffirm(ctx: BriefCtx, texts?: string[]): { ok: boolean; error?: string; detail?: string } {
  const root = ctx.root(), model = ctx.model();
  if (!root || !model) return { ok: false, error: "the map is not built yet" };
  const r = reaffirmBrief(root, briefInputs(root, model).facts, ctx.who(), texts ?? null);
  if (r.ok) ctx.changed();
  return r.ok ? { ok: true, detail: r.detail } : { ok: false, error: r.detail };
}

/** A person switches SYNC on or off. */
export function briefSync(ctx: BriefCtx, on: boolean): { ok: boolean; error?: string; detail?: string } {
  const root = ctx.root();
  if (!root) return { ok: false, error: "the Brief needs a project directory" };
  const r = setBriefSync(root, on, ctx.who());
  ctx.changed();
  return { ok: true, detail: r.detail };
}

/** After a re-derive: with SYNC on and lines gone stale, re-draft just those
 *  (the one call, scoped), kept PROPOSED. Returns what happened, or null. */
export async function briefSyncTick(ctx: BriefCtx): Promise<string | null> {
  const root = ctx.root(), model = ctx.model();
  if (!root || !model || !ctx.claudeAvailable()) return null;
  const rec = loadBrief(root);
  if (!rec.sync?.on || !rec.ratified?.spec) return null;
  const stale = staleBriefLineList(rec, briefInputs(root, model).facts);
  if (!syncDue(rec, stale.length)) return null;
  markSyncRun(root);
  const r = await briefDraft(ctx, { stale: true });
  return r.ok ? `Brief sync re-drafted ${stale.length} stale line${stale.length === 1 ? "" : "s"} — waiting for you to ratify` : `Brief sync could not re-draft: ${r.error}`;
}
