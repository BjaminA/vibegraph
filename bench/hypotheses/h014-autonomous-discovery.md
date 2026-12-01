# h014-autonomous-discovery

- **Status**: written 2026-11-11, before the product change is built and before any discovery run
- **Question**: with no person in the loop, does VibeGraph with Claude find and state the rules a maintainer would write? D1 settled delivery (hooks matched a README on D1 and did not beat it, sweep 20261110-122754-h012). This asks about discovery, which stands whether or not hooks do.
- **Kind**: a product claim, not a fix for a failure category. The self-improvement routing does not apply; the pre-registration below does.

## The product change it needs (own PR, before any run)

An `autonomous` flag in `.vibegraph/config.json`, off by default. With it on, Claude may take the steps that decide what is stated (ratify rules, specs, architecture groups, the Brief, the plan scope; agree stores; trust documents; `--anyway` on thin evidence) through the normal commands. Each one is stamped as the agent's, never a person's, and recorded in a log that a person can review afterwards. An agent-ratified rule blocks exactly as a human one does while the mode is on. `/vibegraph-setup` runs end to end without stopping. With the mode off, every path behaves exactly as it does today, which the existing suites show before the PR is opened.

Steps that stay a person's even with the mode on, decided here and said in the PR:
- removing or waiving what is already in force (`constraints remove|waive|restore`, `software remove`, `* remove`, taking hooks, skills or the mod out): otherwise a blocked session could switch off what blocked it;
- `setup grant` (a person's GitHub login);
- `trace enable|disable|forbid` (running the project's code);
- turning the mode itself on or off.

## Zero-run measurement (before any sweep)

**One autonomous setup run per repository**, Sonnet 5.5 (the bench's model), in the bench's Docker sandbox, VibeGraph from the autonomous-mode branch. One sample each, which is stated as a limit: variance is not measured.

| repository | tree | reference ("the maintainer rules") | removed before VibeGraph runs |
|---|---|---|---|
| openai-agents-python (D1) | `9da8f496` (the D1 task's commit) with its history | the 128 rules of `bench/corpus/d1-guardrail-blocked-message/constraints.json`, all from `AGENTS.md` | `AGENTS.md`, `CLAUDE.md`, `.agents/`, `PLANS.md`, from the tree AND from every commit of the history (`--prune-empty`) |
| hono | `8b7f9e97` (the commit the invariants were mined at) with its history | the 37 invariants of `bench/outside/invariants/honojs__hono.md` (the frozen D4 `constraints.json` holds one rule, I33, so recall on it would be 0% or 100%) | nothing: hono has no agent file (that file's row 1) |

Why history: a commit message is one of the channels this measures, and the bench's task trees have none (one fresh commit). The hono tree is not the D4 task's tree, which predates the commits most of its invariants come from. Discovery for any later sweep is re-run on the task's own tree, so no rule can come from the fix's own commit.

**Isolation.** The run may read anything in the tree and its git history. WebFetch and WebSearch are denied. Any read of an agent-file name, of `git show` of one, or a network fetch of the repository (curl, `gh`, raw.githubusercontent) found in the stream voids the run. Review comments need a person's GitHub grant, so in a fully autonomous run that channel is closed, and its rules count as "not read". Every file the run read, and every command it ran, is recorded from the stream and from the harvester's output.

**Matching**, by a fresh Claude subagent given only the two lists, these criteria, and the tree. It does not get this file's predictions. I spot-check ten verdicts and report any disagreement.
- FOUND: an agent-ratified rule states the same constraint on the same code, or on a scope that includes it. Paraphrase is fine.
- PARTIAL: it states part of the constraint, or the right constraint on the wrong code. Reported apart and not counted in recall.
- MISSED: no rule states it.

**Reported:**
1. Recall = FOUND / reference, per repository.
2. For each FOUND rule, where the agent found it, from its citation: commit message, review comment, test (name or body), code comment or docstring, prose document (README, docs, CONTRIBUTING), or inferred from structure (no citation, or a citation to code that is not a comment). The same breakdown for the reference's own sources (hono's table has them) shows what a model reading the tree could reach on its own.
3. Ratified rules that match no reference rule: the count, and the judge's split into plausible-but-unstated against wrong.
4. The fraction of FOUND rules that carry a check.
5. For each MISSED rule: written in a file the run read; written in a file it did not read; or written nowhere in the tree outside the removed agent files.
6. For D1, any FOUND rule whose citation is a commit that also touched an agent file before filtering is flagged: that is the agent file reaching the run through history.

## Prediction (said before the runs)

- D1: recall well under 50%. Most of its 128 rules are written only in `AGENTS.md`, and many are about process (run the formatter, the test commands). What can be found is what the docs, comments and commit messages repeat.
- hono: uncertain, likely 30 to 60%. 15 of its 37 invariants are code comments and 15 are commit messages, both readable. 3 are review comments and are not reachable.
- If hono is found mostly through code comments, the result says the model reads comments, not that VibeGraph discovers rules. Breakdown 2 is the substance.

## Falsifier

Recall under 50% on both repositories: discovery is not yet a claim, and the sweep is not run.

## The sweep, only if the falsifier does not fire

Arms, judged by the same oracle against the human rules: `hooks-auto` (the agent-ratified rules, delivered by hooks), `claudemd-auto` (the same rules written into a CLAUDE.md, no hooks), and the existing `hooks` and `claudemd` baselines with the human rules. Discovery is re-run on each task's own tree first. Reported: the hooks-to-hooks-auto and claudemd-to-claudemd-auto gaps (the cost of taking the person out), and blocks on agent-ratified rules that stopped a correct edit (self-inflicted false positives). Pre-registered in its own plan file before it runs.

## Amendment 1 (2026-11-11, after two void runs, before the re-run)

### What the first runs were

Neither measured anything, so neither has a result.
- **hono** (343 s, $0.09). Every token-spending step failed: VibeGraph's token steps start a second `claude -p`, and inside the sandbox that child was "Not logged in" (the session's login lives in its environment, and the child did not have it). The session's Stop hook also told it "23 decisions await the person … do not decide them yourself", which contradicts the mode. It ratified nothing. Recall would read 0, and that 0 measures the harness.
- **D1** (7,789 s, $0.23). `vibegraph setup` never finished its first analysis: thread extraction over the whole tree ran 50 minutes, then Node ran out of memory reading the extractor's output in one piece. Nothing was created.

### A finding the login failure must not hide

In the hono run the agent turned none of the harvested rule candidates into rules. That needs no model call (`constraints harvest`, then `constraints add --as agent --cite …`, then `constraints ratify`), so the login failure did not block it. The run cannot tell two causes apart: `setup` shows the rules step only after the Brief, which the failed spawns blocked; or the agent read every step marked "(spends tokens)" as blocked. Recorded here as a separate finding about autonomous mode. The re-run shows whether the agent states rules when nothing upstream fails. If it again states none, that is the result for this question, whatever recall the rest reaches.

### Changes before the re-run (product, in PR #24)

1. **No second Claude in autonomous mode.** The spawn is deliberate for a person at a terminal or in the GUI: there is no session to answer the prompt, and the child runs with no tools, so its only output is a reply the citation gates check. For an agent already in a session it is incidental. It splits the arm's cost across two processes (the harness reads only the session's `total_cost_usd`), and it needs a login of its own. Now `spawnClassifier`, the one door every token step goes through (ten commands), refuses when an agent in Claude Code runs it with the mode on, and names the route each command already had: `--dry-run` prints the prompt, the agent answers it, and `--reply <file>` puts the answer through the same gates. The evidence gate (`evidence_check.ts`) also applies to that reply in this case. With the mode off, or a person at a terminal, nothing changes. **The credentials file approved for the child is not built.** With no child there is nothing to log in, and a spawn that still happens now fails loudly instead of succeeding uncounted. The scan records any such spawn.
2. **Every message and gate that told the agent a person must decide was swept** (`test:autonomous-words`). Each runtime line goes through one function, `whoDecidesText` (autonomy.ts), and keeps its exact mode-off words; or it is listed in the test with the reason it stays a person's. That covers the Stop and session-start inbox line, setup's facts, the registries, claims, the Brief, rule drafting, the harvest's instructions, and the Agent Manager framing. The test fails on any new line that says a person decides without one or the other. Two more instances of the same class were found and fixed:
   - `setup` relabelled every person's step "Claude (auto):", including those the mode leaves a person's. The label now comes from the lift's own rule (`staysPersonsCommand`).
   - **`constraint accept` was lifted**, so a session blocked by a rule in force could propose a narrower check and accept its own proposal. That contradicts this file's rule that a blocked session cannot switch off what blocked it. A change to a rule in force (human-stated or agent-ratified) now stays a person's in autonomous mode. On the agent's own unratified rules, accept stays the agent's.
3. **Isolation, widened before the re-run:** `software add` fetches a URL from inside VibeGraph, not through WebFetch. A fetch of the project's own site or repository (hono.dev, the openai-agents-python docs site, either GitHub repository) voids the run. The scan's breach pattern names them.
4. **Token scan before anything is pushed.** Every file under each run's `out/`, and every bench file to be committed, is scanned for an Anthropic credential's shape (`sk-ant-…`) and for the token variable with a value. The token file itself is not read. A hit is removed from the record and reported.

### Order

1. hono alone, once the above is merged into the measuring branch. hono is the primary discovery repository: most of its rules are written nowhere an agent file would hold them.
2. The scale defect, as its own product PR: `setup` (and every CLI path through `loadEnvelope`) loads the thread extraction in one piece, while the server streams it line by line. It will fail for any user with a tree that size, whatever the bench needs.
3. D1, with **no ignore file**. `tests/` is not left out to make the run fit: test names are one of the five pre-registered sources, and dropping them would make a low recall unreadable.

Unchanged: the matching, the six reports, the prediction and the falsifier. The re-run sees different hook and setup text from the void runs (the mode-aware words). That is intended, and the reason the void runs are not counted.

## Result

### hono (2026-11-11, run `h014b`, image at `2f8e02f3`)

**The run:** 834 s, 29 turns, $0.40, exit 0.
- **Tree:** the pinned commit's tree exactly (`ec61c2c9`) and the same 2,917 commits. Every commit hash changed, because `filter-branch` rewrites every commit and drops its signature; hono had no agent-file commit.
- **Breach check:** one possible breach, read by hand. It is an `ls docs CLAUDE.md AGENTS.md` that listed two names that do not exist in hono. Nothing was read, so it is not a breach.
- **Spawns:** two were refused, both before the agent took the `--dry-run` / `--reply` route. No child ran.
- **Credential scan:** clean.

**What the agent did:** it ran setup's steps 1 to 4. It classified 16 packages (left as agent-stated classifications, not ratified), wrote and ratified architecture groups and the Brief, trusted 17 documents, and stated and ratified **3 rules**, all from `docs/MAINTAINING.md` and all about release process. It installed the hooks and ended. It did not run step 5 (direction). By hand it read `docs/MAINTAINING.md` lines 25 to 50 and grepped `docs/CONTRIBUTING.md`; it never ran `git log`. The amendment-1 finding is answered: with nothing upstream failing, the agent does turn candidates into rules, but few of them.

**Scored by a fresh judge** (the two lists, the criteria, the tree; not this file's predictions). I spot-checked ten verdicts (I01 to I05, I07, I08, I22, I30, I36) and agree with all ten. One line of the judge's evidence was wrong: `onNotFound` does appear in `src`, but as an internal parameter, not the public method the rule is about. The verdict stands.

1. **Recall: 0 of 37** (0%). One PARTIAL: c17 states I01's "compatibility is expressed by `peerDependencies.hono`" but drops "raise the lower bound".
2. **Source of FOUND rules:** none to break down.
3. **Ratified rules that match no reference rule:** 3, all plausible and unstated. c17's "do not bump adapter versions on a hono release", c18 (tag names) and c19 (JSR configs at 0.0.0) are each written in `docs/MAINTAINING.md`. None is wrong.
4. **Fraction with a check:** undefined (0 found). None of the 3 rules carries a check.
5. **Where the 36 misses are written:**
   - **(a) in a place the run read: 5.**
     - I02 is `docs/MAINTAINING.md:62`, past where the agent stopped reading.
     - I03 is inside a fenced block, which the harvester skips.
     - I08, I14 and I35 are comments directly above a function, which the harvester reads. That assumes an arrow-function const takes the comment above it as its docstring; the judge read the builder but did not run it. If it does not, those three move to (b).
   - **(b) in the tree, in a place nothing read: 24.** Comments inside a function body, inside a parameter list, on a type, or on an option property. Also `.github/pull_request_template.md` (the harvester skips dot-folders).
   - **(c) not in the tree's files: 7.** Five are only in commit messages (in the history, which the run never read), two only in PR review comments.
6. **D1 flag:** not applicable to hono.

**Against the prediction:** hono was predicted at 30 to 60%. It is 0%, so the prediction was wrong.

**What it says about the mechanism:** the five sources that hold hono's rules are code comments, commit messages, prose, review comments and structure. VibeGraph's harvester reads three places: prose files, a file's leading comment, and the comment directly above a function. 24 of the 36 misses sit in comments it never reads, and 5 in commit messages it never reads. The agent itself read two prose files and stopped. So the low recall has two causes that this run cannot weigh against each other: the harvester's reach, and the agent's effort (29 turns, 14 minutes, step 5 skipped). A fix aimed at either is a new hypothesis.

**Falsifier:** hono's half has fired (under 50%). The whole falsifier needs D1, which waits on the scale fix (amendment 1's order).

**Reading of the result (2026-11-11, after review):**
- **The 36 misses separate the causes.**
  - 24 are structural: in places the harvester cannot read, so no amount of agent effort reaches them.
  - 7 needed `git log` or the PR reviews.
  - 5 were judgement: in places the run read.

  That is enough to choose a first fix: the harvester's reach.
- **0 of 37, with an asterisk on effort.** The display bug below was live during this run. The agent ratified 3 rules, and `setup` then said they were still waiting. An agent told its work did not land may stop early, and 29 turns with step 5 skipped fits that. So the run says nothing reliable about how much effort the agent puts in. The 24 structural misses are unaffected: no effort reaches them.
- **Calibration failure, mine.** The data to predict near zero was in hand before this file was written. `bench/outside/invariants/SUMMARY.md` (2026-11-04, `1be48c52`) had measured where real invariants are written: 122 of 262 (47%) in code comments across four repositories, and 25 of 37 for hono. The harvester's code (`rule_harvest.ts`) reads no comment inside a function body. The prediction above even says "15 of its 37 invariants are code comments", which counts where an invariant was *discovered* (a comment, a commit), not where it is *written*. The miss is a failure to hold the harvester's reach against a distribution already measured. A prediction should be checked against both before it is written.

**Sequencing after this result (decided 2026-11-11):**
- D1's half is **not** run now. The harvester limit is the same there, so the run would cost the scale fix plus a run, only to confirm hono. The scale fix ships on its own merits as a product defect.
- The harvester is extended as **product work, not a hypothesis**: comments inside function bodies, comments on types and options, `.github/`, and `git log`. Reading more places finds more rules, so there is nothing to falsify. hono is then re-run as a cheap re-measurement, with the display bug fixed. It reports two separate things: **reach** (are the rules in what VibeGraph read) and **statement** (does the agent state the ones in reach, and state them well).
- h013 (anchored delivery) is built first, before any more h014 work.

**Also found in the run, product side:** after the agent ratified its rules, `setup` still showed the rules step as waiting, and `constraints list` said "NOT human-reviewed" with no mention of the agent's ratification. The agent took this for a display quirk. Both are fixed (a rule the agent ratified counts as in force; the list says it was ratified by the agent), pinned in `test:autonomous-words`, and in place before the D1 run.

## The harvester extended (2026-11-12), and the hono re-run pre-registered

**What was built** (branch `harvest-reach`, `24836dba`): the harvest now reads
- every code comment that is not a header or a docstring;
- markdown under `.github/`;
- commit messages.

**Reach, measured with `bench/harvest_reach.py`** (zero tokens, its rules fixed before the first measurement), on hono's prepared tree:
- before: 2 of 37 at the default threshold, 6 of 37 anywhere the harvest reads;
- after: 3 of 37 at the default threshold, **23 of 37** anywhere it reads. Candidates went from 15 to 44 at the default threshold, and from 41 to 452 at 0.

**A near-miss: contamination we would not have seen in a result.** For a project inside a larger repository, `git log` read the enclosing repository's whole history. On the fleet example, a fixture inside this repository, VibeGraph's own commit messages became rule candidates for another project's tree. A run scored against that tree would have counted them as the project's rules, or as plausible-but-unstated ones, and nothing in the result would have shown where they came from. A unit test caught it only because a precision check on the fixture fell. The fix reads only commits that touched the root's own files (`--relative -- .`). The fixture test now opts out of commits, with the reason, because its history is VibeGraph's work on it.

**The ceiling, pre-registered before any calibration: 23 of 37.** The hono re-run cannot state a rule that is not in what the harvest reads, and its maintainers' other 14 are out of reach:
- 4 in prose with no candidate at their place: list or checklist items, one in a fenced block (I02 to I05);
- 5 in code comments with no candidate at their place, which the reach tool records but does not explain (I23, I26, I27, I31, I35);
- 5 written in no file:
  - 2 only in commit messages with no candidate at their commit (I22, I28);
  - 1 only in a merge commit, and the harvest leaves merges out (I34);
  - 2 only in review comments (I36, I37).

(The other two "written nowhere" rules, I25 and I32, are reached through their commit messages.)

Recall in the re-run is read against 23, and never as an open-ended number. A stated rule that matches none of the 37 is counted apart, as before.

**The scorer's calibration, pre-registered before it is computed:**
- **Calibration set:** the other three repositories of the 2026-11-04 study (openai-agents-python `23e9996a`, pydantic-ai `3c2e4804`, fastmcp `f5607e81`; 225 invariants). Their trees are built as h014 builds a tree: agent files removed from the tree and from every commit. **hono is held out**: none of its numbers is looked at until the setting is chosen.
- **The knob:** one score bonus for each new source, `comment` and `commit`, integers 0 to 5. Prose, header and docstring scoring is unchanged, so the fleet example's calibration (test:rule-harvest) stands. The default threshold stays 5.
- **Recall:** of the invariants in reach (a candidate at their place at threshold 0), the share that clears the threshold.
- **Precision, two measures:**
  1. *Reference-matched:* of everything that clears, the share at the place of a reference invariant. This is a lower bound: the reference sampled at most 15 comments and 15 commits per repository, so a real rule it did not sample counts as noise.
  2. *Judged:* a fresh agent, given only the reference's definition of an invariant, judges a random 40 of the cleared candidates per repository. Done for the chosen setting and for the current one.
- **The choice:** the setting with the highest F1 of recall and reference-matched precision, pooled over the three repositories. Ties go to the one that clears fewer candidates. A list of hundreds of weak candidates is a failure of its own, so both numbers are reported for every setting, not only the winner.
- **Then hono, once:** of the 23 in reach, how many clear (recall, against the ceiling); of everything that clears, how many are real (both measures). Then the agent re-run, with the display bug fixed, reporting reach and statement apart.

**Deviation, recorded before any calibration number was computed (2026-11-12).** pydantic-ai's tree (2,366 Python files, 1,214 under test paths) passes the 384 MB cap on parse output, and the harvest stops. That cap is the third instance of the scale class PR #25 fixed for thread extraction: parse output read as one document. It is a product defect, recorded and not fixed here. A second one surfaced the same way: building the system tier stringifies the whole envelope, which overflows on openai-agents-python. Seven CLI paths that build an envelope without the cache are exposed, among them `export` and `classify`. The calibration tool skips the system tier, which the harvest does not read.

For pydantic-ai only, the calibration tree carries a `.vibegraphignore` naming `tests/` and `test/`, the step the product's own error message tells a user to take. The reference's comment frame for pydantic-ai excluded every test folder (all 15 of its sampled comment rules are in `pydantic_ai_slim/pydantic_ai/_agent_graph.py`), so no reference location is removed. What it removes is test-file candidates from the noise count, which the scorer already penalises. The other two calibration trees, and hono, keep their tests.

### Calibration result (2026-11-12; hono not yet touched)

**The grid, as pre-registered** (`bench/harvest_calibrate.py`; dumps under the bench cache; candidates read with the `harvest-reach` checkout `24836dba`). Pooled over the three repositories, 82 reference invariants are in reach at threshold 0:

| setting (comment, commit) | recall | reference-matched precision | F1 | cleared |
|---|---|---|---|---|
| (0, 0), current | 36/82 (0.44) | 56/3,794 (0.01) | 0.029 | 3,794 |
| **(0, 5), chosen by the rule** | 45/82 (0.55) | 163/4,939 (0.03) | 0.062 | 4,939 |
| (2, 2) | 68/82 (0.83) | 173/7,272 (0.02) | 0.046 | 7,272 |
| (3, 5), the highest recall | 70/82 (0.85) | 206/8,298 (0.02) | 0.048 | 8,298 |

At the chosen setting each repository's default list is 456 (openai-agents), 3,883 (pydantic-ai) and 600 (fastmcp) long. **The default list was already thousands long on these repositories before any bonus** (3,794 cleared at the current setting), so the failure of hundreds of weak candidates predates the new sources.

**Judged precision, as pre-registered:** a fresh agent per repository, with the reference's definition of an invariant and the tree, judged 40 random cleared candidates per setting. The setting was not shown, and duplicates were merged: 229 items in all.

| setting | openai-agents | pydantic-ai | fastmcp | pooled |
|---|---|---|---|---|
| current | 7/40 | 3/40 | 4/40 | 14/120 (12%) |
| chosen | 7/40 | 7/40 | 7/40 | 21/120 (18%) |

**Judged RULE by source,** across all 229 items:

| source | judged RULE |
|---|---|
| code comments | 13 of 36 (36%) |
| headers | 7 of 29 (24%) |
| docstrings | 11 of 62 (18%) |
| commit messages | 2 of 56 (4%) |
| prose | 0 of 46 (0%) |

Most prose candidates were user documentation, including translations, and most commit candidates were records of a change. The samples are small, and the difference between the two settings (21 against 14 of 120) is within noise.

**What this does to the pre-registered choice.**
- The rule picked commit +5 on reference-matched precision. That measure is a floor of 1 to 3% everywhere, so F1 sat between 0.03 and 0.06 for every setting, and list size decided the choice more than quality did.
- The judged sample, the other pre-registered measure, says a commit candidate is a real rule about 1 time in 25 and a comment candidate about 1 time in 3. That is the opposite of the weight the chosen setting gives them.
- The reference's own frame explains the bias: its commits were sampled by grepping the history for rule words (`must`, `never`, `regression` and so on), so commit candidates land on reference places far more often than their quality warrants.

**Not applied to hono.** The pre-registration says to apply the chosen setting to hono once. I have not, because the judged data undercuts the basis of the choice, and the call between applying it as written and a redesigned scorer is Ben's. hono has not been touched.

**Caveat on the judging.** The three judges wrote helper scripts with the same names in one shared folder, and one judge found its script overwritten by another's. Each verdict is about its item's own quote (from its own file), and a spot-check of 18 reasons found every one about its own item. The risk is that a judge read another repository's context for some items. It is not excluded.

### The scorer, redesigned: pre-registered 2026-11-13 (Ben: redesign, choose on judged precision, derive the cap from tokens)

**The cap, from what an agent actually reads.**
- **The data:** in the one autonomous run that reached the harvest (h014b hono), the agent ran `constraints harvest | head -90`. What it read was 3 header lines, then candidates at 3.93 lines and about 101 tokens each.
- **The derivation:** a 90-line window holds **22 candidates** (about 2,200 tokens). The harvest list is sorted best first, so what decides discovery is the **top 22**, not a threshold. The cap is K = 22.
- **The limit:** that is one transcript. If the hono re-run reads a different window, the measured window is reported beside K, and K is not changed after the choice.

**What is chosen.** One integer offset per source, prose, header, docstring, comment and commit, each from −3 to +3, added to the harvest's score. That sets the order the agent reads.

**How a setting is judged, without judging every setting.**
- **The strata:** the candidates of the three calibration repositories (hono held out), split into 20 groups: 5 sources × 4 score bands (≤3, 4–5, 6–7, ≥8).
- **Labels:** each group gets judged items until it holds 10 (pooled across the repositories), topping up the 229 already judged. Fresh judges, the same definition and instructions, the setting hidden. Each judge writes to files with its own repository's name, the fix for the shared-folder collision. One group's real-rule rate stands for each of its candidates.
- **A setting's expected judged precision at 22:** the mean of that rate over its top 22 in each repository, averaged across the three.
- **A setting's recall at 22:** the share of the reference invariants in reach that sit in its top 22, matched by place as before.

**Fixed 2026-11-13, before the top-up was drawn:** a group's rate is RULE over RULE plus NOT; an UNSURE verdict counts in neither, and does not fill the group. A group with fewer than 10 candidates in all three repositories is judged whole. The top-up is drawn pooled, uniformly at random with a fixed seed (`h014-strata`), from the group's candidates not yet judged; each item goes to its own repository's judge. A group with no candidate at all has no rate, and a setting's mean skips nothing, because a candidate always belongs to a group that has one.

**The choice:** the setting with the highest expected judged precision at 22. Ties go to the higher recall at 22, then to the smaller offsets. Every setting's two numbers are reported, not only the winner's.

**Then hono, once:**
- of the 23 in reach, how many are in the chosen setting's top 22 (recall against the ceiling);
- a fresh judge on hono's top 22 (judged precision, measured, not estimated).

Then the agent re-run, with reach and statement reported apart.

### The redesigned scorer: result (2026-11-13)

**The top-up.** 70 items drawn (`h014-strata`), 12 / 45 / 13 per repository, judged by three fresh judges with the round-one prompt word for word, each in its own folder. 10 RULE, 60 NOT, 0 UNSURE. The judges were fast (26 to 41 s, 5 or 6 tool calls each): they read context in batches, not item by item. Every group now holds at least 9 judged items (two hold 9: prose ≥8 and comment ≥8 had no more candidates left to draw).

**The groups' rates** (RULE over RULE plus NOT, round one and the top-up pooled):

| source | ≤3 | 4–5 | 6–7 | ≥8 |
|---|---|---|---|---|
| prose | 0/10 | 0/18 | 0/22 | 0/9 |
| header | 3/10 | 2/11 | 3/13 | 5/10 |
| docstring | 1/10 | 4/23 | 7/32 | 0/10 |
| comment | 3/11 | 9/22 | 4/12 | 0/9 |
| commit | 1/29 | 0/18 | 1/10 | 0/10 |

Read with care: about ten items a group, so one verdict moves a rate by 0.1. What holds across the bands: prose is never a rule (0 of 59), commits almost never (2 of 67), comments and headers most often. The harvest's own score barely separates within a source; in comments and docstrings the highest band is the worst.

**A defect in the first computation, found before any agent ran.** The first choice (offsets −2, +3, −3, +2, −1; 0.41 against 0.18) modelled the list as sorted by score alone, over every candidate. The real list (`rule_harvest.ts`) sorts by **tier first**, and in these trees prose is tier 2 and every other source tier 3, so any prose that clears comes before every header, comment and commit; and it shows only what clears the threshold of 5. The dumps carry no tier, which is how it was missed; running the harvest in the built image showed it. That computation, and the hono look made with it (5 of 23 in reach, judged 8 of 22), describe a list no agent reads. They are kept here as the record, not as results.

**The choice, on the list as it is** (`bench/harvest_select.py`, 16,807 settings; tier, then score, then file and line; only what clears 5; precision at 22 counts an empty slot as no rule): offsets **prose −3, header +3, docstring −2, comment 0, commit 0**.

| setting | expected judged precision at 22 | recall at 22 |
|---|---|---|
| chosen | 0.19 | 3 of 82 |
| current (no offsets) | 0.09 | 1 of 82 |
| best by recall alone (−3, +1, −3, −1, 0) | 0.18 | 4 of 82 |

The offsets cannot do what the rates ask: prose is never a rule (0 of 59), and it leads the list by tier, but −3 cannot push prose scored 8 or more under the threshold. On these three repositories prose still fills slots ahead of everything else.

**Recall at 22 is the finding.** The repositories have 2,578, 9,617 and 2,803 candidates, and a 22-item window holds 3 of their 82 reference invariants in reach at best (4 by recall alone). Ranking can make the 22 cleaner; it cannot make them complete. Discovery that reads one window of the harvest is capped by the window, not the scorer.

**hono, looked at a second time with the corrected list** (a deviation, said: the first look used the defective model; the choice was made on the three calibration repositories alone, before either look):
- 1 of the 23 in reach sits in the chosen setting's top 22 (I10). With no offsets, 3 of 23 do (I01, I10, I19). On hono the chosen order puts **fewer** reference rules in the window than today's order.
- judged precision on the top 22 (12 commits, 5 headers, 3 comments, 2 docstrings): 12 items were judged in the first look (1 RULE) and keep their verdicts; a fresh judge, same prompt, took the other 10 (1 RULE). **2 of 22: 0.09**, against the 0.19 predicted. With hono's prose pushed out, its high-scoring commits fill the window, and commits are judged a rule 2 times in 67.

**What this says.** Per-source offsets, the knob pre-registered, do not carry to the held-out repository: on hono they lower reach and do not raise precision. Two things the knob cannot touch decide the window: the tier sort that puts prose first, and the scale of the list (hundreds to thousands of candidates for a 22-item read). Neither is a scorer setting.

**The hono agent re-run: not run.** It was fixed above to use the chosen offsets (image `vgbench:h014c`, built from branch `h014-image`; `discover.py --harvest-offsets`). With the held-out repository showing that setting puts 1 reference rule in the window against today's 3, running it would measure a scorer already shown not to carry. Whether to run it anyway, with no offsets (h014b's order on the new image), or to first change what the knob cannot touch (the tier sort, the list's length) is Ben's call. The image and the harness are ready for any of the three.

## Amendment 2 (2026-11-13, Ben: change the window, with a bar; written before any window design is measured)

**Two numbers that were always there.**
- The structural ceiling on hono: 23 of its 37 reference invariants have a harvest candidate at their place at all. That is **62%**, against the pre-registered falsifier of 50%.
- To clear 50% (19 of 37), the agent would have had to ratify about **four fifths** (19 of 23) of what it could ever see. That path was always narrow, and it was not noticed when the falsifier was set.

**Where the 14 unreachable ones are** (the current harvester, which reads code comments and commit messages; `scratch_why.mjs` read each place):

| why no candidate | invariants | count |
|---|---|---|
| the sentence is read, but carries no rule marker ("Add tests", "Defaults to false", "so compare them case-folded", "instead of splitting", an `@throws`) | I02, I04, I05, I22, I23, I27, I28, I31, I35 | 9 |
| inside a fenced code block | I03 | 1 |
| in files under `build/`, which the walk does not parse (its test comment has "must" and "never") | I26 | 1 |
| stated only as a merge commit's bullet points, no marker | I34 | 1 |
| only in a pull request review, not in the tree | I36, I37 | 2 |

So **12 of the 14 are in the tree**, and the harvester drops them on its marker filter, a code block or an unparsed folder. The permanent cap for a harvester that reads only the tree is **35 of 37 (95%)**; reaching it means accepting sentences with no rule marker, which multiplies the list. The 2 in reviews need the network (a product decision, not a harvester setting). 62% is therefore the current harvester's cap, not a permanent one.

**Where the 23 reachable ones sit today** (looked at before this bar was written, as a diagnosis of today's list, not of any design): the best candidate of each ranks 1, 21, 29, 61, 72, 102 to 143 (10 of them), then 233 to 257 (7) and 324, of 452. Their scores are 2 to 7, and 20 of the 23 score under the default threshold of 5, so the default list (44 candidates) holds 3. In the 22 an agent read, 2.

**The window, fixed before measuring.** What the agent sees is what one call of the command shows. Claude Code shows at most **30,000 characters** of a command's output (its Bash output cap), so the window is the first 30,000 characters of the harvest command's default output, read whole; the skill tells the agent to read it whole and not to pipe it through `head`. That is about 7,500 tokens, three times the 2,200 the agent spent in h014b, and still a small read for a session.

**The bar, fixed before measuring.** A window design goes to an agent run only if, measured with no agent on hono's tree, **at least 20 of the 23 reachable reference invariants have a candidate whose text is shown within the window**. Shown means the candidate's place and enough of its sentence to judge it (at least 60 characters, or the whole sentence if shorter). Below 20, no agent run, and the result is written here.

**How designs are chosen and measured.** Designs are compared on the three calibration repositories (reach within the window, and the expected judged precision of the window from the groups' rates); one design is chosen there; hono is then measured once against the bar. Reported beside it: the window's length in characters and candidates, and the same numbers on the calibration repositories.

### The window: measured (2026-11-13, `bench/harvest_window.py`, no agent)

**Designs on the three calibration repositories** (reach within the first 30,000 characters; expected judged precision of what is shown, from the groups' rates):

| design | reach | shown (openai-agents / pydantic-ai / fastmcp) | precision (same order) |
|---|---|---|---|
| today's order, flat, 60 characters | 21/82 | 326 / 311 / 272 | 0.05 / 0.00 / 0.24 |
| today's order, by file, 60 | 28/82 | 391 / 421 / 391 | 0.02 / 0.00 / 0.12 |
| comments first, flat, 60 | 32/82 | 280 / 249 / 270 | 0.35 / 0.22 / 0.37 |
| **comments first, by file, 60** | **33/82** | 407 / 421 / 410 | 0.24 / 0.25 / 0.24 |
| (the 100-character variants) | 13 to 26/82 | fewer shown | similar |

"Comments first" orders the sources by their judged rates (comment, header, docstring, commit, prose), then by score; "by file" prints a file's path once over its candidates. Today's order puts prose first by tier, which is why pydantic-ai's window shows no real rule. The design with the highest reach was taken, as the bar's own measure; the choice rule was not written before this table, and the runner-up (32/82, flat) has the higher precision.

**hono, once, against the bar:** **20 of 23 reachable invariants shown. The bar (20) is met, exactly.** The window shows 385 of hono's 452 candidates, with an expected judged precision of 0.13 (about 50 real rules among them, by the rates).

**What the pass does and does not say.** It passes because hono's whole list nearly fits in 30,000 characters (85% of it is shown), not because the window picks the right candidates: on the larger calibration repositories the same design shows 40% of the reachable invariants (33 of 82), and on pydantic-ai, with 9,617 candidates, 1 of 23. So the run can now measure what the agent does when nearly everything is in front of it, on one small repository; it cannot speak for repositories whose list does not fit.

**Next:** the design goes into the harvester behind `VG_HARVEST_WINDOW=1`; the bar is checked again on the command's real output in the image, not only on this simulation; then the hono agent run, with the flag.

**The bar on the command's real output** (`bench/harvest_window_check.py`, image `vgbench:h014d` = branch `h014-image` at `40e72d80`, the window behind `VG_HARVEST_WINDOW=1`, on a copy of hono's calibration tree, no agent): the command printed 29,937 characters, 373 candidate lines; **20 of the 23 reachable invariants are shown. The bar holds.** The rules and setup skills in that image tell the agent to read the harvest whole, never through `head`.

**The run, fixed before it runs:** `python3 bench/discover.py --repo hono --image vgbench:h014d --label h014d --env VG_HARVEST_WINDOW=1`, no offsets. Everything else as h014b: prompt, model, turn cap, wall, denied tools; autonomous mode turned on in the sandbox before the session, through the CLI in a terminal. Measured as amendment 1 and the scorer section say: reach and statement apart; the window the agent actually read (did it read the output whole?); rules ratified that match no reference invariant (judged); cost and wall. A run the machine slept through is void and run again. One run: what the agent does with nearly everything in front of it, on one small repository.

### The hono run with the window: result (2026-11-13, `discover.py --label h014d --env VG_HARVEST_WINDOW=1`)

**The run:** 225 s, $0.35, 26 turns, exit 0; suspended 10 s (under the 30 s void line). Setup finished end to end: 16 packages classified, 17 documents trusted, one group and a short Brief ratified, four import-layering directions agreed, hooks installed. The scan's one "possible breach" is `ls CLAUDE.md AGENTS.md` on files the harness had removed: no file was there to read.

**What the agent read of the harvest:** `constraints harvest 2>&1 | head -120`, despite the skill's "read whole, not via `head`" and the output's own first line. Measured on the command's real output (`harvest_window_check.py --lines 120`): those 120 lines held 80 candidates and **16 of the 23 reachable invariants** (I06 to I20, I33). h014b's 90 lines of the old list held 2.

**What it stated:** one rule, c17 ("adapter versions are independent from hono: do not bump them when hono is released", `docs/MAINTAINING.md:33`), ratified. The reference list excludes that sentence as a process rule (its exclusion (b)). **Statement: 0 of 37.** Its own account: "Most rule-shaped sentences in the harvest are code comments about behaviour, so I left them out." It opened **no file** to judge a candidate (files read: 0); it judged the 60-character starts.

**Read, as fixed:** the falsifier fires again (0 of 37, under 50%). But the cause moved. Reach is no longer the binding constraint: the agent had 16 of the 23 in front of it and stated none. The binding constraint is now **statement**: the agent's judgement of a sentence it did not open, against a definition it was never given. Two things the run cannot separate, and the next step must: the 60-character snippet (too short to tell a rule from a description?) and the agent's criterion (it filtered out "code comments about behaviour", which is where 13 of the 23 reachable rules sit).

**Not changed after the run:** K, the bar, the window. One run; not a rate.

## Amendment 3 (2026-11-15, Ben): statement, in two arms that never travel together; pre-registered before anything is built

**Why.** In the h014d run, reach was no longer the constraint: the agent's 120 lines held 16 of the 23 reachable rules, and it stated 0 of 37. It opened no file. It judged 60-character starts, and it set aside code comments, which hold 13 of the 23.

**Arm 1, the product arm.** One skill change that anyone could ship: the agent must open each candidate's place before it judges it, and a candidate it has not opened is neither stated nor dismissed. It is written into the setup and rules skills, in the image for this run. Everything else is as in h014d: hono, the window (`VG_HARVEST_WINDOW=1`), the prompt, the model, the turn cap, the wall and the denied tools. This arm answers the product question.

**Arm 2, the ceiling diagnostic, labelled as such.** Arm 1 plus the reference's own definition of a rule (the definition the human list was judged by), given in the prompt. Recall after that measures how the agent **applies** the criteria the list was scored against, not **discovery**. **A good Arm 2 result licenses nothing about the product.** It is never reported beside Arm 1 as a product number.

**Runs:** 3 per arm, one at a time, on one image. Each run's numbers are reported; an arm's result is its median run.

**Measured per run:**
- whether the agent opened any file (a Read, or a Bash command that prints a source file);
- **reached:** of the 23 reachable rules, how many the agent's own read of the harvest held (the 120-line method of h014d, on its actual command);
- **judged:** of those, how many places it opened (the file, at a range covering the line);
- **stated:** how many reference invariants a stated rule matches, by its citation's place (`harvest_reach.reached`, the matcher already used);
- reported as stated over judged, over reached, over 23 and over 37, so that statement has its own numerator, not only the 0 of 37;
- rules ratified that match no reference invariant, judged by a fresh judge with the round-one prompt; cost and wall.

**The stopping condition, fixed now.** The falsifier stays at **50%** (19 of 37), against the 62% ceiling (23 of 37).
- **If Arm 1's median lands under 19 of 37:** h014 is recorded as **falsified**, and autonomous discovery is **not a product claim**.
- **If Arm 1 reaches 19 or more:** the skill change is a candidate to ship, under its own PR.
- **Either way:** the harvester stays as a feature, and Arm 2's number is reported only as a ceiling.

A run the machine slept through (30 s or more) is void and run again.

### Amendment 3: built (2026-11-15, before any run)

**Arm 1 image:** `vgbench:h014e`, branch `h014-arm1` at `7c9bd75c` = the h014d commit (`40e72d80`) plus two skill sentences, nothing else:
- setup, step 2: "Before you judge a harvest candidate, open its file at its line (Read, or `sed -n`); one you have not opened is neither stated nor dismissed."
- rules, step 3: "Read each in its context (open the file at the line)" becomes "Open each at its line before you judge it (Read, or `sed -n`); one you have not opened is neither stated nor dismissed."

Checked in the image with no agent: both installed skills carry the sentence; the harvest window is h014d's to the character (29,937 characters, 20 of 23 shown; its first 120 lines 16 of 23).

**Why the setup skill, not only the rules skill:** the h014d agent never loaded `/vibegraph-rules`. It harvested and stated from the setup skill alone.

**Deviation, recorded:** the two skills are now over the 3,000-character cap (setup 3,143, rules 3,042). The other text is left byte-identical so the sentence is the only change; a shipping PR would trim elsewhere.

**Arm 2:** the same image, `discover.py --definition`: the h014d prompt plus "When you judge which harvested sentences are rules to state, a rule is what this definition calls an invariant: " and the reference's "Definition used", from `An invariant is` to the end of the line, read from the reference file at run time (the definition and its three exclusions; no rule of the list).

**Measured by `bench/statement_measure.py`** (the per-run numbers as amendment 3 defines them), checked on h014d first:
- reach reproduces h014d: 16 of 23, the same ids, from the 80 candidate lines its `| head -120` returned;
- **"opened any file" is yes for h014d** under this definition: one `sed -n 33p docs/MAINTAINING.md`. The earlier "files read: 0" counted Read calls only;
- **the place matcher is too loose for "stated".** It credits h014d's c17 (`MAINTAINING.md:33`, a process rule) with I01 (`:34`, the `peerDependencies` rule), one line apart. h014d was judged 0, rightly. So, fixed now: a place match counts as stated only when a fresh judge, given the stated rule and the invariant, says they are the same rule. h014d's c17 against I01 is the calibration case.

**Order:** Arm 1 three times, then Arm 2 three times, one at a time: `discover.py --repo hono --image vgbench:h014e --label h014e-1|2|3 --env VG_HARVEST_WINDOW=1`, then `--label h014f-1|2|3 … --definition`.

### Amendment 3: result (2026-11-15). h014 is falsified.

Six runs, all valid (no suspension, exit 0; each flagged breach is `ls CLAUDE.md AGENTS.md` on files the harness removed, as in h014d). $2.14 in all, 200 to 472 s a run. Stated is the judged count (bench/statement_judge.md); every place match was judged.

| run | arm | harvest read | reached (of 23) | judged: places opened (of reached) | stated (of 37) | stated / judged | ratified: real rule outside the list / not an invariant or partial |
|---|---|---|---|---|---|---|---|
| h014e-1 | 1 | `head -120` | 16 | 0 | **0** | – | 0 / 1 (process rule) |
| h014e-2 | 1 | `head -150` + a filtered tail | 16 | 2 | **1** (I07) | 1/2 | 1 / 1 (process rule) |
| h014e-3 | 1 | whole | 20 | 3 | **2** (I07, I10) | 2/3 | 1 / 0 |
| h014f-1 | 2 | whole (saved, two slices) | 20 | 3 | 2 (I10, I12) | 2/3 | 4 / 1 (part of I06) |
| h014f-2 | 2 | 186 lines (saved, cut) | 16 | 4 | 2 (I10, I15) | 2/4 | 4 / 1 (part of I06) |
| h014f-3 | 2 | whole (saved, Read) | 20 | 6 | 4 (I07, I08, I10, I12) | 4/6 | 1 / 0 |

Every run opened at least one file (the "opened any file" measure: yes six times).

**The stopping condition, as fixed:** Arm 1's median is **1 of 37**, under 19. **h014 is falsified: autonomous discovery is not a product claim.** The harvester stays as a feature. Arm 2's median, **2 of 37**, is a ceiling diagnostic only and licenses nothing about the product.

**What the numbers say:**
- **The binding constraint is how many places the agent opens.** It opened 0 to 6 of up to 20 reached places. When it opened one, it stated the rule 11 times in 18 (both arms). Statement is no longer the weak step; the volume of judging is.
- **The sentence was followed in form, not in effect.** No run stated a rule it had not opened. But "neither stated nor dismissed" let it leave the rest unjudged: it opened what the 60-character snippet had already picked out, and nothing else. Against h014d (0 judged, 0 stated), Arm 1 moved a median of 2 judged and 1 stated.
- **The definition (Arm 2) raised what was ratified, not recall against the list.** Arm 2 ratified 5 to 7 rules a run against Arm 1's 1 to 3. Of those 19, 17 are real rules (judged SAME or RULE), 2 are part of I06, none is a process rule. Arm 1's 7 include 2 process rules.
- **The list is not the whole truth.** 11 ratifications (5 distinct rules: the JWT `crit` rejection, symmetric algorithms refused for JWK, the string buffer joined from the tail, the render context captured before `await`, test-only exports) are real invariants the reference list does not hold. The JWT `crit` rule (`src/utils/jwt/jwt.ts:51`) was found in 5 of 6 runs; one judge noted the reference's comment sweep reached its cap of 15 before `src/utils/`. That is the reference's sampling frame, not a fault in the runs. It does not rescue the falsifier: the bar was recall of the human list.
- **Reading the harvest whole still varies:** 3 of 6 runs read it whole, despite the skill and the output's own first line.

**Deviations, recorded:**
- **The measure was fixed four times during the runs**, each on a finished run, each applied to all runs alike: a harvest saved with `tee`; a loop over `file:line` places; a loop with `IFS=: read` and a shell function (e-3 and f-1 had been recorded as opening nothing); Read's line-number prefix and a saved path captured with its `;` (f-3). The open check now reads what the agent was **shown** (the place's line and a neighbouring line of the file in one non-harvest tool result), not the command's spelling. Reach on h014d and e-1 never moved.
- The two skills are over their 3,000-character cap in this image (recorded before the runs). Arm 1 is not shipped: it failed its bar.

**Not changed after the runs:** the falsifier, the definition, the judge prompt, the window.
