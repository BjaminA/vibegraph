# What a hook costs, before and after issue 001

A hook on this repository (3,143 source files, 2,348 threads) used to be ended by
Claude Code before it finished, kept nothing, and left its working file in the
temporary folder. It now stops itself in time, says that nothing was checked,
keeps what it finished, and leaves nothing behind. In this measurement four
firings completed a first check from an empty cache, and one firing checked an
added source file.

## This repository, one run each, in milliseconds

"Base" is `2f222634`, measured earlier on a busier machine. "Extractor fixed" is
`0899ad0c`, measured straight after "now" on the same machine, so those two
columns are the fair comparison.

| case | base (load about 7 to 18) | extractor fixed (load 3 to 6) | now (load 3 to 4) |
|---|---|---|---|
| empty cache | 543,859 | 144,473 | 143,437 |
| nothing moved | 3,845 | 3,233 | 3,266 |
| one function added to a TypeScript file (`src/webview/system/arch_lens.ts`) | not measured | 51,291 | 28,515 |
| a Markdown file added | 363,243 | 142,396 | 4,000 |
| a Python file added | 331,633 and 315,930 | 144,616 | 8,490 |

## The small project (`examples/fleet-telemetry`), median of five, in milliseconds

| case | before (load 7 to 9) | after (load 3) |
|---|---|---|
| empty cache | 2,418 | 2,269 |
| nothing moved | 31 | 32 |
| one function added | 853 | 835 |
| a Markdown file added | 2,511 | 46 |
| a Python file added | 2,422 | 721 |
| entries left after 10 killed runs | 10 | 0 |

## Real hook commands under their real budgets, this repository

The budget is 75% of the limit the hook is installed with: 45 s at session start
and prompt, 90 s after an edit, 135 s at the end of a turn. Every firing left 0
bytes in the temporary folder, and every one exited 0.

| sequence | firings until one completed | seconds each |
|---|---|---|
| session start, empty cache | 4 | 45, 45, 45, 49 |
| the next prompt | 1 | 5 |
| after an edit that added a source file | 1 | 39 |
| after an edit, empty cache | 2 | 90, 53 |
| the end of that turn | 1 | 9 |

## Causes found

- The extractor grouped a thread's containers again for every function. Fixed in
  `0899ad0c`.
- A path that is not a source file was part of the cache key, so one Markdown
  file discarded every parse and thread. So did one new source file.
- Linking and discovering Python files scanned the whole project for each
  import: 18.8 s and 3.2 s, now 1.4 s and 0.3 s on this repository's 631 Python
  files, with the same output.
- A killed run saved nothing, so the next one started again and was killed too.
- A killed run left its working file. Most were 90 to 135 MB each here.

## What is slower, and what is still slow

- Parsing from an empty cache takes longer: 70.7 s against 51.5 s. It now runs in
  groups of 150 files, so that a stopped run keeps the finished groups. Linking
  and discovery got faster by about the same amount, so the total did not move.
- A thread's lines are now written to a named file that a later run can read.
  Extraction took 65.0 s before and after, so this costs nothing measurable.
- An edit still extracts again every thread that walks the edited file: 44
  threads and 22.6 s of the 28.5 s above.
- After an edit, untrusted input is followed through the whole project again. That
  took 23.8 s of one profiled firing of 40 s. It now takes about 9 s: see the next
  section.

## Following untrusted input after an edit

Measured after the tables above, which do not include this change. "Before" is
`d999bda8`. One run each, in milliseconds, with the one-minute load average.

| what was measured | before | after |
|---|---|---|
| the analysis alone, this repository | 24,724 (load 7.2) | 9,726 (load 14.0) |
| the analysis alone, `examples/fleet-telemetry` | 62 (load 7.2) | 62 (load 14.0) |
| the analysis alone, `test/fixtures/polyglot/shop_demo` | 33 (load 7.2) | 33 (load 14.0) |
| the analysis inside a profiled post-edit hook, this repository | 26,087 (load 8.4) | 8,907 (load 5.8) |
| that whole hook | 92,049 (load 8.4) | 50,477 (load 5.8) |
| a post-edit hook without the profiler, this repository | 73,640 (load 8.6) | 44,875 (load 6.2) |

The whole-hook rows also hold the difference in load: in the profiled pair,
reading the project took 50.9 s before and 33.1 s after, and this change does not
touch that. Only the analysis rows show what the change did.

- Cause: each module-level value asked every function of the project whether it
  was in the same file, and each of the 633 findings read every function and every
  thread's nodes again. Both now read an index built once.
- The full result is byte-identical on all three projects. For this repository its
  sha256 is `a5d96c54cfffd396bbfa639ae5264295109b1e0646a8096ce4d2757dbaad58b2`
  before and after.
- About 3.5 s of what is left is the index of calls between threads, built again
  for this analysis.
- When a post-edit hook's time is already spent before this analysis starts, it is
  not started. The hook says that it was not run and that this is not a pass. The
  stated rules have been checked by then, and still block.

## Conditions and limits

- 2026-12-29, 16 cores shared with other work, Node 22.24.0. Each figure for this
  repository is a single run. Read them as sizes, not as exact values.
- `before.json` and `after.json` hold every figure and stage, except those for
  following untrusted input. The two tables of cases are written by
  `scripts/dev/measure_hook_temp.mjs`; the hook firings and the figures for
  untrusted input come from scripts that were not kept.
- The budget covers reading the project. It is looked at once more before the
  check starts and, after an edit, before untrusted input is followed. Neither is
  stopped once it has started. The first analysis of a session, at its start or
  first prompt, is not left out when time is short. A stated `command` rule has
  its own limit.
- The time counts from the start of the hook's own process. An `npx` or
  `wsl.exe` in front of it is not counted.
- An edit to `package.json`, a `tsconfig.json`, `Cargo.toml`, a workflow or the
  manual entry points still rebuilds everything.
