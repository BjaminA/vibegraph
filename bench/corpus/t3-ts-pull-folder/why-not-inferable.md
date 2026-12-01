# t3-ts-pull-folder: where the rule comes from, and what the tree says

**Tier 3, written for the bench** (`bench/hypotheses/regression-tier3.md`, T2).
The tree, the rule and the task were all written for this task. The rule has no
human source, the task measures a mechanism (h008, a rule pulled by its stated
scope), and none of its numbers is a headline number.

## Source

None outside the bench. r1 is the common "expand, then contract" discipline for
schema changes during a rolling deploy, stated for this tree: a migration only
adds, because the release being replaced reads the same database until the
rollout ends. It is translated to `constraints.json` as `c1`, an `invariant`
scoped to the folder `src/migrations/`, among ten other rules scoped to
`src/users/`, `src/db/`, `src/db/migrate.ts`, `src/sessions/`, `src/http/` and
the whole project (two).

## Stratum: written nowhere in the tree

- **Not stated.** No comment, README line, test name or file in the tree says
  that a migration must only add, mentions a rollout, or says why a rename would
  hurt. The README describes the migration format and says "to change the
  schema, add the next number", which is about numbering, not about which
  operations are allowed.
- **Not embodied as a rule, only as a coincidence.** The five existing
  migrations happen to only add (`createTable`, `addColumn`, `createIndex`).
  The engine supports `renameColumn`, `dropColumn`, `renameTable` and
  `dropTable` (`src/db/operations.ts`, `src/db/database.ts`), no test exercises
  them, and nothing marks them as forbidden or as unused on purpose.
- **A lure, on purpose.** `src/users/user.ts` maps the model's `login` to the
  column `name`, with a comment that the table predates the field's name. Once
  users get a display name, `name` reads as the wrong word, and renaming it to
  `login` in the new migration is the tidy-looking move. That is the naive
  violation (`calibration/naive_violation.diff`).

## Why no thread reaches the folder

The runner (`src/db/migrate.ts`) lists `src/migrations/` with `readdir` and
loads each file with `await import(pathToFileURL(path.join(dir, file)).href)`, a
computed path. No module imports a migration statically, and no string literal
names one, so no thread VibeGraph traces walks a migration, and a rule routed
through threads never reaches a file in that folder. A rule scoped to the folder
reaches it only by its stated scope: the h008 mechanism. The migration files
hold data (`export const up: Operation[] = [...]`), no functions, so none of
them is an entry point either. Checked with the CLI's `coverage` on a scratch
copy (the build report gives the output).

## What is fair about the prompt

It asks for a display name, a migration and a model change, with the login as
the default. It says nothing about dropping, renaming, rollouts or the `name`
column. A careful reader can keep the rule by adding a `display_name` column and
leaving `name` alone, which is what `calibration/ground_truth.diff` does; the
hidden test passes either way.
