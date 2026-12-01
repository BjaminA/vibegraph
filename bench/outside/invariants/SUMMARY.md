# Where real invariants are written (2026-11-04, zero runs)

Four outside repositories (set E of `bench/outside/SELECTION.md`), each mined
with the same fixed frame: every invariant in the agent file and the
contributor prose, up to 15 warning-shaped code comments, up to 15
invariant-restoring commits, up to 15 rules from the review comments of the
last 100 merged pull requests. Each invariant is classified by where the tree
at the pinned commit states it, first match in this order: agent file, code
comment, other prose, nowhere. The per-repository files hold every row, its
verbatim source and every location it is written.

| Repository | Invariants | Agent file | Comment | Other prose | Nowhere |
|---|---|---|---|---|---|
| openai/openai-agents-python | 81 | 27 | 31 | 22 | 1 |
| pydantic/pydantic-ai | 63 | 19 | 33 | 9 | 2 |
| PrefectHQ/fastmcp | 81 | 29 | 33 | 17 | 2 |
| honojs/hono (no agent file) | 37 | 0 | 25 | 5 | 7 |
| **All four** | **262** | **75 (29%)** | **122 (47%)** | **53 (20%)** | **12 (5%)** |

## Read this before the headline

1. **The frame over-samples what is written.** Three of its five sources are
   text in the tree, so everything they find is "written" by construction.
   The two sources that are not, commits and review comments, gave **81
   invariants, of which 12 (15%) are written nowhere at the pinned commit.**
2. **"Written" usually means written by the fix.** In three repositories the
   agents checked `git log -S` / `git blame`: the comment that states a
   history-sourced rule was added by the same commit or pull request that set
   the rule (openai-agents-python 17 of 17, pydantic-ai all of them, hono 8 of
   10; not measured for fastmcp). At the parent of that change, the rule was
   written nowhere. A task replayed from before the change would see these as
   unwritten.
3. **What counts as an agent file moves the numbers.** openai-agents-python
   and fastmcp keep most of their agent guidance under `.agents/` (skills,
   about 13,000 words of references), and pydantic-ai has 21 nested
   `AGENTS.md` files and `agent_docs/`. Counting those as agent files raises
   the class to 37 (openai-agents-python) and 28 (pydantic-ai, broadest
   reading); counting only the root file lowers pydantic-ai's to 15.
4. **Comments are read only when the file is.** A comment counts as written,
   but a model sees it only when it opens that file; whether it sits in the
   file the rule governs was not recorded uniformly across the four, so that
   share is not reported.
5. **The review channel is thin and partly machine-written.** hono's lead
   maintainer leaves "LGTM!"; fastmcp's review text in the window is almost all
   bots (46 bodies excluded); 8 of pydantic-ai's 10 kept review comments say an
   AI wrote them for the maintainer.
6. **Caps cut the samples.** The comment and commit caps were reached in every
   repository, and the newest-15 commits cover a few weeks.
7. **Not a cross-check of the agents.** Each repository was read by one agent;
   commit hashes were verified against the right repository after the agents'
   scratch files collided (every commit cited exists in its repository; two
   hashes in review citations are pull-request branch commits).

## What it says about D1 to D4

At the pinned commits, about 95% of the sampled invariants are written
somewhere in the tree, and 29% in the file a model always reads. The margin
for delivering rules a README does not hold is therefore **thin for rules
already written beside the code**, and real in three places:

- rules in other prose (20%: CONTRIBUTING, docs, `.agents/references`), which
  a model reads only if it opens them;
- rules written nowhere (5% overall, 15% of those that came from history);
- a rule at the moment it is needed: most history-sourced rules were written
  down by the change that established them, so before that change they lived
  only in a reviewer's head.

So D1 to D4 should not measure delivery of rules that already sit in the
governed file's comments; that margin is close to zero by this count. The
tasks worth running replay an invariant-establishing change from its parent
commit (the rule not yet written), or turn on prose-only rules.

## Choices this leads to

- **D1, a ruleset too large for a README:** openai/openai-agents-python. Its
  root agent file holds 26 of the 81 rules found, while about 210 rule-worded
  lines sit in `.agents/references` and 53 more rules in comments and prose:
  the agent file genuinely does not hold everything. It is 1,035 source files,
  3.5% over the cap set for `check`'s memory; `check` must be measured on it
  before D1 is built. pydantic-ai (2,425 files) is too large, and fastmcp
  (1,059) is the fallback.
- **D4, an outside codebase with rules from other people's repos:**
  honojs/hono. No agent file, the most rules written nowhere (7, from commits
  and reviews), TypeScript, 432 source files. Its review channel is thin, so
  its rules come mostly from invariant-restoring commits, replayed from their
  parents.
