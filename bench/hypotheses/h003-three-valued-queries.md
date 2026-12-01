# h003-three-valued-queries

- **Status**: accepted (prediction held; one recall loss, on a fixture)
- **Runs that showed it**: the verb calibration, 2026-11-04 (`reviews/calibration-live/`): three `calls-through` known-good instances read `violated`
- **Category**: `verb-wrong`
- **Layer**: Derived facts, with the four verbs that read them. Chosen over
  Verbs alone (h001) on purpose, see "Why not the result type".

## Mechanism

The four fall-through verbs ask the facts a two-valued question, so "the
linker did not resolve it" and "it does not call it" give the same answer:
`calls-through` builds `guardCallers` from resolved references only
(`constraint_grammar.ts`); `layer` reads an import the resolver could not find
as a package (`import_graph.ts:86, :95`, `arch_checks.ts:97-101`);
`always-with` and `precedes`' `dominated` match the guard call by spelling, so
an alias or a wrapper reads as absent.

## Why not the result type

A result type sees the verdict a verb returns, not the question it asked the
facts. h001 makes every `pass` say what it skipped; it cannot make a verb notice
that the absence it is about to report as a violation is only an absence of a
link. A three-valued query ("does F call G?" answers yes, no or unknown; an
import answers resolved, external or unresolved) makes the compiler force every
verb that asks to handle "unknown". The four fall-through verbs are the proof:
each read "unknown" as "no".

## Adjacency

- the four verbs, and the calibration of every verb whose facts change
  (`calls-through`, and `import-only` and `callers-only` if their facts move);
- verdicts move one way only: `violated` to `unverifiable`. A block needs
  `violated` (`hook_findings.mjs:30`; `orchestration.ts:556-557`), so no new
  block;
- work runs: an `unverifiable` from a verb that may gate goes to the model
  reviewer: more spawns;
- recall falls where a real violation sits behind an unknown edge.

## Prediction

- The three `calls-through` false positives read `unverifiable`.
- `layer`, `always-with` and `precedes` read `unverifiable` where the edge is
  unknown, `violated` only where it is known absent.
- No `pass` moves. Known-bad caught falls by the number whose violation sits
  behind an unknown edge.

## Falsifier

A false positive stays `violated`, or any verdict moves from `unverifiable` or
`pass` to `violated`.

## Change

Commit `709dfbb3` on `m-verdicts`. `src/server/call_query.ts`:
`functionCalls` (does function F call definition D?) and `callIs` (is this call
node a call to D?) answer yes, no or unknown. Unknown means an unlinked call
whose name could be D (label is D, or a dotted label ending in `.D`: the rule
the target side already used, `hiddenCandidates`), or, with a hop, a resolved
call into a project function that calls D or might (a wrapper).

- `calls-through`: each caller is yes, no or unknown; offenders only "no";
  any unknown with no offender makes the rule unverifiable. **No wrapper hop**,
  a decision made in the suite: the fleet's injected violation (`ingest_batch`
  calls `notify` directly, and also calls `evaluate`, which calls
  `should_notify`) read unverifiable with the hop. The claim is about what the
  caller itself calls, so a wrapper is the direct call known absent; the three
  false positives were all direct calls the linker missed.
- `always-with`, `precedes` (`dominated`): with the wrapper hop, since their
  claims are about what runs.
- `layer`: `ImportEdge.unresolved` (spelled as the project's own: a relative
  path, or a Python module under a project top-level package, and no file
  answers it) is counted as not known, not as a package.

## Result

Against `4dba5988` (h002):

- **Set K (120 instances):** the three `calls-through` false positives read
  `unverifiable` (typer 20 and 23, zod 29); no other verdict moved; one
  known-bad violation's reason now adds "1 more caller may call it … not
  counted" and stays violated.

  | | before | after |
  |---|---|---|
  | known-good read violated | 4 of 84 | 1 of 84 (zod's true `rollup.config.js` import) |
  | known-bad read violated (recall) | 21 of 36 | 21 of 36 |
  | known-good unverifiable (would exit 2) | 20 | 23 |
  | known-bad unverifiable | 12 | 12 |
  | hook advisory lines (good / bad) | 69 / 57 | 69 / 57 |
  | reviewer spawns (good / bad) | 17 / 9 | 17 / 9 |

  Lines and spawns do not move: `calls-through` does not gate, and a rule's
  hook entry is three lines whichever non-pass verdict it has.
- **Committed fixtures with rules:** identical.
- **The recall loss, found in the suite:** `test:integrity-checks`'s `precedes`
  fixture read both of its known violations `unverifiable`. `main` calls
  `update()`, which archives, before `update_sometimes` and before its own
  `raw.json` write. By the verb's own claim ("a call to `archive` runs
  first") the absence is not known; by the rule's intent (archive this record)
  both are violations. The verb never ties the call's argument to the written
  path: that, not the query, is why it cannot tell. The test now pins
  `unverifiable` with this reason.
- **Not measured on K:** set K holds instances of `callers-only`,
  `import-only` and `calls-through` only. `layer`, `always-with` and
  `precedes` are measured on the fixtures and `test:three-valued` (8 cases,
  each verb's yes / no / unknown, and the three false-positive shapes).

The prediction held; the falsifier did not fire (no false positive stayed
violated, nothing moved to violated). The `calls-through` re-calibration is its
own measurement, after this commit.

## Regression task

A `calls-through` known-good instance shaped like each false positive (a guard
called as a keyword argument, through a package re-export, through a namespace
import) on a repository outside set K.
