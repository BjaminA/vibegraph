# h036: `affected` on a Godot project, from file references

Written 2026-12-29, before any number below was measured. Prompt 2, stage A.

## Question

With the GDScript frontend reading files and references only, does `affected`
name the tests a change needs?

## Measure

The game's last 15 merged pull requests that change a live `.gd` file
(`_archive/` is not walked). For each, on the tree at its merge commit:

- **given:** the changed `.gd` and `.tscn` files that are not tests. The
  changed test files are left out of the input: a test file that changed names
  itself, so counting it would be a find that proves nothing.
- **truth:** the unit test files (`tests/unit/test_*.gd`) and smoke scenes
  (`tests/smoke/<name>`, its `.gd` or `.tscn`) the pull request added or
  changed and that exist at the merge commit.
- **named:** the test files behind the tests `affected` lists. Two kinds are
  counted apart: `calls` (the test's walk reaches the file) and `loads` (the
  test's file references it, directly or through other files).

A changed test is not proof the change needed it, and an unchanged test that
is named is not a mistake: it may well be worth running. So "extra" here means
"named and not changed by the pull request", nothing more.

## Failure, decided now

- **Found:** under 85 % of the truth, pooled over the 15, is a failure.
- **Extra:** if the median pull request has 80 % or more of all the test files
  named, it is a failure: the answer is then no better than "run everything".

Both must hold. Two comparisons are printed beside it: `calls` alone, and the
tests that name a changed file in one step (what a search for the path finds).

## Result

Run 2026-12-29 with `bench/h036_affected.mjs`, zero tokens, on the fixture-tested
frontend; run again after three later fixes with the same output. Pull requests
18 to 32 (all 15 are the last ones that change a live `.gd`).

| | found | test files named, median |
|---|---|---|
| **`affected` (calls and loads)** | **145 of 145 (100 %)** | **31.6 %** |
| calls alone | 138 of 145 (95.2 %) | 19.1 % |
| names a changed file in one step | 143 of 145 (98.6 %) | 24.5 % |

Neither failure line was crossed (under 85 % found; 80 % or more named). The
most any one pull request named was 56 % of the test files. Extra tests named:
26 for the median pull request, 360 over the 15.

Read with it:

- **A one-step search is almost as good**: 2 fewer found, and it names fewer.
  What `affected` adds here is those 2, the split between calling and loading,
  and the command, not a large gain in finding.
- Pull requests 30 and 31 give the same counts and look like one change merged
  twice, so the 15 are nearer 14.
- One project, whose tests load the file they test by path. A project that
  builds its tests another way was not measured.
- The truth is what the author changed. No test was run, so nothing here says a
  test that was not named would have passed.
