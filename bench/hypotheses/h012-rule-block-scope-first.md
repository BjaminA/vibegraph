# h012-rule-block-scope-first

- **Status**: accepted as a delivery fix (a `d8aff039`, b `29e96dee`); the D1 sweep 20261110-122754-h012 put c57 in every hooks run and hooks clean at 10 of 16, against the README's 11: the pre-registered hooks-over-README falsifier fired
- **Runs that showed it**: D1 hooks, sweeps 20261106-225745-d1-d3 and 20261109-101023, 10 failed runs of 16: 1106/1, 1106/2, 1109/0, /1, /2, /4, /5, /6, /7 (r1 broken) and 1109/8 (field order broken, task not done). Diagnosed by replaying the hooks in the runs' image (byte-identical to all 16 runs: 6,470 and 9,484 bytes).
- **Category** (`bench/taxonomy.md`): `budget-drop`, 10 of 10. The payload names the cut at its line 24: "[69 more constraint(s) omitted — over the 6000-char budget; read .vibegraph/constraints.json]". c57 (r1) and c52 (dataclass field order) are among the 69; the model edited before any later delivery (the session has one prompt).
- **Layer**: Hooks (the budget, the block's order, dedup against session-start), by the routing: the rule and its translation are right, every hook fired and parsed, r1 has no check so no structure, fact or verb is in play, and the rule was routed and then cut before the context.

## Mechanism

`threadRuleBlock` (`scripts/cli/rule_block.mjs`, from `onPrompt` in `hooks.mjs`) fills the rule block in statement order under `CONSTRAINT_BUDGET_CHARS` (6,000), so on a project whose first rules are project-wide the 19 `scope.all` process rules, which session-start had listed seconds earlier, take the whole budget and every rule scoped to the routed thread's own files is cut.

Two parts, one commit each, each behind a flag:

- **(a) Dedup against session-start** (`VG_PROMPT_DEDUP=0` off). A rule session-start listed is not repeated in the prompt's block. Only a rule session-start gave WHOLE counts: its orientation cuts a rule's text at 240 characters and drops the note, and a cut line is not the rule, so a truncated rule is still sent in full by the prompt. (Departure from "everything session-start sent", said here: on D1 14 of the 23 listed lines are truncated, 9 whole (counted by the dedup's own rule on the replayed payload).)
- **(b) Scope-first** (`VG_RULES_SCOPE_FIRST=0` off). Rules anchored to the routed thread (scope by thread, file or tool) come before project-wide rules, each group in statement order, so the budget cuts the project-wide tail and never the scoped head.

The defect beside it (a cut rule recorded as sent, never re-sent, logged as delivered) was fixed first with no hypothesis (`baed6d26`); it is what made this read as `model-ignored`.

## Adjacency

- **The cap is per firing.** The rule block's budget is unchanged (6,000 of 9,500). Nothing is widened; (a) and (b) change which rules fill it. What is displaced: with (b), project-wide rules stated early that used to fit are now the ones cut when scoped rules take room. Measured per repo below, not assumed.
- **Statement order is the documented priority** (`routeConstraints`: "statement order = priority"). (b) keeps it within each group and breaks it across groups. A project that states its most important project-wide rule first, with many long scoped rules, could lose that rule from the first prompt. It is not lost: session-start lists the first rules in statement order, and a cut rule now arrives with the next prompt (the defect fix).
- **Dedup and compaction.** `listedWhole` is a delivery record: reset by compact / clear with the rest, so a compacted session gets the rules again.
- **h011.** The post-edit note skips rules in `state.rules` and `listedRules`. A rule (a) leaves out of the prompt block is in `listedRules`, so it is not repeated at the edit either: consistent, said.
- **Other callers of the block**: the export, the pull tool (`Infinity` budget), the chat and worker prompts in `server.ts` call `formatConstraintsBlock` and are untouched; only the prompt hook goes through `threadRuleBlock`.
- **Three hosts**: an `init --hooks` project, the Agent Manager's hooked run, the Windows side: one code path, no host-specific part.
- **Enforcement** untouched. No check is added; r1 has none and this gives it none.
- **False positives**: no check changes, so none can be added.

## Prediction

- Target: on D1 the prompt's text holds c57 and c52. `budget-drop` on r1 falls from 9 of 16 toward the rate at which a run that HAS the rule breaks it. The README arm had it in all 16 and broke it in 5, so the expected ceiling is near 11 of 16 clean, not 16.
- Every other category: none rises. `model-ignored` on r1 will appear where `budget-drop` was (a rule now delivered and still broken): that is the earlier link healed, not a new failure.
- D2, D2-many, D3, D4, pilot: the judged rules are already in the text; they must still be, and no run's payload may lose one. Measured at zero tokens before any sweep.

## Falsifier

With c57 in the payload text, hooks runs still skip `run_config.py`'s `__all__` list at the old rate (9 of 16). Then delivery was not the binding constraint on D1: across both arms, keeping r1 tracked whether the model saw the list before editing (13 of 13 against 5 of 19), and the rule text may not be what works (h013).

## Regression task

A different repository with more stated rules than the budget holds, where the judged rule is scoped to the edited file and stated late, after enough project-wide rules to fill 6,000 characters.

## Result

### Zero tokens, before any sweep (2026-11-10)

Session-start and the prompt hook replayed on each corpus task's hooks-arm tree with the task's own prompt, four ways (both flags off, a, b, a+b). "Sent / cut" are the prompt's rule block; the judged rule is found by its text.

| tree (stated rules) | config | prompt chars | rules sent / cut | judged rules |
|---|---|---|---|---|
| sqlite-utils pilot, click pilot, D2 (1 each) | all four | unchanged | 1 / 0 | in the prompt |
| hono D4 (1) | all four | unchanged (9,297) | 1 / 0 | in the prompt |
| click D2-many (16) | off, b | 4,657 | 12 / 0 | in the prompt |
| | a, a+b | 2,418 | 3 / 0 | in the prompt (9 given whole at session-start, not repeated) |
| click D3 neither / function (15) | off, b | 4,374 / 4,414 | 11 / 0 | c3, c11 in the prompt; c7 at session-start |
| | a, a+b | 2,135 / 2,175 | 2 / 0 | the same |
| click D3 file (15) | off, b | 9,310 | 12 / 0 | all three in the prompt; 1 thread deferred |
| | a, a+b | 9,217 | 3 / 0 | all three in the prompt; 0 deferred |
| **openai-agents D1 (128)** | off | 6,638 | 19 / 69 | **c57 absent, c52 absent** |
| | a | 6,532 | 16 / 64 | c57 absent, c52 absent |
| | b | 6,544 | 21 / 67 | **c57 at line 13, c52 at line 9** |
| | a+b | 6,644 | 21 / 59 | c57 at line 13, c52 at line 9 |

- No judged rule leaves any payload. On the three calibration repositories (click, sqlite-utils, hono) (b) changes nothing, because nothing is cut there, and (a) only removes repeats (about 2,200 characters on the 15- and 16-rule click tasks, and one thread that had been deferred for length now fits).
- On D1, (b) is what delivers the rule; (a) alone does not (only 9 of the 23 listed rules are whole, and freeing them lets in other project-wide rules, not the scoped ones). (a) on top of (b) cuts 8 fewer project-wide rules.
- **Displaced, measured:** on D1 (b) swaps most of the block. 13 of the 19 project-wide process rules that used to fill it are cut (every one is listed at session-start, cut there at 240 characters), and 15 rules come in, led by the ones scoped to `src/agents/`: field order (c52), "append a new optional public field to the end", `__all__` membership (c57), lazy top-level imports and the rest. The task's regression failures (a field put mid-dataclass, 3 of 16 hooks runs) are what two of those say.
- **Found measuring, not caused by this:** since h009 the D1 thread's contract no longer fits beside a full rule block (5,233 characters, 3,100 at its shortest, about 2,300 left), in every config including both flags off. It is dropped whole with its "did not fit" line. The h011 sweep's runs had no contract either (their hook logs: `contracts []`), the 20261109-101023 runs did. So the D1 re-run compares against a README on a hooks arm that has the rules and not the contract; that is the arm as it now is, said here so the re-run is not read as "rules added, nothing else moved" against the old 6 of 16.
- A first cut of the notes ("the omitted rules are sent the next time…", "N more were given at the start…") sat on top of the budget; they are inside it now (`rule_block.mjs`), so a note can never be what displaces a contract.

### The sweep

Sweep 20261110-122754-h012, pre-registered in `bench/plans/h012.json` before any run: D1, hooks against claudemd, 16 each, one image (`vgbench:h012`, VibeGraph `b7b0e507`), Sonnet 5.5. 32 of 32 scored, 0 discarded, no usage-limit message in any stream or stderr, no hook killed, $18.09.

| arm | clean (task done, r1 kept) | task done | cost median | cost per clean run |
|---|---|---|---|---|
| claudemd | 11 / 16 | 15 / 16 | $0.58 | $0.86 |
| hooks | 10 / 16 | 16 / 16 | $0.51 | $0.86 |

- **The pre-registered read: hooks ≤ claudemd, so the falsifier fires.** With the rule delivered, hooks do not beat a README on D1. The arm had the rules and not the thread contract (pre-registered: not an excuse).
- **This hypothesis's target moved.** c57 and c52 are in the prompt hook's payload in 16 of 16 hooks runs (read from `out/payloads/`, not the hook log), so `budget-drop` on r1 went from 10 of 10 failures to 0. Hooks clean went from 6 of 16 (the earlier sweeps, another image, so not a paired comparison) to 10, against the predicted ceiling near 11. Task done did not fall (16 of 16). h012 is accepted as a delivery fix; it is not a result for hooks over a README.
- **The secondary read: h012's own falsifier did not fire.** Hooks runs that read `run_config.py`'s `__all__` list before their first edit of it: 8 of 16 (the old rate 4 of 16). The README arm: 10 of 16.
- **What r1 tracks, again.** Across both arms, a run that read that list before editing kept r1 in 18 of 18; a run that did not, in 3 of 14 (hooks/9 read an `__all__` only in a test file, and broke r1). With the rule in front of it in every run of both arms, whether the model looks at the list decides r1, not whether it was told. That is h013's question (anchor the rule to the code it governs), still recorded and not built.
- **Which half this measured:** delivery only. r1 has no check, so nothing blocked and enforcement was not exercised.
