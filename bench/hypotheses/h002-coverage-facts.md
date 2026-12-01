# h002-coverage-facts

- **Status**: accepted (inert, as predicted)
- **Runs that showed it**: none: from the verdict audit (`reviews/verdict-audit/PHASE0.md`, Finding 3)
- **Category**: `ir-gap` (the facts a verb reads cannot say which files were not read)
- **Layer**: Derived facts. The parser records partial reads (`degraded`) and
  the loader records failures (`parseErrors`); the check facts carry neither.

## Mechanism

`coverage.ts:82` computes each file's parse status and no checker imports it;
`CheckFacts` has no coverage field, so a verb cannot know it read only part of
what its claim covers. The evaluator gate (`check_coverage.ts`) stands in for
it, and recomputes the same status.

## Adjacency

- one status function, extracted from `coverage.ts:82`, used by `coverage.ts`,
  the facts builder and the gate (ending the duplicate);
- an optional `coverage?` property on the facts: absent means unknown.

## Prediction

Inert: no verb reads it yet. Snapshot and unit suites unchanged; every verdict
and the four costs unchanged.

## Falsifier

Any verdict or cost moves.

## Change

`src/server/read_status.ts` (import-free): `readStatus` (one file:
parsed / partial / parse-error / not-parsed), `unreadFiles` (moved from
`check_coverage.ts`, which re-exports it), `fileCoverage`. `coverage.ts` takes
its status from `readStatus`; `buildQualityFacts` sets `coverage: {unread,
parseErrorsKnown}` (new `FactsInput.parseErrors`); `CheckFacts.coverage?`; the
evaluator's gate reads the facts' coverage instead of computing its own.

**Found doing it, and recorded rather than fixed here:** the gate of
`7f0dd103` sits in `checkStatedRules`, which serves `check`, the hooks, the
Rules panel and rule drafts. Three paths call the verbs directly and never
meet it: the work-run pre-checks (`server.ts` `evaluateRoutedChecks`), the
in-band check after an MCP edit (`statedCheckSnapshot`) and `plan check`
(`plan_reconcile.ts:419`). On those, a pass over a file not fully read still
passes. All three build `buildQualityFacts`, so the per-verb coverage reads
(a later Phase 1 commit) close it on every path; the CHANGELOG now says where
the gate does not reach (`495914f6`). Of the three, only the work-run path
can reject; it has no outright parse failures either (`parseErrorsKnown`
false there), only the IR's `degraded` marks.

## Result

Commit `4dba5988` on `m-verdicts`. Fixtures with rules: identical. Set K:
every row and all four costs identical to `dc6ea3dd` (h001). Suites:
check-coverage (5, one new: the facts carry coverage, with and without parse
errors, and `readStatus` gives the ledger's four statuses), coverage-ledger,
configuration-coverage, and the rule-checking suites green; typecheck at the
baseline.

## Regression task

Not a bench fix. Its consumers (each verb reading coverage, then the gate
removed) are later commits, each measured.
