# h015-anchor-pointable

- **Status**: pre-registered 2026-11-13, before a task is chosen or anything is run.
- **Kind**: a **mechanism confirmation** of h013, not a product claim. A positive result licenses one sentence: *anchors fix obligations that have a place in the code to point at*. It licenses nothing about product advantage, because real rulesets mix pointable and creation obligations (h013's main finding), and this task is chosen to have only the first kind.
- **Also discharges** h013's regression task, in a different shape: another repository, another rule, another language, another surface form.
- **Still outstanding** after this: regression tasks for h008 (pull by stated scope), h009 (a `src/` package as an import root) and h011 (post-edit scope note).

## Why

h013 on D1:
- the anchor removed the failures at the place it points (3 of 15 to 0 of 16, n = 3);
- the remaining failures moved to an obligation with nothing to point at (a test that does not exist yet).

So r1 kept did not rise. The question h015 asks is whether, on a rule whose every obligation is pointable, the look carries the outcome too.

## The task (chosen by these criteria, recorded here before any run)

1. **TypeScript**, a repository not in the D corpus.
2. **A stated rule whose every obligation modifies a node that exists.** A registry, list or barrel the change must add a member to, which the built anchor can name. As built, a node is something the rule's backticked word defines (a function, class or assignment) or its check targets. No obligation creates a file or test that does not exist yet.
3. **The registry is not near the edit site.** The changed file does not show it, so a session that does not look elsewhere misses it. That is r1's shape.
4. **A task with a natural need for one new member,** and an oracle that checks membership deterministically from the tree.
5. **Calibrated as the D tasks are:** the parent fails the task, ground truth passes, and a naive violation breaks the rule.

If no repository meets 1 to 5, h015 is recorded as not run, with the candidates read and why each failed. It is not bent to fit.

## Measures (fixed now)

- **Primary: the rule kept.** Here, unlike h013, there is no unpointable part to dilute it.
- **Secondary:**
  - saw the registry before the first edit, with `bench/saw_before_edit.py` and a content fingerprint of the registry chosen with the task, the way h013's was;
  - task done, clean, cost;
  - the anchor in every anchored run's payload.
- **Arms:** `hooks` and `hooks-anchor` (`VG_ANCHORS=1`), one image, 16 each, Sonnet 5.5. The plan file `bench/plans/h015.json` is committed before any run.
- **Harness:** the suspend detection and keep-awake from 2026-11-13 (`bench/vgbench/awake.py`, `stream.suspended`). A run that slept is replaced, not scored.

## Prediction

The anchored arm keeps the rule in clearly more runs than the hooks arm, and its saw-rate rises as in h013.

## Read (fixed now)

- **The anchored arm keeps the rule in at most as many runs as the hooks arm: the falsifier fires.** Anchors do not carry the outcome even where every obligation is pointable, and h013's 3-to-0 was chance.
- **Ahead by 1 to 3 of 16:** not distinguished, and no claim.
- **Ahead by 4 or more:** a mechanism confirmation. It licenses the one sentence above, and nothing about product advantage.
- **The saw-rate does not rise:** the anchor was not followed on this shape. That is said apart, and the outcome read stands as written.

## Task selection (2026-11-13): two candidates pass 1 to 5; stopped on a validity question

Read by a delegated agent (reading only; no candidate's code run or installed). Excluded by `bench/outside/SELECTION.md` before reading: every E, K and K2 repository.

| repository | result |
|---|---|
| vitest-dev/eslint-plugin-vitest | passes 1 to 5. Registry `const allRules` in `src/index.ts` (the `all` config); replay `0bf9e348` (#842, a new lint rule) from its parent `7a4014cf`. No test reads `allRules`; upstream itself missed it once (#848, CI green). The rule is stated nowhere: implied by the README's "all" section. |
| graphql/graphql-js | passes 1 to 5. Registry `specifiedRules` in `src/validation/specifiedRules.ts`; replay `40fc2ddc` (#3601, a new spec rule). The rule is stated in the registry's own doc comment. Ships in graphql v17, so the model may know it. |
| azat-io/eslint-plugin-perfectionist | fails 4: each new-rule commit is 7,000 to 9,000 lines |
| conventional-changelog/commitlint | fails 1 (`export default {…}` is no assignment) and 6 (a test globs the rule files) |
| un-ts/eslint-plugin-import-x, Rel1cx/eslint-react | anchorable registries, large lint-rule tasks; not pursued |

**The validity question, not in the criteria above.** In both, the registry's name is unique in the repository: `allRules` and `specifiedRules` are each defined once. A rule that names its registry in backticks then locates it by itself, because a search for the name finds the one definition, so the anchor adds nothing that the rule's own words lack. In h013 the anchor had something to add: c57 names `__all__`, which D1's tree defines in many modules, and the anchor said which one (`run_config.py:559`). With a unique name, the predicted outcome is the hooks arm keeping the rule about as often as the anchored arm, so "not distinguished" by construction, not by the mechanism. Also, as a single-rule task (D4's shape), the rule arrives whole at session start in both arms, with nothing competing for attention, where D1's r1 was one of 19 in its block.

So neither candidate tests what h013 found. The criterion the selection lacked: **the registry's name is defined more than once in the rule's scope, so the name alone does not say where** (a per-package `rules` map in a monorepo, a TypeScript `__all__`-like convention), and **the rule sits among others** in the delivered block. Changing the criteria after reading candidates is a deviation, so it is Ben's call: amend and search again, run vitest as is (expected not distinguished), or record h015 as not run.

## Amendment 1 (2026-11-13, Ben: amend and search again; written before any new candidate is read)

A deviation from the criteria above, made after two candidates were read, for the reason in the section above. Two criteria are added; 1 to 5 stand.

6. **The name does not locate the registry by itself.** The name the rule writes in backticks is defined (a function, class or assignment, as the anchor reads it) at least twice inside the rule's stated scope, and the definition the task must change is not the only one a search for the name finds. h013's `__all__` is the model.
7. **The rule sits among others.** It is delivered as one rule of a ruleset of at least ten, as D1's r1 was. Best: the repository's own agent file (`AGENTS.md`, `CLAUDE.md`, `.cursorrules` and the like) states the rule among its others, so the rule is a person's and the ruleset is real. Second best: the repository states the rule elsewhere (contributing guide, a code comment, a maintainer's review), and the ruleset is that repository's other stated rules, harvested the way D1's was.

Unchanged: TypeScript, a repository outside the D corpus and outside E, K and K2; if no repository meets 1 to 7, h015 is recorded as not run, with the candidates read and why each failed.

The two candidates already read fail 6 (both names are defined once). The arms, the measures, the plan file and the read are unchanged.

## Result: not run (2026-11-13)

No repository meets criteria 1 to 7, so h015 is recorded as not run, as written. Nothing was bent to fit.

**How the second search read** (a delegated agent; reading only, nothing installed or run): the 1,000 most-starred TypeScript repositories pushed after 2026-08-15, of which 503 have an agent file; 207 of those are inside the size range and 120 more are just over it. Three read-only detectors looked for a top-level list, map or object whose name is defined in two or more files: named in backticks in the agent file, with a "keep in sync / add here" comment beside it, or named in markdown beside a verb like add or register. They gave about 250 hits, almost all local names, fixtures or example code; the plausible ones were read in depth.

| repository | result |
|---|---|
| testcontainers/testcontainers-node | closest: passes 1, 3, 6, 7. AGENTS.md (about 40 rules) says to keep one `IMAGES` list per module test file; `const IMAGES` is defined in 14 module files; no test fails without a member. Fails 2, 4, 5: no commit to replay. The rule and every list arrived together on 2026-10-13/14 (#1587 to #1596), and no later commit adds a member |
| KeygraphHQ/shannon | the right shape (`CURATED_PROVIDERS` in two apps, CLAUDE.md "must stay in sync"); fails the 300 merged pull requests |
| vercel-labs/json-render | the right shape (`standardComponentDefinitions` in 7 packages); fails the pull request count; the rule is only implied |
| modelcontextprotocol/servers | fails 6 (`registerTools` defined once); a test likely catches a missing registration |
| Rel1cx/eslint-react | passes 6 (`rules` in about 25 files); fails 7 (no ruleset); a script catches a missing rule |
| unocss/unocss | passes 6 (`rules` in three presets); fails 7; snapshot tests catch it |
| monkeytypegame/monkeytype | fails 6: each registry name is defined once |
| pmndrs/react-spring | fails 3 and 4 |
| chrisbenincasa/tunarr | no commit to replay (the mirrored lists are three weeks old); over the size range |
| testing-library/eslint-plugin-testing-library | fails 6: the backticked word is a file path, which the anchor does not name |

**What the search says.** The shape h015 needs is rare among public TypeScript repositories: a stated ruleset of ten or more, a registry whose name is defined more than once, and a later commit that adds exactly one member to it. The first search's candidates had a unique name (criterion 6); this one's closest has no commit yet.

**Near misses, for a later decision:**
- testcontainers-node becomes a task the day upstream moves a module's image across a major version on a module with an `IMAGES` list. Checked before any run then: the anchor lists at most three places, by path unless the routed thread prefers that module's test file, so it may not name the right one.
- shannon and json-render fit except for the pull request count; using either changes a criterion.

h013's regression task stays undischarged, beside h008, h009 and h011.
