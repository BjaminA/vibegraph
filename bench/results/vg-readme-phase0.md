# vg-readme Phase 0: what a context file could carry, measured

2026-12-04. Zero tokens. Tools: `bench/context_facts.mjs` (sizes and change
rate) and `bench/context_groups.mjs` (per group and per folder), at VibeGraph
`0521338e`. Each fact is rendered one line an item, sorted: the cost before
anyone designs the wording. Counts only; the field project is not named.

## The two projects

| | This repository | Field project |
|---|---|---|
| Parsed files at HEAD | 924 | 1,338 |
| Left out | `test/ reviews/ examples/ bench/ docs/ paper/ vendor/` (`.vibegraphignore`) | nothing |
| History measured | last 100 first-parent commits; 34 are merges carrying 339 commits of work | last 100 commits touching the project's folder; no merges |
| Stated rules, plan | none | 39 rules, a plan, 9 stated groups (today's files, put into every commit: git does not track them) |

The field project's 158 uncommitted changes are not measured.

## Size at HEAD and change rate

"Changed" = steps where the fact's rendering differs from the commit before, out of 99.

| Fact | This repo: items, chars | changed /99 | Field: items, chars | changed /99 |
|---|---|---|---|---|
| Entry points | 173, 9,958 | 7 | 549, 52,187 | 63 |
| Thread purposes | 171, 18,547 | 6 | 549, 89,265 | 69 |
| Architecture groups | 10, 204 | 1 | 27, 1,574 | 5 |
| Boundaries and payload keys | 33, 2,487 | 3 | 81, 6,970 | 8 |
| Single writers | 0 | 0 | 51, 5,147 | 5 |
| Where each stated rule applies | 0 (no rules) | 0 | 3 of 39 rules, 750 | 2 |
| Uncertainty, one line a file | 90, 5,167 | 34 | 285, 24,083 | 61 |
| Objective | 0 (no plan) | 0 | 1, 112 | 0 |

Elsewhere, at one commit: D1 (128 maintainer rules) rule places 12 rules, 7,245 chars after `ea46a491` (26,629 before); the fleet example 5 rules, 1 with a place, 234 chars.

## Per group, at HEAD (entry points + purposes + boundaries + uncertainty)

| Split | This repo | Field project |
|---|---|---|
| By architecture cluster | 11 groups, all at the root (one manifest): no group has a folder of its own. Largest 14.7 KB, median 0.5 KB | 19 groups incl. "ungrouped" (entry points no cluster holds, mostly tests). Largest 53.6 KB (ungrouped) and 52.6 KB; 4 over 10 KB, 14 under 4 KB, median 1.1 KB |
| By folder, depth 1 | 4 folders; largest 24.8 KB | 11 folders; largest 71.1 KB, 3 over 10 KB, median 0.9 KB |
| By folder, depth 2 | 8 folders; largest 16.9 KB (88 of 172 entry points in one folder) | 30 folders; largest 58.3 KB, 4 over 10 KB, 25 under 4 KB, median 0.9 KB |

## What the numbers say (for setting the cap; not decided here)

- **Entry points and thread purposes cannot sit in the top-level file**: 28.5 KB here, 141 KB on the field project. On the field project they also change in about two commits of three, so a block carrying them would fail `--check` on most commits.
- **The stable facts are small**: groups, boundaries, single writers, rule places and the objective total 2.7 KB here and 14.6 KB on the field project, and change in 1 to 8 commits of 99.
- **Uncertainty a file changes almost as often as entry points** (61 of 99 on the field project) and is 24 KB. Scoped to what a rule or section covers, as agreed.
- **Nested files by group:** most groups are small (field median about 1 KB), but the largest few hold most of the content (four field groups over 10 KB; one folder of 71 KB at depth 1). Clusters on a one-manifest project have no folder to sit in.
- **Rule places are small when rules are written as people write them**: 3 of 39 field rules name code that has a place.
