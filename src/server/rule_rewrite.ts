// "Ask Claude to rewrite" on a rule in the Rules panel (2026-12-28). Until now
// a rule could only be ratified or removed there: a person who agreed with a
// rule's point but not its wording had the command line or nothing.
//
// The person says what is wrong or missing in their own words; one model call
// rewrites the rule's sentence and its reason; the result is a PROPOSAL on the
// rule (constraint_edit.ts), shown before / after, and the rule stands as it
// is until a person accepts. Asked again on that proposal, the next attempt is
// shown the last one and replaces it, so a rule can be worked on in rounds.
//
// Only the words change here. The scope and the check stay as they are, and
// the prompt shows them so the new sentence does not say something else.

import { loadConstraints, type Constraint } from "./constraint_store.ts";
import { proposalsFull, proposeConstraintEdit, reviseConstraintProposal } from "./constraint_edit.ts";
import { jsonObjectInReply } from "./json_reply.ts";
import { modelNothingText } from "./model_failure_state.ts";
import { joinWhy, splitWhy } from "../shared/rule_readable.ts";

export const MAX_GUIDANCE = 2000;

export interface RuleRewriteCtx {
  root: () => string | null;
  claudeAvailable: () => boolean;
  run: (prompt: string) => Promise<string | null>;
  person: (root: string) => string;
  changed: () => void;
}
export interface RuleRewriteAsk { id: string; guidance: string; /** the open proposal being revised */ pid?: string }
export interface RuleRewriteReply { ok: boolean; id?: string; error?: string; proposal?: string }

export function buildRuleRewritePrompt(c: Constraint, guidance: string, previous?: string): string {
  const now = splitWhy(c.text);
  const checks = c.checks ?? (c.check ? [c.check] : []);
  const last = previous ? splitWhy(previous) : null;
  return [
    "You are REWRITING one stated rule of a codebase, as the person who owns it asks.",
    "A coding agent is shown this rule before it edits the code, so it must say plainly what to do or not do, and where.",
    "",
    `RULE ${c.id} (${c.kind})`,
    `text: ${JSON.stringify(now.statement)}`,
    `reason: ${JSON.stringify(now.why ?? "")}`,
    `scope (stays as it is): ${JSON.stringify(c.scope)}`,
    checks.length ? `automatic check (stays as it is; the text must still agree with it): ${JSON.stringify(checks)}` : "automatic check: none",
    ...(c.cite ? [`read from ${c.cite.file}:${c.cite.line}: ${JSON.stringify(c.cite.quote)}`] : []),
    ...(last ? ["", "THE LAST REWRITE, which the person wants changed:", `text: ${JSON.stringify(last.statement)}`, `reason: ${JSON.stringify(last.why ?? "")}`] : []),
    "",
    `WHAT THE PERSON SAYS: ${JSON.stringify(guidance)}`,
    "",
    "- Follow what the person says; where it conflicts with the rule as it stands, the person is right.",
    "- Keep every part of the rule they did not ask to change.",
    "- State no fact about the code that is not above. Keep names spelled as they are above.",
    "- One to three short sentences for the text; one or two for the reason.",
    "- If they ask for a different scope or check, change only the words and say in `summary` that the scope or check is still to be changed.",
    "",
    'Reply with only this JSON object: {"text": "<the rule>", "why": "<its reason>", "summary": "<one short sentence: what you changed>"}',
  ].join("\n");
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** One model call; its rewrite stored as a proposal for a person to accept. */
export async function ruleRewriteRun(ctx: RuleRewriteCtx, ask: RuleRewriteAsk): Promise<RuleRewriteReply> {
  const { id, pid } = ask;
  const no = (error: string): RuleRewriteReply => ({ ok: false, id, error });
  const root = ctx.root();
  if (!root) return no("rules need a project directory");
  const guidance = ask.guidance.trim();
  if (!guidance) return no("say what should change");
  if (guidance.length > MAX_GUIDANCE) return no(`what should change is over ${MAX_GUIDANCE} characters`);
  const c = loadConstraints(root).find((x) => x.id === id);
  if (!c) return no(`no constraint ${id}`);
  const last = pid ? c.proposals?.find((p) => p.id === pid) : undefined;
  if (pid && !last) return no(`${id} has no open proposal ${pid}`);
  if (last && (typeof last.patch.text !== "string" || Object.keys(last.patch).length !== 1)) return no(`${pid} changes more than the rule's words: accept or reject it`);
  // refused before the call, not after it; a revision takes its proposal's place
  const full = last ? null : proposalsFull(root, c);
  if (full) return no(full);
  if (!ctx.claudeAvailable()) return no("the claude CLI is unavailable: a rewrite needs one model call. Edit changes the rule without one");

  const reply = await ctx.run(buildRuleRewritePrompt(c, guidance, last?.patch.text));
  if (reply === null) return no(modelNothingText());
  let r: Record<string, unknown> | null = null;
  try { r = jsonObjectInReply(reply) as Record<string, unknown> | null; } catch { /* said below */ }
  const said = splitWhy(str(r?.text));
  if (!said.statement) return no("the model's reply held no rule text: nothing was changed");
  const text = joinWhy(said.statement, str(r?.why) || said.why || splitWhy(last?.patch.text ?? c.text).why);
  if (text === c.text || text === last?.patch.text) return no("the rewrite came back the same: say more about what should change");
  const summary = str(r?.summary);
  const why = `You asked: "${cut(guidance, 180)}"${summary ? ` ${cut(summary, 180)}` : ""}`;
  // a proposal decided while the model ran is no longer there to replace: the
  // new attempt then stands as its own proposal
  const still = !!pid && !!loadConstraints(root).find((x) => x.id === id)?.proposals?.some((x) => x.id === pid);
  const p = still
    ? reviseConstraintProposal(root, id, pid!, { text }, { by: "agent", why, who: ctx.person(root), via: "viewer" })
    : proposeConstraintEdit(root, id, { text }, { by: "agent", why });
  if (!p.proposal) return no(p.error ?? "the rewrite was refused");
  ctx.changed();
  return { ok: true, id, proposal: p.proposal.id };
}
