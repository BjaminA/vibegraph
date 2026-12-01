# h001-result-contract

- **Status**: accepted (inert, as predicted)
- **Runs that showed it**: none: from the verdict audit (`reviews/verdict-audit/AUDIT.md`, `PHASE0.md`), not a bench run
- **Category** (`bench/taxonomy.md`): `verb-wrong` (a pass that does not say what it skipped)
- **Layer**: Verbs and gate. The facts were not the issue here: the Family A result type has no slot for what a pass skipped, so nothing makes a verb state it.

## Mechanism

`constraint_grammar.ts`'s `CheckResult` is `{verdict, reason, offenders}` (and
each of the 12 Family A modules declares its own local copy), so a `pass` can be
returned without the `notFollowed: NonEmpty<string>` that Family B's `Pass`
(`quality/check_registry.ts:56`) requires.

## Adjacency

- every consumer of `CheckResult`: the evaluator (`constraint_report.ts`), the
  hooks, MCP, plan check, the MCP edit check, work-run pre-checks;
- the evaluator's rows start carrying Family A `notFollowed`, so `check`'s
  printed report may change text;
- reason strings stay as they are, so the tests that assert on them do not move.

## Prediction

- No verdict moves anywhere (the fixtures, the examples, the three calibration
  repositories).
- The four Phase 1 costs (hook advisory load, reviewer spawns, `check` exit 2,
  known-bad caught) are unchanged.

## Falsifier

Any verdict, any exit code or any of the four costs differs before and after.

## Change

One exported contract (`src/server/check_result.ts`) replaces the 12 local
`Result` types; every `pass` gives `notFollowed`, every `violated` its
offenders (non-empty) and the `basis` that decided them. With it, the two
leftovers of Finding 2: the stale comment in `server.ts`, and `gates` a
required field instead of `rc.gates !== false`.

## Result

Commit `dc6ea3dd` on `m-verdicts` (baseline `fe6bf3c2`, with `0975c22c`
between them: test:payload-check still asserted that `calls-through` gates,
red since `fe6bf3c2` demoted it; fixed on its own).

- **Committed fixtures with rules** (the six with a `.vibegraph/constraints.json`):
  every row's verdict, reason and offenders identical.
- **Calibration set K** (`reviews/calibration-live/costs.mjs`, 120 rule
  instances on textual, typer and zod): no verdict, reason or offender moved;
  the four costs identical. Before and after, per repository (known-good /
  known-bad):

  | | textual | typer | zod | all |
  |---|---|---|---|---|
  | hook advisory lines | 33 / 21 | 18 / 12 | 18 / 24 | 69 / 57 |
  | reviewer spawns | 9 / 4 | 3 / 1 | 5 / 4 | 17 / 9 |
  | rules that would exit 2 (unverifiable) | 11 / 6 | 4 / 2 | 5 / 4 | 20 / 12 |
  | known-good read violated | 0 of 26 | 2 of 28 | 2 of 30 | 4 of 84 |
  | known-bad read violated | 4 of 12 | 9 of 12 | 8 of 12 | 21 of 36 |

  (Of the 4 known-good violations, 3 are the `calls-through` false positives
  and 1 is zod's `import-only` `rollup.config.js` instance, which the
  calibration record dropped as a true violation. Hook lines are an upper
  bound: every finding as if one session introduced it. Reviewer spawns count
  only verbs that gate, so `calls-through`, demoted, spawns none.)
- **Passes that name what they did not follow:** 63 of 63, against 0 of 63.
- Unit suites: every rule-checking suite green; `quality-standings` 4/5 is red
  on the baseline too (its drift test, pre-existing).

The prediction held: inert. The falsifier did not fire.

## Regression task

Not a bench fix: the compiler is the regression test (a new verb without
`notFollowed` does not build).
