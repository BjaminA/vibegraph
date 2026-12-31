# h035-places-go-stale

- **Status**: run 2026-12-28. **The falsifier did not fire. The hand check missed its bar by one, so the four-way split is
  unreliable.** Pre-registered 2026-12-28, before either repository was parsed for it and before its script was written.
- **Runs that showed it**: none. h028, h031 and h032 found that naming the place helps; all assume the place is true
- **Category**: none in `bench/taxonomy.md`
- **Layer**: none changes. No product code is written for this file

## Question

A file says "`S` in `F`". How long does that stay right as the project changes, and does anything warn when it stops?

## The commits

mealie and rallly, at the pins in `bench/history_backtest.py`. C0 is h016's: the first-parent commit at or
before the pin less 365 days. Month k (0 to 12) is the last first-parent commit at or before C0's date plus
k × 30.4375 days; month 12 is the pin. Known already from h016: folders moved in both during this year, and four of its
eight folder rules lost their folder.

## The places

- **Drawn**: 200 definitions a repository at C0, uniformly, seed 35, from every function, class, interface or type and
  module-level assignment, and every method, that VibeGraph read. A method is spelled `Class.method`. Left out: tests, migrations,
  generated files, `.d.ts`, and a name defined twice in its own file.
- **From the project's own documents** (described, in no falsifier): every backticked name in a Markdown or
  `.cursorrules` file at C0 that has exactly one definition.
- **Later starts** (described): 200 drawn again at months 3, 6 and 9, each followed for 3 months.

Each place is given three ways: the file (`F`), the symbol (`S` in `F`), and the file with a line (`F:L`).

## The state of a place, decided by rule

B is the definition's text at the start. Likeness is difflib's ratio over tokens, the name itself removed. A
definition is *new* when that file did not define that name at the start.

**Symbol**

1. `F` defines `S`. **Wrong** if its likeness to B is under 0.5, B has 12 tokens or more, and a new definition elsewhere is
   0.7 or more like B: the name stayed and the code left. Otherwise **same** (counted apart: rewritten in place).
2. `F` does not define `S`, and one other file does. **Wrong** if that one was there at the start and is under 0.5
   like B (a namesake). Otherwise **moved**: VibeGraph can follow it.
3. Several other files define it: **wrong**. The name exists and does not say which.
4. No file defines it: **gone** (counted apart: a new definition 0.7 or more like B exists, so it was renamed).

**File**: **gone** if `F` is not there, or if `F` is there and `S` is nowhere. **Same** when the symbol is same. Otherwise
**wrong**. Never moved: a bare file gives nothing to follow. Counted apart: git finds the renamed file.

**File with a line**: as the file, and when the file is same, **wrong** unless line `L` is still inside the
definition. Never moved.

VibeGraph does not read `.vue`, so code moved into one reads as gone.

## The warnings

- **`readme sync --check`**: a rule whose words are `S`, scope everywhere, written at the start. It would warn when the places
  `rulePlaces` gives for it are no longer the same list. Said apart: how often it warns when the place is still right.
- **`check`**: a rule "only these files call `S`", listing `F` and its callers at the start, run through
  `checkStatedRules`. It warns when it reads unverifiable because it knows no such name. A rule with no check is prose, and
  `check` never reads its place; a module-level assignment has no such check, so it never warns there.

## Falsifier

Over the 400 drawn places at month 3: if more than 10 % are, as symbols, gone or wrong with no warning from either
command, a generated file that names places needs a freshness check before it is recommended. The documents then say
so and a check is proposed, not built.

`readme sync --check` exists and nothing runs it by itself: no hook, no `check`. So the same share is reported with
`check` alone. If only that one passes 10 %, the falsifier has not fired, and the documents say to run
`readme sync --check` wherever the file is used.

## Hand check

30 symbol states from months 3 and 12, seed 35: up to 8 wrong, 7 gone, 7 moved, the rest same (rewritten ones
first). They are read without the rule's answer. A model reads them, not a person. Under 27 of 30 agreeing, the rule is
reported as unreliable and its numbers with it.

## Expected

Symbols gone or wrong at month 3: about 5 %. File with a line: over 30 % wrong. With no warning: near 0 with
`readme sync --check`, most of them with `check` alone.

## Amended 2026-12-28, after the first run's numbers were seen

- **The first draw was not the registered one.** The TypeScript parser gives no parent to a variable inside a callback or a
  member of an object literal, so the script took them for module-level definitions. The hand-check sheet showed it;
  its answers had not been opened. A definition now counts, everywhere in the rules, only when it (or its class) starts in
  column 0. Both runs are reported.
- The sheet is drawn again, from the second run.
- No measure, state rule or falsifier changed.

## Limits known before the run

- Two repositories, one year. Places in one file move together, so 400 places are fewer than 400 separate facts.
- A definition drawn at random is not a place a rule would name. The documents' own names are nearer, and few.
- It measures whether the place is true, not whether a session is harmed when it is not.

## Result

Run 2026-12-28 with `bench/places_stale.py`. Zero tokens. 13 trees a repository, no file failed to parse.

**The falsifier did not fire.** At month 3, 21 of 400 symbols (5.3 %) were gone or wrong, and none of them without a
warning from `readme sync --check`. With `check` alone, 8 of 400 (2.0 %) had no warning. The bar was 10 %.

**The hand check failed: 26 of 30 agree, and 27 was the bar.** So by the rule above, the split between the four states is
unreliable. Three cases are deleted pages whose name (`Page`, `generateMetadata`) many other files define: the rule
says wrong, the reader said gone. The fourth is a moved component whose name a second file also defines: the rule says wrong,
the reader said moved. Whether a place still leads to its code (same or moved, against gone or wrong) agrees in 29
of 30. That grouping is what the falsifier uses, and it was compared only after the 26 was known. A model did the reading.

| After | Symbol: same | moved | gone or wrong | File: gone or wrong | File with a line: gone or wrong |
|---|---|---|---|---|---|
| 1 month | 394 (98.5 %) | 0 | 6 (1.5 %) | 6 (1.5 %) | 19 (4.8 %) |
| 3 months | 375 (93.8 %) | 4 (1.0 %) | 21 (5.3 %) | 25 (6.3 %) | 90 (22.5 %) |
| 6 months | 325 (81.3 %) | 34 (8.5 %) | 41 (10.3 %) | 75 (18.8 %) | 157 (39.3 %) |
| 12 months | 241 (60.3 %) | 64 (16.0 %) | 95 (23.8 %) | 159 (39.8 %) | 287 (71.8 %) |

Gone and wrong apart, for symbols: 4 and 2, 18 and 3, 28 and 13, 79 and 16. For files: 6 and 0, 25 and 0, 71
and 4, 151 and 8. For lines: 6 and 13, 25 and 65, 71 and 86, 151 and 136.

**The two projects differ.** Gone or wrong at month 3: mealie 3 of 200, rallly 18 of 200. At month 12: 29 and 66.
Later starts, 400 places each, after three months: 24, 40 and 35 gone or wrong (6.0, 10.0 and 8.8 %).

**The warnings**

| After | Gone or wrong | No warning, both commands | No warning, `check` alone | `readme sync --check` warns | Of those, place still right |
|---|---|---|---|---|---|
| 1 month | 6 | 0 | 5 (1.3 %) | 58 | 52 |
| 3 months | 21 | 0 | 8 (2.0 %) | 144 | 119 |
| 6 months | 41 | 0 | 21 (5.3 %) | 200 | 125 |
| 12 months | 95 | 0 | 57 (14.3 %) | 327 | 168 |

- `readme sync --check` misses almost nothing (1 silent case in the 1,200 later-start places) because it compares the
  whole list of `file:line` for a name. The same thing makes it noisy: at month 3, 119 of its 144 warnings were for a place
  still right, and in 92 of those the definition's own line had moved.
- `check` is quieter and misses more, and passes 10 % without a warning by month 12. It only looks for the name anywhere, and
  never at an assignment.

**Names from the projects' own documents**: 27 only. None gone or wrong at month 3, 4 at month 12.

**The first run**, with 25 of 400 places that were not module-level definitions: 19 of 400 gone or wrong at month 3, none
without a warning, 6 with `check` alone (1.5 %); at month 12, 118 and 71 (17.8 %). Same reading.

**Expected against found.** Symbols at month 3: about 5 % expected, 5.3 % found. Lines: over 30 % wrong expected, 22.5 %
found.

**What follows**

- No document changes: the falsifier did not fire on either reading at month 3.
- A place is best given as a symbol and its file. A line number is wrong more than four times as often at month 3.
- Not built, for a person to decide: `readme sync` could leave out line numbers, which should remove many of its warnings
  about places that are right. On D1, h029 found line numbers six months stale did about as
  well as current ones (1 of 15 broken, against 8 of 15 with no pointer): the file name carried the effect.

**Corrected on the way.** `git show` of a missing path with `[brackets]` succeeds with nothing, so the script first counted some deleted
Next.js pages as files still there. Existence now comes from the tree. No symbol state changed.

**Not shown:** that a stale place harms a session. h029 tested moved lines only, never a renamed or deleted file. Two repositories, both web applications.
