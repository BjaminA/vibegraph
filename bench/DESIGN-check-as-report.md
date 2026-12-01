# Design note: the check as a report, hooks optional

2026-11-30. A sketch, asked for by Ben. **Nothing here is built or decided.** Sizes and savings are not measured.

## Why

- Blocking is not shown to be needed. Plain Claude broke a rule in 0 of 6, 0 of 18 and 1 of 12 runs; a delivered rule is kept.
- 2 of 12 blocks in the field replay were false. A false block during work is how a tool gets switched off.
- The check itself is sound as a detector: 10 real mistakes seen at the commit that made them, 13 of 13 deliberate breaks named, zero tokens, 1 to 54 s a commit.

So the check has value and the live block has none shown. This note asks what VibeGraph is if the check moves to where a report is normal: the commit and CI.

## The shape

**A person states a few boundaries.** `constraints add`, the Rules panel, or (if h025 passes) an interview. Unchanged.

**The check runs in three places, as a report:**

1. **On demand**: `check`, as today. Exit 0, 1 or 2.
2. **At commit**: a git pre-commit or pre-push step that runs `check --uncommitted` and prints what this change introduced. It warns by default. A project may set it to fail the commit; that is the project's choice, per rule.
3. **In CI**: `check` on the pull request's diff against its base, written as a comment or a job summary: introduced, already there, unverifiable. A project may make "introduced" a failing status.

**The report says three things apart**: what this change introduced, what was already broken, and what could not be read. Only the first is ever a failure.

**Hooks become optional, and smaller.** Delivery stays (session start and prompt: the rules, the routed contract). The post-edit and stop hooks stop blocking by default: a finding is a note in the session, the same text the commit report would print. A project that wants the block turns it on.

## What a false block costs in each place

- In a hook: the session stops mid-task, and the person may not be there.
- At commit: the person reads one line and can go on; an allow-list fix is one edit.
- In CI: a reviewer sees it beside the diff, where exceptions are already argued.

The same 2 false blocks in 12 cost least in CI and most in a hook.

## What is new to build

- `check --base <ref>` (or `--since`): the delta against a branch point, not only the working tree.
- A report format for CI (Markdown for a comment; SARIF or JSON for code scanning).
- An installer for the commit step and a CI template (one workflow file).
- A per-rule setting: report or fail.

## What could be deleted, or frozen

Listed by how sure the case is. Each needs its own look before anything is removed; park, do not delete, is the house rule.

**The case is strong (the evidence says unused or unneeded):**

- The stop hook's retry loop, and blocking in the post-edit hook as the default.
- The session baseline and its basis tracking (`hook_baseline.mjs`): it exists only so a block is fair to a session. A commit diff needs no baseline.
- Lessons (`lessons.mjs`): they record a blocked violation that cleared. No block, no lessons.
- The calibration that decides who may block in a session (`standings.json`, `live_grammar.json`, `rulesMayBlock`, the advisory-or-gate split in hook text). In a report every verb reports; "fail" is the project's per-rule setting.
- Hook fire tracking for setup's "done" (`hooks-fired.json`, `hook_fires.ts`), if hooks are optional.

**The case is plausible (depends on what use shows):**

- The orchestrated Agent Manager engine (work runs, packets, lanes, warm sessions, the orchestrator and its reviewer, pre-check approvals, autonomy). It was already "legacy" behind the hooked run, and its guarantees are blocks.
- The hooked run's injected post-edit and stop hooks. The run could end with the same report a commit gets.
- The in-band MCP edit check: same text as the report; keep one path.
- Hook context budgeting beyond the rules and one contract (skill headlines, architecture placement, software specs, plan lines), each added to be delivered by a hook. Delivery works with a README, so each must show it earns its characters.
- The Windows-side hook commands and `hook install --target`, `hook run`, `doctor`: they exist to make hooks fire across an OS boundary.
- The control mod's guard and pane, where its job is a person's step on a rule a hook enforces.

**Not touched by this note:**

- The derived layer: the six frontends, the IR, threads, contracts, the map, data zones, exposure, the export. Part 2's third log is its first evidence.
- The verbs and the three verdicts.
- The rule store and a person's steps on it.

## What this does to the claim

Smaller and easier to defend: "state the few boundaries that must hold; every change is checked against them for zero tokens, and the report says what the change introduced". It gives up "stops an agent's mistake as it is made", which no result supports.

## What would change this note

- Part 2 shows real blocks that a commit report would have been too late for.
- h025's move 4 shows another tool states the same three rules. Then the check itself is the part in question, and the derived layer is what is left.

**2026-11-30, the second one happened.** Semgrep's community rules found all 6 field catches with no false match (h025). Before any of "what is new to build" above is built, the question is what a VibeGraph report says that a Semgrep rule file in CI does not: the delta against the base, `unverifiable` where a tool would print a clean zero, and rules stated once beside the map. None of the three is measured. Also found there: the field project ignores `.vibegraph/` in git, so a CI check would have no rules to read; a report in CI needs the rule store committed.
