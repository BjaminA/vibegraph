// The plan scope on the live server (2026-10-27, PLAN-M-PLANFLOW C1): the
// roadmap panel asks for the state, a draft (the one token-spending step) and
// a person's decisions. server.ts routes the WS messages here; the inbox
// (inbox.ts) reaches the same store for the pane and the CLI.

import type { ArchModelRecord } from "../shared/protocol.ts";
import type { DecisionDoor } from "../shared/decision_door.ts";
import { scopeState, SCOPE_KIND_WORDS } from "../shared/plan_scope_types.ts";
import { loadScope, saveScope, proposeScope, decideScope, addScopeLine, editScopeLine, scopeWithStaleness } from "./plan_scope_store.ts";
import { scopeFacts, buildScopePrompt, parseScopeReply } from "./plan_scope_draft.ts";
import { modelNothingText } from "./model_failure_state.ts";
import { formatScopeMd } from "./plan_scope_render.ts";
import { buildableIds } from "./stage_area.ts";
import { loadPlan } from "./plan_store.ts";
import { autonomousMode, whoDecidesText } from "./autonomy.ts";

export interface PlanScopeCtx {
  root: () => string | null;
  model: () => ArchModelRecord | null;
  claudeAvailable: () => boolean;
  run: (prompt: string) => Promise<string | null>;
  modelLabel: () => string;
  who: () => string;
  changed: () => void;
}

/** What the scope card draws: every live line (stale ones marked) and where the scope stands. */
export function planScopeState(ctx: PlanScopeCtx): Record<string, unknown> {
  const root = ctx.root();
  if (!root) return { available: false, reason: "the plan scope needs a project directory" };
  const stored = loadScope(root);
  let scope = stored;
  // staleness only where a line cites something (the facts pack is not free on a large project)
  if (stored?.lines.some((l) => l.status !== "dropped" && l.cites.length)) { try { scope = scopeWithStaleness(stored, scopeFacts(root, ctx.model()).facts); } catch { scope = stored; } }
  return {
    available: true, claude: ctx.claudeAvailable(), ...scopeState(scope),
    lines: (scope?.lines ?? []).filter((l) => l.status !== "dropped"),
    drafted: scope?.drafted ?? null,
    kinds: SCOPE_KIND_WORDS,
  };
}

/** One call: the draft's lines stored PROPOSED beside the agreed ones. */
export async function planScopeDraft(ctx: PlanScopeCtx, guidance?: string): Promise<{ ok: boolean; error?: string; detail?: string }> {
  const root = ctx.root();
  if (!root) return { ok: false, error: "the plan scope needs a project directory" };
  if (!ctx.claudeAvailable()) return { ok: false, error: "the claude CLI is unavailable: drafting the plan scope needs one model call" };
  const scope = loadScope(root);
  // a project with no code yet has no map: the plan, specs, rules and docs are the facts
  const { facts, plan, extra } = scopeFacts(root, ctx.model());
  const text = await ctx.run(buildScopePrompt(facts, extra, plan, scope, guidance));
  if (text === null) return { ok: false, error: modelNothingText() };
  const parsed = parseScopeReply(text, facts, plan, { model: ctx.modelLabel(), agreed: scope?.lines });
  if (!parsed.draft) return { ok: false, error: parsed.error };
  saveScope(root, proposeScope(scope, parsed.draft));
  ctx.changed();
  const inferred = parsed.draft.lines.filter((l) => !l.cites.length).length;
  return { ok: true, detail: `${parsed.draft.lines.length} line${parsed.draft.lines.length === 1 ? "" : "s"} proposed${inferred ? ` (${inferred} INFERRED)` : ""}${parsed.draft.refused.length ? `, ${parsed.draft.refused.length} refused` : ""}: agree or drop each one` };
}

/** A person's operation from the viewer: agree / drop (a line or `all`), add, edit. */
export function planScopeOp(ctx: PlanScopeCtx, p: Record<string, unknown>, via: DecisionDoor = "viewer"): { ok: boolean; error?: string; detail?: string } {
  const root = ctx.root();
  if (!root) return { ok: false, error: "the plan scope needs a project directory" };
  const by = { who: ctx.who(), via, as: "person" as const };
  const scope = loadScope(root);
  const op = p.op;
  let r: { scope?: ReturnType<typeof loadScope>; error?: string; detail?: string };
  if (op === "agree" || op === "drop") {
    if (!scope) return { ok: false, error: "no plan scope yet" };
    r = decideScope(scope, typeof p.id === "string" ? p.id : "", op, by);
  } else if (op === "add") r = addScopeLine(scope, { kind: p.kind, text: p.text, plan: p.plan }, by);
  else if (op === "edit") {
    if (!scope) return { ok: false, error: "no plan scope yet" };
    r = editScopeLine(scope, typeof p.id === "string" ? p.id : "", p.text, by);
  } else return { ok: false, error: `no plan scope operation ${String(op)}` };
  if (!r.scope) return { ok: false, error: r.error };
  saveScope(root, r.scope);
  ctx.changed();
  return { ok: true, detail: r.detail };
}

/** MCP `vibegraph_plan_scope` (src/mcp/plan_scope_tool.ts): no `text` reads the
 *  scope; `kind` + `text` proposes a line; `id` + `text` proposes an edit. An
 *  agent's line always waits for a person; a planned id the plan does not hold
 *  is dropped and said. */
export function planScopeTool(ctx: PlanScopeCtx, a: { kind?: string; text?: string; id?: string; plan?: string[] }): { text: string; error?: string } {
  const root = ctx.root();
  if (!root) return { text: "", error: "the plan scope needs a project directory" };
  const scope = loadScope(root);
  if (!a.text) return { text: formatScopeMd(scope) };
  const by = { who: "an agent (MCP)", as: "agent" as const };
  const known = buildableIds(loadPlan(root));
  const plan = (a.plan ?? []).filter((p) => known.has(p));
  const unknown = (a.plan ?? []).filter((p) => !known.has(p));
  const r = a.id
    ? (scope ? editScopeLine(scope, a.id, a.text, by) : { error: "no plan scope yet" })
    : addScopeLine(scope, { kind: a.kind, text: a.text, plan }, by);
  if (!r.scope) return { text: "", error: r.error ?? "refused" };
  saveScope(root, r.scope);
  ctx.changed();
  return { text: `${r.detail}${unknown.length ? ` (dropped ${unknown.join(", ")}: not planned items)` : ""}. ${whoDecidesText(autonomousMode(ctx.root() ?? ""), "It waits for the person to agree it (the roadmap panel, the inbox, or \`vibegraph-knowledge inbox\` in their terminal); do not agree it yourself, say it is waiting.", "Autonomous mode is on, so agreeing it is yours: \`vibegraph-knowledge plan scope agree <line>\` in the terminal, for each line the code or documents bear out.")}` };
}

type Send = (payload: unknown) => void;
/** the server's task runner: it hands `work` a model runner that reports its steps */
type RunTask = (label: string, work: (run: PlanScopeCtx["run"]) => Promise<{ ok: boolean; error?: string; detail?: string }>, reply: Send) => void;

/** The WS messages: `plan-scope-get`, `plan-scope-draft`, `plan-scope-op`. True when handled. */
export function routePlanScope(ctx: PlanScopeCtx, msg: { type: string; payload?: any }, send: (m: unknown) => void, runTask: RunTask): boolean {
  if (!msg.type.startsWith("plan-scope-")) return false;
  const result = (payload: unknown) => send({ type: "plan-scope-result", payload: { action: msg.type.slice("plan-scope-".length), ...(payload as object) } });
  if (msg.type === "plan-scope-get") send({ type: "plan-scope-state", payload: planScopeState(ctx) });
  else if (msg.type === "plan-scope-draft") runTask("Drafting the plan scope", (run) => planScopeDraft({ ...ctx, run }, typeof msg.payload?.guidance === "string" ? msg.payload.guidance : undefined), result);
  else if (msg.type === "plan-scope-op") result(planScopeOp(ctx, msg.payload ?? {}));
  else return false;
  return true;
}
