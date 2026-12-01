# h007: the project's facts are built once, not once per thread

- **Status**: written before the code
- **Category** (`bench/taxonomy.md`): `delivery-miss`. No run failed: it was found warming D1, where the session-start hook aborts and every hook after it would too
- **Layer**: Derived facts, by the routing: every hook was reached, the parse was whole (the cache finished in about 70 s, 115 MB, 1,014 blobs), and the IR is right. What runs after it is not

## Mechanism

`checkStatedRules` (`src/server/constraint_report.ts`) builds `buildQualityFacts({ ...base, entryPointId })` for each thread a Run 1 check routes to and keeps every result in `threadFacts`, though `entryPointId` only sets a key of that name on the result: the walk over every file is repeated and retained once per thread.

Measured on D1 with `tests/`, `examples/` and `integration_tests/` left out, one session-start hook under a CPU profile: 557 s, of which `buildQualityFacts` 220 s and the collector 269 s. Peak 8.76 GiB in the container, against a 115 MB cache. At the container's default heap (2 GB in 4 GB) it aborts, with those folders left out or not. The translator's `check` died the same way at 4 GB and at 9 GB on the full tree. D1 reaches this because its two `co-changes` checks route to many threads.

## Adjacency

- **Readers of the facts**: every verb, through `checkConstraint`, `checkPolicyClause` and the Run 1 registry. They get the same fields. The lazy getters stay lazy and now share their memos, which holds only while no verb writes to a fact: read in the change, not assumed.
- **`check`, the hooks, the GUI Rules panel, `plan check`** share this loop, so all four get the saving and none gets a new verdict.
- **The scoped build** (`scopeFiles`, one per clause) has the same shape, so it takes the same path. `quality_check.mjs` and `quality_calibrate.mjs` build one set each and do not change.
- **The verdict contract**: no path moves from `unverifiable` to `pass`, because no check logic changes.
- **Not touched**: `fullCallName` rescans a file's nodes per unresolved call (119 s here, across all the builds). Once built once it may not matter. A second hypothesis if it does.

## Predicted effect

Every verdict, offender and reason unchanged. On D1, session-start under the 2 GB heap, and post-edit inside the 120 s hook limit. No category moves except this one; the false-positive rate cannot move, since no check changes.

## Falsifier

Any difference in `check --json` before and after, on D1 with its 128 rules, on D2, on D3 and on the fleet example: the facts were not as alike as the code reads, and the change is wrong. Or D1 still aborts at 2 GB: the mechanism is real but not the main cost.

## Acceptance

The skill accepts a fix on paired sweeps, which do not exist yet. This one changes no verdict, so the identity above is the test, at zero tokens, and that departure is stated here. It is a performance fix a run needs in order to start, not a change to what any arm is told.

## Result

Accepted on its own acceptance rule (`cedc5d29`). On the 1,000-file repository
with 128 rules, `check` 7,275 s and 8.61 GiB before, 71 s and 0.55 GiB after,
the report identical but for the clock, and identical on three smaller trees.

In the D1 to D3 sweep (20261106-225745-d1-d3) no hook was killed in any arm,
and every hooked run (40 of 40) heard its rules before working. D1's hooks
across all its arms: session-start median 2.5 s (max 5.0), post-edit 0.3 s
(max 59.5, against the 120 s limit, 657 firings), prompt 10.4 s (max 22.1),
stop 2.5 s (max 5.9). D1 starts and runs under the container's heap.
