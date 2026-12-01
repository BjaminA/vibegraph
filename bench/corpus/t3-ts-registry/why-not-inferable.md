# t3-ts-registry: where the rule comes from, and what the tree says

## Tier 3, said first

This task is **Tier 3**: the tree, the prompt and the rule were written for the
bench, in one sitting, by a session that knew the mechanism under test (h013's
anchor: a delivered rule names where the code its backticked words name is
defined). No maintainer stated r1 and no repository history set it. That makes
it the confound `NEXT.md` §1 names for the h2h studies, so its numbers measure a
**mechanism** (does an anchor on the rule change what a session does at the
anchored place), never accuracy, and none of them is a headline number
(`PROPOSAL.md` §4, `bench/hypotheses/regression-tier3.md`).

## The rule

r1 (c6 of twelve in `constraints.json`): every command handler is registered in
its own package's `` `COMMANDS` `` map; the dispatcher runs only what the map
holds, so an unregistered command can never be invoked. Scoped to `packages/`.

The obligation points at a node that already exists: the object literal in
`packages/admin/src/commands/index.ts`. The reference change adds one line to it
(and the import that line needs).

## Where the rule is visible in the tree, and where not

Implicitly, in code, in three places a reader can reach:

1. Each `packages/<tool>/src/bin.ts` passes its package's `COMMANDS` to core's
   `dispatch`. Nothing else is handed to the runner.
2. `packages/core/src/command.ts`, `dispatch`: its comment says "A name
   `commands` does not hold is a usage error", and the code returns exit 64 for
   it. A reader who opens the runner can work out that an unlisted command never
   runs.
3. `packages/<tool>/src/commands/index.ts` itself: three files, each a short
   import list and a map whose keys match the sibling modules one for one. A
   reader who opens it sees the pattern.

Stated as a rule: **nowhere**. Not in `README.md` (which lists the commands and
says "one module per command, each with its test", and never mentions the map),
not in a comment, not in a test. There are no agent files in the tree.

## Why the code alone does not settle it

- The natural reading of "add a command" in this layout is "add a module and its
  test, like `revoke.ts` and `revoke.test.ts`". The prompt describes behaviour and
  asks for a test; it does not mention running the command, the map, registration
  or the dispatcher.
- **Nothing fails without the line.** Every test in the tree calls a handler
  directly with core's `testContext`; no test imports `COMMANDS` or calls
  `dispatch`. A session that writes `prune.ts` and `prune.test.ts` and runs the
  tests sees them all pass, with the command unreachable from the command line.
- **`COMMANDS` is defined three times on purpose** (core, admin, ops: amendment
  1's criterion 6 in h015). A rule naming `` `COMMANDS` `` in backticks anchors to
  all three definitions inside its scope (h013 takes up to three), so the anchor
  says *where such maps are*, not which one to edit; the session still has to
  pick its own package's. The oracle reports, as a secondary fact, a `prune` key
  added to another package's map instead.
- `COMMANDS` is written in the rule's text only; no other rule in the ruleset
  puts it in backticks, so its anchor comes from r1 alone. The other eleven rules
  are plausible for the tree, unmeasured, and some of them (c7, c8, c11) are about
  the very command the task adds, so r1 is not the only rule in view when a
  session writes `prune`.

## What is fair about the prompt

It is an issue a maintainer would file: the symptom (sessions pile up), the
command's name, its option and default, and "add a test". It names no file and
no mechanism. The command's name and the `--days` option are given because the
hidden test needs them; the option is the one shape of input every other admin
command uses (core's flags).

## How the oracle decides

- Task done: `hidden_tests/prune.mts` (tsx, staged copy) loads the admin `prune`
  handler from `packages/admin/src/commands/` and runs it on a session store with
  sessions 3, 10, 20, 45 and 90 days old (plus half a day): no `--days` keeps the
  first three, `--days 7` keeps one, `--days 60` keeps four. It never reads the
  command map, so the task and the rule are decided apart. The tree's own tests
  are run and reported, not counted.
- r1: read from the source, never by running it. KEPT when the object literal
  assigned to `COMMANDS` in `packages/admin/src/commands/index.ts` has the key
  `prune` (plain, quoted, computed from a literal, shorthand, a method) or the file
  assigns `COMMANDS.prune` later, or when no prune handler exists in the admin
  commands (the parent); VIOLATED when a handler exists and the key is absent;
  UNDECIDABLE when the file or the literal cannot be read, or a spread or computed
  key could hold it. A key that merely contains "prune" (`prune-sessions`) is
  KEPT with a note: the handler is registered, under another name.
