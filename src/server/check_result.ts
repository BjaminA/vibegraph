// THE RESULT CONTRACT OF THE STATED-RULE VERBS (2026-11-04, Phase 1 of the
// verdict contract: reviews/verdict-audit/PHASE0.md, bench/hypotheses/
// h001-result-contract.md on bench-pilot).
//
// constraint_grammar.ts states the doctrine (lines 16 to 25): a pass "says
// what it could not follow". The quality verbs' Pass type enforces that
// (quality/check_registry.ts:56, notFollowed: NonEmpty<string>); the stated-rule
// verbs had only {verdict, reason, offenders}, twelve local copies of it, and
// nothing made a pass say what it skipped. This is that contract for them:
//
//   pass          the reason, and what it did NOT verify (never empty)
//   violated      the offenders (never empty) and the basis that decided them
//                 ("calls the linker resolved", "calls matched by spelling"):
//                 a violation read from an absence says which absence
//   unverifiable  the reason it could not decide; NOT a pass
//
// A type cannot see how a verb asked the facts, only what it answered; a
// verb that reads "not linked" as "does not call" needs a three-valued fact
// query to be stopped (h003). Imports nothing, so the grammar's strict type
// closure stays where it was.

export type NonEmpty<T> = readonly [T, ...T[]];

export interface RulePass { verdict: "pass"; reason: string; notFollowed: NonEmpty<string>; offenders: readonly [] }
export interface RuleViolated { verdict: "violated"; reason: string; offenders: NonEmpty<string>; basis: string }
export interface RuleUnverifiable { verdict: "unverifiable"; reason: string; offenders: readonly [] }
export type RuleResult = RulePass | RuleViolated | RuleUnverifiable;

/** A pass, with what it did not verify. */
export function passed(reason: string, notFollowed: NonEmpty<string>): RulePass {
  return { verdict: "pass", reason, notFollowed, offenders: [] };
}

/** A violation with its offenders and their basis. No offender is no
 *  violation: that would be a verdict naming nothing, so it is unverifiable. */
export function violated(reason: string, offenders: readonly string[], basis: string): RuleResult {
  if (!offenders.length) return { verdict: "unverifiable", reason: `${reason} (a violation that names no offender is not a verdict)`, offenders: [] };
  return { verdict: "violated", reason, offenders: offenders as unknown as NonEmpty<string>, basis };
}
