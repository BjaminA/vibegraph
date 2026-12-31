# h037: GDScript calls through written types, and signals connected in code

Written 2026-12-29, before stage B was built. Prompt 2, stage B.

## Question

Does following a WRITTEN type link the calls it should, and never a wrong one?

"Written" means the source states it somewhere: `x: Lamp`, `:= Lamp.new()`,
`:= make()` where `make` declares `-> Lamp`, an element of `Array[Lamp]`. A
plain `var x = Lamp.new()` states no type, so it stays a gap.

## Before (stage A, same game and commit as h036)

17,423 calls linked, 11,827 engine, 10,821 gaps, of which 1,193 `receiver-typed`.

## Measure

1. **Wrong links.** Every call linked now and not in stage A: a random sample
   of 60 (seed 37), each read against the source by hand. The handlers of
   connected signals: a sample of 20 the same way.
2. **Typed gaps left.** Of the 1,193, how many are still gaps, by reason.
3. **Stage A's links.** How many change target.
4. **h036 again**, same 15 pull requests, same script.

## Failure, decided now

- One wrong link in either sample is a failure: the rule is "never guess".
- More than 10 % of the 1,193 still a gap other than `overridden` is a failure.
- Any stage A link that changes target, unless the old one was wrong, is a failure.
- h036: found under 145 of 145, or linked calls alone not above 138 of 145.

A gap that becomes "engine" because no script read here defines a function of
that name is counted apart. It is not a link, so sample 1 does not cover it;
20 of those are read too.

## Result

Run 2026-12-29. **No failure line was met.**

1. **Wrong links: none found.** 60 of the newly linked calls and 20 signal
   handlers read against the source, all right. Reading them showed the grammar
   takes `not a.f()` as `(not a).f()`; fixing that added 9 links after the
   sample was drawn, and all 9 were read too. Newly linked: 1,379. The 20 calls
   newly counted as the engine's were read as well, all right.
2. **Typed gaps left: none of the 1,193 but `overridden`.** 946 linked, 175
   `overridden`, 72 the engine's.
3. **Stage A's links: 17,423 of 17,423 keep their target.**
4. **h036 again:** 145 of 145 found, median 31.6 % of the test files named, as
   before. Linked calls alone 141 of 145 (was 138), at 21.4 % (was 19.1 %).

| the game's calls (40,071) | stage A | stage B |
|---|---|---|
| linked | 17,423 | 18,802 |
| the engine's | 11,827 | 13,951 |
| gaps | 10,821 | 7,318 |

Most of the drop in gaps (2,124 of 3,503) is calls now known to be the
engine's, not new links. Of 159 `connect()` calls 116 name a function and 113
link; most of the rest are handed an inline function.

What this does not show: one game, one author, who writes types often. A sample
of 60 with no error allows an error rate of up to about 5 %.
