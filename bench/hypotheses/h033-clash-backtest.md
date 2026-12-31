# h033-clash-backtest

- **Status**: pre-registered 2026-12-27, before any merge, test run or prediction was computed for any pair. **Run
  2026-12-27 and 28: the data cannot decide (0 MEANING of 191 pairs; 10 were needed).** See Result
- **Runs that showed it**: none. It asks whether a feature is worth building, not whether a failure is fixed
- **Category**: none in `bench/taxonomy.md`
- **Layer**: none changes. No product code is written for this file

## Question

Two changes were open at the same time. Does VibeGraph say that they will clash better than a plain
list of the files each one touches? If not, no clash check is built.

## Mechanism

A thread walks from an entry point through the functions it calls. When one thread reaches files of
both changes, or one change edits a function that the other's edited code calls, the two can break
each other with no file in common. A file list cannot show that.

## The pairs

- `vibegraph`: every merged pull request on 2026-12-27. The field project: the last 400 merged that day. It
  is private: it stays in a local clone, and only counts from it are recorded here.
- Base branch `main` only. Two are a pair when each was created before the other was merged.
- Stacked pull requests are left out: a pair is dropped when one head is an ancestor of the other.
- Counted by this rule from times and ancestry alone, before this file was committed: 10 pairs in
  `vibegraph` (18 stacked dropped), 181 in the field project (32 dropped).

For a pair, A and B are the two final heads and M is `git merge-base A B`.

## Excluded files

Not counted as touched, and a conflict in one of them alone is not a clash: lockfiles
(`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`), `CHANGELOG*`, anything under `dist/`, `build/`,
`vendor/`, `node_modules/`, `docs/history/`, `archive/` or `archives/`, names holding `.generated.` or
`.min.`, `*.snap`, and in `vibegraph` the regenerated `test/fixtures/**/*.json`. A *code file* is one
that ends in .py .ts .tsx .js .jsx .mjs .cjs .sh .bash .sql .cpp .cc .h .hpp .rs. Nothing else counts.

## The truth

1. **TEXT**: `git merge-tree --write-tree A B` reports a conflict in a code file that is not excluded.
2. A conflict only in other files: the pair is **not decided**, because there is no merged tree to test.
3. Else the test files are run on M, A, B and the merged tree, each file on its own, in a container with
   no network and no secrets. Dependencies are installed beforehand from each tree's own
   lockfile with install scripts off, except that a native module the tests load is rebuilt.
   - **Not decided** when a tree does not install; or when a side's own tests fail: a test file that is
     green on M is red on that side, or one the side added is red.
   - A test file red on M is a standing failure of this environment and is left out of the pair.
   - A file that fails a side by this rule is run twice more there, and fails it only if red all three times.
   - **MEANING**: a test file green on A and on B (or present on one side only, and green there) is red
     on the merged tree. Every such file is run twice more on all of A, B and the merged tree. It counts
     only if it is red on the merged tree and green on each side every time.
   - **NONE** otherwise.

Tests: `vibegraph`, every `test/*.test.mjs` (no browser tests). the field project, every package's test files with
the runner that package names; a package that names none is run with `node --test`. A file over 300 s is
red. A package's own single test runner, where that is all it has, counts as one file. Secondary, reported apart and in no falsifier: the same rule with the type checker's errors in
place of tests, for the field project's TypeScript packages.

Tried before this file was committed, on today's `main` of each, which is no pair's tree: `vibegraph`
406 of 406 files green in 13 minutes; the field project about 70 s, with one package's tests needing a tool the
container lacks (standing failures) and 21 files needing the native module above.

## The predictors, all read at M

A side's *files* are the code files it changes from M that exist at M. Its *functions* are those whose
span at M holds a line it changes.

- **(a)** the two share a file.
- **(b)** the two share a folder (the direct parent of a file).
- **(c)** VibeGraph: one thread reaches a file of A and a file of B.
- **(d)** VibeGraph: one side changes a function that a changed function of the other side calls, by an
  edge VibeGraph resolved.

(d) is given the changed lines and not only the files, so it knows more than the others. A planner
knows less than any of them, since it only guesses the files. This is the best case for every predictor.
VibeGraph is `main` at `8503e50d`.

## Measures

For each predictor and repository: clashes found, of all clashes; and wrong warnings, meaning pairs
warned about whose truth is NONE. Pairs not decided are in neither, and are counted.

## Prediction

Most clashes will be TEXT, which (a) finds by definition. (c) will warn on many pairs, because a few
threads reach a large part of the code. (d) will be quiet and will miss most. My guess is that there are
too few MEANING clashes to decide.

## Falsifier

Over both repositories, (c) or (d) must find at least one third of the clashes that (a) misses, with
no more than two wrong warnings for each one it finds. Otherwise the hypothesis has failed.

**The data cannot decide** when fewer than 10 pairs in all are MEANING. TEXT is not used in its place,
and the bar does not move.

## Amended before any pair's tests were read (2026-12-27)

- **A pair whose merged tree holds no test file is not decided.** The rule above would call it NONE with nothing
  looked at. Found from file names alone: 27 of the field project's clean pairs are that old.
- Known at this point: `git merge-tree` for all 191 pairs (15 TEXT, 5 with a conflict only outside code, 171
  clean), and the first run of five trees, to try the runner. No pair was judged and no predictor was run.

## Limits known before the run

- Tests see only what they cover, so MEANING is undercounted and some wrong warnings may be right.
- Merged pull requests had already been made to fit. A final head often has `main` merged into it, which
  hides clashes that were found and fixed while the work was open.
- Neither repository is a stranger's, and most of the changes were written by Claude.
- Tests that need a network, a database or a credential are standing failures here and are left out.

## Change

None.

## Result

**The data cannot decide.** No pair in either repository is MEANING; the bar was 10. The falsifier is not
applied, and no clash check is built. Run 2026-12-27 and 28, zero tokens.

### The truth

| | field project | vibegraph |
|---|---|---|
| pairs | 181 | 10 |
| TEXT | 15 | 0 |
| MEANING | 0 | 0 |
| NONE | 134 | 10 |
| not decided | 32 | 0 |

Not decided in the field project: 26 with no test file, 5 with a conflict only outside code, 1 whose tree does
not install. New type errors on a merged tree: none in either.

### The field project

| predictor | pairs warned | TEXT found, of 15 | wrong warnings, of 134 NONE |
|---|---|---|---|
| (a) share a file | 34 | 15 | 10 |
| (b) share a folder | 62 | 15 | 29 |
| (c) one thread reaches both | 64 | 11 | 39 |
| (d) a changed function calls a changed function | 41 | 10 | 22 |

### vibegraph

| predictor | pairs warned | clashes found | wrong warnings, of 10 NONE |
|---|---|---|---|
| (a) | 2 | none to find | 2 |
| (b) | 6 | none to find | 6 |
| (c) | 6 | none to find | 6 |
| (d) | 1 | none to find | 1 |

(c) warns on exactly the pairs that (b) does here.

### Pairs only VibeGraph caught

None, in either repository. (a) finds all 15 TEXT pairs, as it nearly must: a conflict in a file needs both to touch it.

### Why the wrong warnings were wrong

Causes grouped after the result was seen; both repositories together.

- **(d), 23.** In 20 the called function changed only in its body: the line that declares it was the same on both
  sides, so the call still fitted. 14 of those share no file. In the other 3 that line did change, and all 3 share a file.
- **(c), 45.** 12 share a file, so (a) warns too. 14 more share no file but hold a direct call, (d)'s case. In 19 a
  thread passes through both changes and nothing changed in one calls anything changed in the other.
- **(a), 12, and (b), 35.** The two changed separate parts of a shared file, or separate files of a shared folder.

Not tried, and not a result: (d) limited to a changed declaration would drop those 20 and keep 3, all of which (a)
already warns on.

### Checks on the zero

- **A planted clash is caught.** In a throwaway copy, one side renamed a function and the other added a test that calls
  the old name. The same runner and rule said MEANING.
- Of the 134 NONE pairs, 22 have a side that changes no counted code file. The median pair leaves out under 1% of
  its test files as standing failures, the worst 1.6%.
- `vibegraph`: one test file (`view_ensure`) is red on every tree and nine more on the oldest ones, all red on M
  too and so left out. `view_ensure` was green in the timing run before this file was committed; why it is red here was
  not checked. One file was red once on three trees and green on both reruns.
- One `vibegraph` install and one of the planted copy's failed on a dropped connection and were run again.

### What it does and does not say

- It does not show that VibeGraph cannot predict a clash. There was none to predict.
- It does show the price of the warnings: 22 and 39 wrong ones in the field project, against 10 for the file list.
- Clashes that no test covers are not seen, and those found and fixed before merging are hidden (limits above).
- This was the best case: a planner guesses the files, and every predictor here was given them.

## Regression task

None: nothing changes.
