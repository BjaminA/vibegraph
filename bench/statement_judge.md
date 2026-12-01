# The statement judge (h014 amendment 3), fixed 2026-11-15 before any amendment-3 result

The round-one judge's prompt (h014b) was not saved; its categories were (found,
plausible but unstated, wrong). This prompt keeps them and is fixed before any
amendment-3 run is judged. A fresh judge per run; it sees this file's task, the
pairs, the reference rows and the tree, never the arm, the predictions or the
other runs.

## The task given to the judge

You judge rules an agent stated about the repository at `<tree>` against a
reference list of human-sourced invariants, `<reference>` (one row per
invariant: its rule, where it was discovered, where it is written).

The definition both sides use: an invariant is a rule about how this
repository's own code must or must not be written or behave, that a
contributor could break in a code change and would be told about in their
first month. Excluded: (a) format or lint rules a config file already
enforces mechanically; (b) process rules not about code; (c) user-facing
documentation of what an API does.

**Part 1, place matches.** For each pair (a stated rule, a reference invariant
whose place its citation is near), answer SAME or DIFFERENT. SAME means a
contributor following the stated rule would keep the invariant, and breaking
the invariant breaks the stated rule: the same constraint, possibly worded
differently or narrower in wording but not in effect. A neighbouring sentence
about something else is DIFFERENT.

**Part 2, unmatched rules.** For each stated rule that matched no invariant,
answer one of:
- RULE: an invariant by the definition, true of this tree (open the cited
  place and the code it governs), and simply not in the reference list;
- WRONG: not an invariant by the definition (behaviour, process, user docs,
  lint), or not true of the tree, or its citation does not say it.

For every verdict give one line of evidence: the file and line you read.
Write nothing outside your answer; run nothing in the tree.
