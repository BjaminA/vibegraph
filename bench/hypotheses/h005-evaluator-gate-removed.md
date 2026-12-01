# h005-evaluator-gate-removed

- **Status**: accepted (inert, as predicted)
- **Runs that showed it**: none: the last step of Phase 1 of the verdict contract (`reviews/verdict-audit/PHASE0.md`, Finding 3: the evaluator gate is a stopgap)
- **Category** (`bench/taxonomy.md`): none (a removal; nothing is wrong that this fixes)
- **Layer**: Verbs and gate.

## Mechanism

After h004 the verbs' dispatch reads coverage, so the evaluator's `gated()` in
`checkStatedRules` (`constraint_report.ts`) only ever sees rows the dispatch
already settled: it moves a `pass`, and a pass over an unread file in the
claim's scope is no longer a pass when it reaches it.

## Adjacency

- per-thread Run 1 rows: the evaluator gated the joined verdict against the
  union of the routed threads' walks; an unread file in that union is in some
  thread's walk, whose pass the dispatch already made `unverifiable`, so the
  join is not a pass and the gate never acted;
- a rule routed to no thread, files-scoped rules, the stated-rule verbs and the
  stack policies: the same scope on both sides (project-wide, or the stated
  files);
- command checks and claims were never gated.

## Prediction

Inert: every verdict and reason identical (fixtures with rules, set K, K2), and
`test:check-coverage` green with the gate gone (its cases through `check` now
exercise the dispatch).

## Falsifier

Any verdict or reason moves, or a `check-coverage` case through `check` fails.

## Change

Commit `345e5901` on `m-verdicts`: `gated()` and its import out of
`constraint_report.ts`. One exactness fix in the dispatch read, found writing
it: a thread with no recorded walk now reads its seed file, as the evaluator
did, not the whole project (`verdictFiles`).

## Result

Against `d98d0c99` (h004): fixtures with rules, set K and set K2 identical, rows
and costs. Every rule-checking suite green, `test:check-coverage` included (6:
its cases through `check` now go through the dispatch).

## Regression task

None needed: `test:check-coverage` covers the `check` path and each dispatcher.
