# h004-coverage-every-path

- **Status**: accepted (prediction held)
- **Runs that showed it**: none: found doing h002 (`h002-coverage-facts.md`, "Found doing it")
- **Category** (`bench/taxonomy.md`): `verb-wrong` (a pass over a file not fully read, on three paths)
- **Layer**: Verbs and gate. The facts already carry what was not read (h002,
  `4dba5988`); what is missing is a verb reading it on every path. Not the
  facts layer: nothing about the facts is wrong.

## Mechanism

The coverage gate of `7f0dd103` runs only inside `checkStatedRules`
(`constraint_report.ts`), after the verb; the work-run pre-checks
(`server.ts` `evaluateRoutedChecks`), the in-band check after an MCP edit
(`statedCheckSnapshot`) and `plan check` (`plan_reconcile.ts:419`) call the
verbs' own dispatch (`checkConstraint`, the Run 1 registry's `run`,
`checkPolicyClause`) directly, so a pass there over a file not fully read stays
a pass.

## Adjacency

- the three dispatchers, which every path calls: the read goes there, on each
  verb's own claim scope as `check_coverage.ts` already states it per rule
  (`READS_IR`, the fields that name code and files); a thread-scoped verb reads
  the walk of the thread its facts name, a files-scoped verb its `scopeFiles`;
- the evaluator's gate: still there, and redundant on the `check` path (it only
  moves a pass, and the dispatch has already moved it). It is removed in its own
  commit after this one;
- the per-thread join: the evaluator gated the joined verdict against the union
  of the routed threads' walks; the dispatch gates each thread against its own.
  The join takes the worst (violated, unverifiable, pass), so the verdict is the
  same; the reason names the thread;
- work runs: a gating verb's pass there that becomes `unverifiable` goes to the
  model reviewer (a spawn); the work-run facts have the IR's `degraded` marks
  only, not outright parse failures (`parseErrorsKnown` false);
- no verb's scope is refined here: that would move verdicts on the `check` path.

## Prediction

- On the `check` path: every verdict and reason identical (fixtures, set K, K2).
- On the other three paths: a pass whose claim could cover a file not fully read
  is `unverifiable`, naming the files (a test per dispatcher, with a degraded
  file in the facts).
- The four costs on K and K2: identical (no file there failed to parse or parsed
  partly).

## Falsifier

Any verdict or reason on the `check` path moves, or a dispatcher with an unread
file in its claim's scope still passes.

## Change

Commit `d98d0c99` on `m-verdicts`. `check_coverage.ts` gains `unreadGap` (the
facts' coverage, on the verb's scope) and `verdictFiles` (none for a
stated-rule verb; the stated files or the thread's walk for a Run 1 verb).
`checkConstraint` (constraint_grammar.ts), `checkPolicyClause`
(policy_check.ts) and the Run 1 registry's `run` (quality/check_registry.ts,
cause `precondition`) turn a pass with a gap into `unverifiable`.

## Result

Against `bc7a598e` (the recalibration): fixtures with rules, set K and set K2
identical, rows and costs (no file there was not fully read, so the prediction
for them was "identical", and it is). `test:check-coverage` gains one case per
dispatcher with a partly read file and no evaluator: `checkConstraint`
(import-only), `checkPolicyClause` (a forbid nobody imports), the registry on a
thread whose walk holds the file (`unverifiable`) and one whose walk does not
(`pass`). The effect on the three paths it exists for is pinned by those cases,
not measured on a repository: no calibration repository has a file the parser
cut short.

## Regression task

Not a bench fix. A work-run packet over a partly read file is the shape; it
needs a fixture with a parse the frontend cuts short.
