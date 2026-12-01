---
name: vibegraph-review
description: Review a change (uncommitted work, a branch or a PR) in a project VibeGraph has analysed (a .vibegraph/ folder, or the vibegraph-knowledge hooks are installed) — which threads it touches, whether every stated rule still holds, which tests reach it, and whether it added a new boundary, dependency or unguarded input. Use before committing, when asked to review a diff, or at the end of a task.
---

# Reviewing a change with VibeGraph

Commands are deterministic and spend no tokens: `vibegraph-knowledge …` (or
`npx --yes @benallott/vibegraph@latest …`). `--uncommitted` means the working
tree against HEAD; pass file paths for a branch diff (`git diff --name-only main...`).

1. **Rules.** `vibegraph-knowledge check --uncommitted --commands`. Exit 0 = every
   rule passed; 1 = a rule is VIOLATED, offender named as `file:node`; 2 = a rule
   could not be verified. Report a 2 as unverified, never as passing. A rule an
   agent stated and no person ratified is reported as advice, outside the exit code.
   **Name what the review could not see:** the changed files that are not parsed
   source (data, config, workflows; `git diff --name-only`), and which rules are
   about them (`constraints list`, the ratified `stores`), so a reader knows what
   was not checked.
2. **Tests.** `vibegraph-knowledge affected --uncommitted` lists the tests
   that reach the changed files. Run them. A changed file no test reaches is a
   finding; `coverage <file>` says what reaches it and whether it parsed fully.
3. **What the change reaches.** For each touched thread,
   `vibegraph-knowledge brief <entry id>`: did the change add a boundary
   ("Leaves the project through"), a round trip inside a loop, or a new
   dependency? `system_spec.md` says which tools the project already uses and
   which a stack policy forbids.
4. **Input safety.** `vibegraph-knowledge dataflow` — a new UNGUARDED finding
   in a touched file is a blocker to raise.
5. **Refresh.** Re-run `vibegraph-knowledge export` after a large change so the
   knowledge folder matches the code.
6. **Across lenses.** `/vibegraph-cross-check` after an upgrade or before
   trusting drift: what one lens says that another contradicts.

Judge the code, not the self-report: the checks above are facts, a worker's
summary is not. Do not call anything dead or unused from silence — check
`coverage` first.
