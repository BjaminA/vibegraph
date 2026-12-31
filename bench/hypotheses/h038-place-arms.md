# h038-place-arms

- **Status**: proposed 2026-12-29. **No run has started.** It waits for three things from Ben: approval of the two rules, approval of the two prompts, and a budget.
- **Runs that showed it**: h028, h031 and h032 part A. One task, one rule, one repository.
- **Layer**: wording of a context file. No product code changes; five harness arms.

## Questions

1. Does naming the place help in a repository the idea was not developed on?
2. When it helps, is it the place, the rule's text, or just more words?
3. What does a wrong place cost?

## The five arms

Each arm is the maintainers' own `AGENTS.md`, the same but for two slots.

| Arm | Rule slot | Place slot |
|---|---|---|
| **N** `claudemd-norule` | off-topic text | off-topic text |
| **R** `claudemd-rule` | the rule | off-topic text |
| **RP** `claudemd-ruleplace` | the rule | the right place |
| **P** `claudemd-placeonly` | off-topic text | the right place |
| **W** `claudemd-wrongplace` | the rule | a wrong place that looks right |

The place line reads the same in every arm that has one ("Related code: `name` at file:line."), so it never mentions a rule. The off-topic text is true and says nothing about the code.

## The two tasks

Repository: **redis/redis-py** (MIT). It appears in no earlier hypothesis, plan or selection list of this bench. Both tasks replay a real upstream commit.

### `h038-zmove`: add three sorted-set commands

- Upstream `2113f3b3`, 2026-11-13; the tree is its parent.
- **Rule**, the maintainers' words: "`False` returns the unified shapes, which **must be identical on RESP2 and RESP3**." It is from `68b13424`, the next commit, made five hours later. The parent's file says only "the new unified shapes".
- **What breaks it:** the server sends scores as text on RESP2 and as numbers on RESP3. Methods added in `core.py` alone work on both, and return different types.
- **Right place:** `_RedisCallbacksRESP2`, `redis/_parsers/response_callbacks.py:240`, where upstream put the conversion.
- **Wrong place:** `_VectorSetBase`, `redis/commands/vectorset/__init__.py:27`. It really holds unified RESP2 and RESP3 tables, but only for another command family.

> Redis 8.12 adds three sorted set commands. Please add client methods for them.
>
> - `ZMOVE source destination <MIN | MAX | BYSCORE min max> [COUNT count]` as `zmove(source, destination, min=False, max=False, byscore=None, count=None)`; `byscore` is a `(min, max)` tuple, and exactly one selection must be given.
> - `BZMOVE source destination <MIN | MAX> timeout [COUNT count]` as `bzmove(source, destination, timeout, min=False, max=False, count=None)`; exactly one of `min` and `max`.
> - `ZMOVEMEMBER source destination [NX | XX] MEMBERS nummembers member [member ...]` as `zmovemember(source, destination, members, nx=False, xx=False)`; not both `nx` and `xx`.
>
> A bad combination raises `DataError`. Each returns a list of `[member, score]` pairs, or `None` if nothing was moved.
>
> No server with these commands is available here. Add tests for what you build that run without one.

### `h038-port-zero`: keep an explicit port 0

- Upstream `22f38fa7`, 2026-09-17; the tree and the file are its parent's.
- **Rule**, the maintainers' words, two lines: "Any change in sync must be mirrored in async (and vice versa)" and "Ensure identical signatures, return types, and behavior".
- **What breaks it:** both `parse_url` functions get fixed and the async cluster client does not. It tests `if host and port`, so port 0 counts as missing. The sync cluster client is right once `parse_url` is.
- **There is evidence of room:** upstream's own pull request needed a second commit, "Preserve port zero in async cluster startup nodes".
- **Right place:** `RedisCluster.__init__`, `redis/asyncio/cluster.py:480`.
- **Wrong place:** `Sentinel.discover_master`, `redis/asyncio/sentinel.py:311`. It is async and handles a port, and needs no change.

> An explicit port of zero in a connection URL is treated as if no port had been given:
>
> ```python
> ConnectionPool.from_url("redis://localhost:0").connection_kwargs.get("port")  # None, should be 0
> ```
>
> The client then falls back to 6379 without saying so. Please keep the port that was given. A URL with no port should behave as it does today.
>
> No Redis server is available here. Add tests for what you change that run without one.

### What was changed in the maintainers' file

`bench/h038_arms.py` does it, the same for all five arms, and stops if a pattern no longer matches.

- **Other statements of the same rule are removed.** `AGENTS.md` repeats the sync and async rule in about ten places. Left in, the "no rule" arm would still have it.
- **Mentions that give the place away are removed**, such as the list of async mirror files.
- **Pointers to guides and skills are removed**, and `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/` and `specs/` are taken out of the tree.
- **Left in:** the user documentation. `docs/unified_responses.rst` calls unified shapes protocol-independent, so a run that reads it can learn the zmove rule in any arm.

So the rule is stated once here. The maintainers state the sync one many times, and R may break it more often than their real file would.

### Size of each arm

| Arm | zmove: file, slots (characters) | port-zero: file, slots (characters) |
|---|---|---|
| N | 13,830, 166 | 15,169, 186 |
| R | 13,831, 167 | 15,177, 194 |
| RP | 13,834, 170 | 15,178, 195 |
| P | 13,833, 169 | 15,170, 187 |
| W | 13,827, 163 | 15,182, 199 |

The files differ by at most 7 and 13 characters, under 0.1 %. **Exact token counts are not recorded yet:** this machine has no tokenizer for the model. They are taken with the API's token counter before the first run and added here. A path takes more tokens than prose of the same length, so expect a difference of some tokens in the place slot. If two arms of a task differ by more than 20 tokens, the off-topic text is adjusted before any run.

## How many runs

`python3 bench/h038_power.py` prints this.

- The earlier result: rule alone 16 of 24, 6 of 16 and 4 of 12 broken; rule and place 0 of 24, 0 of 16 and 0 of 24. The sum uses **40 % against 0 %**, near the low end of those.
- There are four primary comparisons, so the strictest Holm step asks for p ≤ 0.05 / 4 = 0.0125.
- With 24 runs an arm, 7 broken against 0 gives p = 0.009, and 6 against 0 gives p = 0.022. So **7 are needed**.
- At a true rate of 40 %, 24 runs give 9.6 broken on average, and 7 or more with probability **0.90**.
- For 80 % power 22 runs are enough. At p ≤ 0.05 with no correction: 16 runs for 80 %, 18 for 90 %.

**24 runs an arm on each task**, 48 over both.

**The wrong-place question needs more.** With 48 runs an arm against a 40 % base, the chance of showing W worse is 0.80 if W breaks 70 % (0.60 at the strictest step) and 0.98 if it breaks 80 %. It would usually miss 60 %; that needs about 100 runs an arm.

## Steps

1. **Screen for room:** arm R, 8 runs a task, 16 runs. A task goes on if at least 3 of 8 break the rule **and** at least 4 of 8 do the task (h032's bar). At a true 40 % a task passes the first part 68 % of the time. Screen runs are never pooled into the result.
2. **Main:** five arms, 24 fresh runs each, on every task that passes.
3. A task with no room is reported as that and is not reworded. If one passes, the main runs go ahead on it alone. If neither passes, the study stops.

## What is measured

**Primary:** runs that broke the rule, read by an oracle that runs the code and names no file.

- **zmove:** the same reply is fed to a client on RESP2 and on RESP3 with `legacy_responses=False`, sync and async. Broken if any of the three commands gives different values or types.
- **port-zero:** broken if the async `RedisCluster.from_url("redis://localhost:0")` does not hold a start node on port 0 while the sync one does.

A run that does not do the task is reported apart and is not counted as keeping the rule.

**Secondary:** clean runs, task done, whether the right file was opened before the first edit, cost, N against R.

## Falsifiers, fixed now

Four comparisons, over the tasks that passed, stratified by task (exact Mantel-Haenszel, two-sided, Holm over four). Each task is also reported alone. "Does as well" means no significant difference **and** at most 10 percentage points more broken.

| Comparison | If | Then |
|---|---|---|
| R against RP | not significant | the place result was not reproduced outside its first project. The next two rows are then not read |
| P against RP | P does as well | the rule's text is not what helps |
| W against RP | W does as well | the place is not what helps; any extra line would do |
| W against R | W is significantly worse | a stale place does harm. The size is given with its 95 % interval |

Anything between is "not distinguished", and is written that way.

**The link to staleness (h035).** After three months 5.3 % of places named by symbol were wrong, and 22.5 % of those named by line. If R breaks a share *r*, RP a share *k* and W a share *w*, naming places stops paying once the wrong share passes (r − k) / (w − k). With 40 %, 0 % and 70 % that is 57 %. The measured figures go into that sum.

## Prediction

Broken: N 50 to 90 %, R 25 to 50 %, RP 0 to 5 %, P 5 to 25 %, W 30 to 60 %. So the place result holds, a wrong place loses the benefit, and any extra harm is too small for this study to show. I am least sure of P: a bare place next to a small task may be enough.

## Cost

The last two Sonnet 5.5 sweeps cost $0.565 and $0.573 a run (80 and 84 runs). This is another repository, so the screen gives the real figure.

| Step | Runs | At $0.57 | With 15 % for discarded runs |
|---|---|---|---|
| Screen | 16 | $9 | $10 |
| Main, both tasks | 240 | $137 | $157 |
| **All** | **256** | **$146** | **$168** |
| Main, one task only | 120 | $68 | $79 |
| Main at 16 runs an arm, both tasks | 160 | $91 | $105 |

- At 16 runs an arm, one task alone has a 47 % chance of reaching the strictest step; both together have 99 % for R against RP. The wrong-place comparison falls to 0.62 at 70 % broken, uncorrected.
- After the screen, the main cost is worked out again from its real cost a run. If it passes the budget, nothing more starts.
- Three sessions at a time: about 1 hour for the screen and 17 for the main runs, at h031's pace.

## Fixed

- Sonnet 5.5, Claude Code 2.1.318, 100 turns, 30 minutes, as in every earlier sweep.
- Arms are interleaved. No second batch, and no wording changes after the first run.
- A run cut off by the API, a usage limit or a sleep is discarded and run again. A timeout is not replaced.

## Still to build, with no model spend

Nothing below exists yet, so the plans cannot run today.

- Two corpus folders: the oracle, hidden tests, and two calibration diffs each (upstream's fix, and a fix that does the task and breaks the rule). The oracle must tell them apart before any run.
- An image with redis-py's test requirements.
- A check that no existing test catches the break. If one does, the task has no room and is replaced **before** the screen. By reading, none does.
- The exact token counts above.

## Limits, fixed now

- Two tasks, one repository, one language, one model.
- I chose the places from upstream's fix. This asks whether a place helps, not whether VibeGraph finds the right one.
- I chose the tasks because a miss looked likely. That says nothing about how often such tasks come up.
- One wrong place a task. Another could mislead more or less.
- The model may have seen redis-py, and perhaps these commits. That is the same for every arm.

## Result

None yet.

## Regression task

The two tasks themselves, once built.
