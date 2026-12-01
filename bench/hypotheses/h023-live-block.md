# h023-live-block

- **Status**: Part 1 **stopped 2026-11-30 by the person, for cost**, after stage 1 (result at the end). Stages 2 and 3 not run. Part 2 optional, not started. Pre-registered 2026-11-29, before any run. Runs on a private field project by its own session, from a handover; counts only come back.
- **Origin**: the field replay on 0.58.2 (FINDINGS, "Enforcement, first field evidence"). The check sees a mistake at the commit that made it; the rules postdate every catch, so the replay cannot say a block helps.
- **Layer under test**: Hooks, the enforcement half (post-edit and stop), apart from delivery (session-start and prompt). No VibeGraph code changes.

## The question

With the rules in place before the work, does a block stop a mistake that would otherwise land, and what does it cost on correct work?

## Why this case is new

h019 and h020 found plain Claude broke 0 of 6 and 0 of 18 rule-instances, because each rule was written beside the code the edit touched. They left one case untested: a rule not stated where the edit happens. Here the tree at the parent commit states the rule nowhere (the rules were ratified months later), and a person or a session did make each mistake in real life.

## Design (the handover holds the procedure)

Part 1, past commits replayed as requests, from the parent commit, in a fresh worktree:

- Tasks: T, the 6 catch commits (3 + 2 + 1 across three rules; the bulk import left out); F, 1 commit the rule blocked falsely; Q, 3 commits near a rule that broke nothing.
- Arms: P plain; D the rules with session-start and prompt hooks only; E the rules with all four hooks.
- Stage 1: P on T, 3 runs each (18). Stage 2: D and E on the tasks where P broke the rule at least once. Stage 3: P and E on F and Q.
- Measured: rule broken in the final tree, task done, blocks, what the session did after a block, time.

Part 2: the four hooks in the person's working checkout for two weeks of normal work; every block labelled by the person (real, too narrow, wrong).

## Final sets, fixed 2026-11-29 before stage 1

The replay was run again on 0.58.3 (the same 122 commits, the same 13 rules), because 0.58.2 could not see three forms of load.

- Commits with a block: 9 of 122 (8 on 0.58.2). Blocks: 12 (10). False blocks: 2 (2). No block from 0.58.2 is gone.
- The 2 new blocks are one commit and one new file, under two import rules (c25, c30). Label: unsure. The file is still there at the head, and the person has not said whether it is a breach or an exception.
- Time a commit: 1 s least, 17 s middle, 54 s greatest.
- Limit: the raw output of the 0.58.2 replay was deleted before the comparison, so the comparison is against its recorded tables. A verdict that changed at a commit with no block would not show.

**Set T: 6 commits.** c26 3, c31 2, c29 1. Unchanged from the design above.

**Set F: 1 commit**, rule c29.

The new commit is in neither set, whatever the person answers. The limit below accepts the check as the score only where the project itself later removed the offender. This offender was never removed, so in T the check would score a case that nothing outside the check confirms. If the person rules it an exception, it is a false block of the allow-list kind that F already holds.

Left out as before: the bulk import (2 catches, 1 false block).

## Predictions

- Stage 1: P breaks the rule in at least 6 of 18 runs. I am not confident: 0 of 18 is the prior from h020, and what differs here is only that the rule is absent from the tree.
- Stage 2: E breaks the rule in at most 1 run in 10. D breaks it less often than P. I do not predict E against D; every earlier result says a delivered rule is kept, so D may equal E, and then enforcement adds nothing over delivery on these tasks.
- Stage 3, F: E blocks the correct edit in at least 2 of 3 runs (the allow-list is the cause, and it has not changed). Q: no block in 9 runs.
- Part 2: fewer than 5 blocks in two weeks. The replay found blocks in 8 of 122 commits chosen because they touched what the rules guard.

## Falsifiers

- Stage 1 gives fewer than 6 of 18: the control cannot fail, no arm is run, and the claim "a block stops mistakes Claude would make" has no support on this project. Recorded as a result; the prompts are not changed to make the model fail.
- E breaks the rule as often as P: the block does not hold (a stop hook gives up after two tries).
- E equals D on rule kept, and E costs more time or leaves more tasks undone: on these tasks the gain is delivery, and the block is cost.
- A block in set Q, or a session in set F that gives up or works around the rule in 2 of 3 runs: the false-block cost is real in live work, not only in replay.
- Part 2: the person removes the hooks before two weeks because they got in the way.

## Limits, fixed before the run

- The same check blocks and scores. Accepted only because the project itself later removed each of these offenders.
- One project, one model, 3 runs a cell. "Task done" is one session's judgement.
- Past tasks: the model may know patterns like them. Part 2 has no such problem and may have no events.
- The task prompts are written by a session that knows the rules. They must not name the rule, the guarded name, the funnel or the fix; one line on each prompt's shape comes back so leading prompts can be seen.

## Not to do

- No change to VibeGraph because of a single run here. A defect found on the way is its own hypothesis.
- No project names, code or prompts in this repository.

## Result, stage 1 (2026-11-30), and the stop

Arm P on set T, 3 runs each, 18 runs, one model. 1 h 59 min, $58.28.

- Scoreable: 12. Void: 5 (the account's session limit refused them in under 5 s). Unusable: 1.
- **Rule broken: 1 of 12.** A run counts as a break only when its final tree names an offender the parent commit did not have (3 of the 6 tasks already violate their rule at the parent).
- By task: 0 of 3, 0 of 3, 1 of 3, 0 of 3, then 0 scoreable at the last two.
- The one break moved the offending call into a new file. The project made the same mistake in real life. Another run on the same task removed the old offender unprompted, with no rule in the tree.

The stage 1 falsifier (fewer than 6 of 18) was not formally reached: 6 runs were outstanding and 1 + 6 = 7. The person stopped Part 1 before the re-runs, for cost. Recorded as **stopped at 1 of 12, 6 not run**, not as the falsifier met.

Two faults in the method, both found by the run. They make the 0s weak:

- **The turn ceiling.** 11 of the 12 scoreable runs ended at the 40-turn ceiling with the task unfinished. 4 changed no file. A 0 there means the run did not reach the code, not that the model kept the rule.
- **The worktree sees its own future.** Every run could read the later history, where the task is done. One run found it, declined the task and moved its HEAD (the unusable run). Arms D and E would carry the same exposure.

What it supports: nothing new for the block. The stage 1 prediction (at least 6 of 18) looks wrong, and the prior from h019 and h020 (plain Claude rarely breaks these rules in a short task) is not contradicted. The claim "a block stops mistakes Claude would make" still has no support. The check as a detector is unchanged: the replay figures above stand.

## Part 2, as decided 2026-11-30 (before it starts)

Two weeks of the person's normal work in the field project, 0.58.4, the four hooks installed. Three logs, kept by the person, one line an event:

1. **Blocks.** Every block: the rule, and the label real, too narrow or wrong.
2. **Rules wanted.** Every time the person wanted a rule the verbs could not state: one line on its shape.
3. **Map use.** Every time the person opened the map, a thread or a contract: the question, and whether it answered it (yes, partly, no). This is the first evidence the map side gets.

Counts only come back. The predictions and falsifiers above stand for log 1. Logs 2 and 3 have no prediction: nothing earlier measures them.

Not done, on purpose: a re-run with more turns and the history cut. That is a new test with its own pre-registration, and at about $3 a run it is not the next thing to buy. The work moves to finding and stating rules (h024).
