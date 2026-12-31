# h034-empty-plans

- **Status**: run 2026-12-28. The falsifier did not fire; the matcher was a small part of the problem. Pre-registered the same day, before any plan was computed for any task below and before any code changed.
- **Runs that showed it**: 7 of 19 plans saved in private projects had no packet (counted 2026-12-27, not by this file)
- **Category**: none in `bench/taxonomy.md`
- **Layer**: `thread_remit.ts` (matching), `plan_work.ts` and `export_knowledge.mjs` (what an empty plan says)

## Question

Why does `export --task` return a plan with no packet, and which of those causes can be fixed without guessing?

## The tasks

The 19 saved plans are not on this machine, and no other saved plan or `--task` text is. So they are not
measured here; `bench/plan_census.mjs` can be run where they are, and prints counts only.

Measured instead: merged pull requests into `main`, whose title is a task in ordinary words and whose changed
files are known. In merge order, newest first, `vibegraph`: every 3rd. The field project (private, counts
only): every 5th. Each is read two ways:

- **title**: closest to how a person states a task
- **title and body**: written after the work, so it often names the files. It is hindsight, and is here to show
  names the matcher misses

Facts are read at the merge base of the pull request's head and the `main` it was merged into, with VibeGraph
`7849411a`, and frozen, so both versions of the matcher read the same thing.

## Causes of an empty plan, first that applies

1. **missed**: the task holds, as a whole word or path, the exact name of a file, function or class that some
   thread reaches, written in a form no English word has (a path or file name, an underscore, a dot between
   names, an inner capital, or backticks), and no packet came of it
2. **unreached**: such a name of something VibeGraph read that no thread reaches
3. **unread**: such a name, or a path, of a tracked file VibeGraph did not read
4. **no code named**: none of these

## What may change

Only cause 1 is fixed in the matcher, each form with a failing test first. For the rest the plan states its
cause and one next step. For cause 4 it also lists folders and the places of tested rules whose names are whole
words of the task, as "names that also appear in the task", and makes no packet of them.

## Measures

Of the files a pull request changed that exist at the base: **right**, those in some packet's files; **wrong**, a
packet's files it did not change. For each repository and reading: plans empty, by cause; right; wrong; and
wrong for each right one, over all tasks together.

## Falsifier

The change fails if, over both repositories, wrong files for each right one is higher than before on either
reading. It also fails if any plan that had a packet loses a right file.

## Amended 2026-12-28, after the first 48 field-project tasks were seen

- **The saved plans were found.** They are on a private server. The plan files
  were copied to a private folder and only counts are recorded. There are 20 now, not 19. `bench/plan_census.mjs`
  was not needed and not written.
- **The cause checker was too loose.** It called `res.ok` a missed name because the project has some function `ok`. A
  dotted name now counts only whole.
- Neither the measures nor the falsifier changed.

## Limits known before the run

- A title is not what the person asked for. It was written when the work was done.
- A packet's files are every file its thread reaches, so wrong files are many before any change.
- Neither repository is a stranger's.

## Result

Run 2026-12-28 on 102 pull requests (80 of the field project's, 22 of ours). Zero tokens, no freeze failed.

**The falsifier did not fire.** No plan that had a packet lost a right file, and wrong files for each right one
did not rise on either reading.

| Title and body, 102 tasks | Before | After |
|---|---|---|
| Empty plans | 29 | 27 |
| Right files | 286 of 1343 | 290 of 1343 |
| Wrong files | 10193 | 10203 |
| Wrong for each right one | 35.64 | 35.18 |

By repository: the field project 25 empty to 23, right 143 to 147 of 904, 22.4 wrong for each right to 21.9. Ours did not
change: 4 empty, right 143 of 439, 48.8.

**Titles alone: 102 of 102 plans empty, before and after.** 101 name no code and one names a file VibeGraph did not
read. No right or wrong files, so the ratio is undefined there.

**Why the 29 were empty:** 20 name no code, 3 name something VibeGraph did not read, 4 name something no thread
reaches, 2 were missed. Only the last 2 were the matcher's, and both now have a packet: one names the 1 file that
was right and none that was wrong, the other names 4 files, all wrong. Six more plans changed: three gained a
right file and lost a wrong one, and three gained wrong files only (1, 1 and 7).

**The 20 saved plans:** 7 empty. 3 name files the task itself creates, 2 name no code, 2 name files in a language
VibeGraph does not read, 0 were missed. Of the 20, those with a pull request named 31 right and 96 wrong files
before the change. This was not measured again after it.

**Found, not fixed: plans that are not empty name far too many files.** The middle one names 14 files on the field
project (the largest 255) and 471 on ours. 17 of the field project's 57, and 2 of our 18, name no right file at
all. A packet lists every file its thread reaches, which this change does not touch.

**Not checked:** whether the new line for an empty plan leads a person or an agent to a better second task.
