// The stated rules a prompt hook sends for one routed thread, and the record
// of what it did with each: routed to the thread, sent in the text, or cut by
// the block's budget.
//
// 2026-11-10, a defect: the hook recorded every ROUTED rule as sent. A rule
// the 6,000-character budget cut was then never sent again in the session,
// and the hook log said it had been delivered. On a 128-rule project the two
// rules scoped to the edited files were cut in every one of 16 sessions and
// logged as sent in all of them. Only what the text holds is recorded now, so
// a cut rule arrives with the next prompt that routes to its thread, and the
// log says routed, sent and cut apart.

import { CONSTRAINT_BUDGET_CHARS, fitConstraints } from "../../src/server/constraint_store.ts";

/** The order a thread's rules are said in (h012b); the pull tool says them in the same one. */
export function scopeFirstOrder(list) {
  if (process.env.VG_RULES_SCOPE_FIRST === "0") return list;
  return [...list.filter((k) => !k.scope?.all), ...list.filter((k) => k.scope?.all)];
}

/** @param routed the rules routed to the thread, in statement order
 *  @param sentIds ids this session already holds
 *  @param state the session's delivery record (`listedWhole`: what session-start gave whole)
 *  @returns {{ text: string|null, routed: string[], included: string[], cut: string[], listed: number }} */
export function threadRuleBlock(routed, sentIds, state = {}) {
  // h012a: a rule session-start already gave WHOLE is not repeated here: on a
  // project whose first rules are project-wide, repeating them took the whole
  // budget and cut every rule scoped to the thread. `VG_PROMPT_DEDUP=0` restores it.
  const whole = process.env.VG_PROMPT_DEDUP === "0" ? new Set() : new Set(state.listedWhole ?? []);
  const fresh = routed.filter((k) => !sentIds.has(k.id) && !whole.has(k.id));
  const listed = routed.filter((k) => !sentIds.has(k.id) && whole.has(k.id)).length;
  // h012b: the rules anchored to this thread (by thread, file or tool) first,
  // then the project-wide ones, each in statement order: when the budget cuts,
  // it cuts the project-wide tail. In statement order alone the rules for the
  // very files being edited were the ones cut. `VG_RULES_SCOPE_FIRST=0` restores it.
  const scopeFirst = process.env.VG_RULES_SCOPE_FIRST !== "0";
  const ordered = scopeFirstOrder(fresh);
  const notesFor = (cut) => {
    const wide = scopeFirst && cut.length > 0 && cut.every((id) => fresh.find((k) => k.id === id)?.scope?.all);
    return [
      cut.length ? `(The omitted rules${wide ? ", all project-wide," : ""} are sent the next time a prompt names this thread's code.)` : null,
      listed ? `(${listed} more rule(s) for this thread were given in full at the start of the session and are not repeated.)` : null,
    ].filter(Boolean);
  };
  // The notes are INSIDE the block's budget: measured on a 128-rule project, two
  // note lines on top of a full block left the thread's contract 100 characters
  // short of fitting, and it was dropped whole.
  let fit = fitConstraints(ordered);
  let notes = fit.text ? notesFor(fit.cut) : [];
  if (notes.length && fit.cut.length) {
    fit = fitConstraints(ordered, CONSTRAINT_BUDGET_CHARS - notes.reduce((n, l) => n + l.length + 1, 0));
    notes = notesFor(fit.cut);
  }
  const { text, included, cut } = fit;
  return { text: text && notes.length ? [text, ...notes].join("\n") : text, routed: fresh.map((k) => k.id), included, cut, listed };
}

/** Add one block's rules to the firing's log line. Call only for a block that was sent. */
export function noteRules(trace, rb) {
  const t = (trace.ruleFit ??= { routed: [], sent: [], cut: [] });
  const add = (into, ids) => { for (const id of ids) if (!into.includes(id)) into.push(id); };
  add(t.routed, rb.routed); add(t.sent, rb.included);
  // cut here, and not sent by an earlier block of the same firing
  t.cut = [...new Set([...t.cut, ...rb.cut])].filter((id) => !t.sent.includes(id));
}
