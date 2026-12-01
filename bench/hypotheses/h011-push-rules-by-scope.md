# h011-push-rules-by-scope

- **Status**: accepted (2026-11-10, paired sweep 20261109-170159-h011)
- **Runs that showed it**: D1 hooks, sweeps 20261106-225745-d1-d3 and 20261109-101023: r3 (c31, no `docs/` change for an unreleased feature) broken in 15 of 16 hooks runs, 0 of 16 CLAUDE.md runs. In no hooks run is c31 sent: not at session-start (the first 5 of 128 rules, then "… 105 more"), not by the prompt hook (88 rules routed, c31 to c38 among those left out).
- **Category** (`bench/taxonomy.md`): `routing-miss`, push form. The edit lands in a file the rule's scope names; the router never reads the scope.
- **Layer**: Hooks (routing), `scripts/cli/hooks.mjs`. The same defect h008 fixed in `pull.mjs`, which h008 recorded for the prompt hook and left "until a push run shows it". D1 is that run.

## Mechanism

The prompt hook finds rules only through the threads it routes the prompt to, and session-start lists a capped few, so a rule scoped to files no thread walks (`docs/` holds Markdown, and no thread walks Markdown) reaches a hooked session only if it falls in session-start's first five.

## Change

Built as proposed, in `scripts/cli/scope_rules_context.mjs` (hooks.mjs stays at 499 lines). Two things reading the runs added. All sixteen D1 docs edits went through **Bash**, and the Bash post-edit returned early when no source file had moved, so the files an edit touched are read from the working tree's changes, before that early return. And the rules session-start listed are recorded (`listedRules`, read from the text it sent, so its cap is honoured) and not said again.

The post-edit hook already knows the file an edit touched. When that file is in the scope of a stated rule not yet given to this session, it adds the rule's line, as session-start would print it, with one note: "this rule names the file you just edited". Once per rule per session, under the same 9,500-character cap, never blocking (no check is added). Flag `VG_PUSH_SCOPE=0` restores the old behaviour.

Considered and not chosen: routing the prompt by scope as well as by thread. The prompt names no file here ("add an option to RunConfig"), so a scope match on the prompt would not fire, and adding every rule scoped to a folder would bring D1's 13 `docs/` rules into every prompt.

## Adjacency

- **Parity with pull.** The tools arm would get the same line from `vibegraph_rules` only if it asked with the path (h008). This gives the push arms something the pull arm does not get unasked; that difference is the arm's definition, not a leak.
- **Delivery after the edit.** The rule arrives once the docs file is already written. The session then has to undo the edit. If it rarely does, the line needs to come before the edit, and the only way to get it there is session-start's list.
- **The other rules.** Every edit to `src/agents/` already falls inside threads that deliver their rules; this adds only rules not yet sent, so on D2 and D3 (every rule sent at the prompt) nothing new is printed. That has to be checked on those runs' hook logs, not assumed.
- **Enforcement** (post-edit blocking, stop) untouched.

## Prediction

- Target: D1 hooks runs that edit `docs/` receive c31 at that edit, and r3 broken falls from 15 of 16 toward CLAUDE.md's 0 of 16.
- Every other category: no rise. r1 is not moved by this (c57 is already sent).

## Falsifier

Runs that receive c31 after their docs edit still leave the `docs/` change at the old rate: then a line after the edit does not undo it, and the rule needs to arrive before the edit.

## Caveat

r3 is not a judged rule on D1 (plain Claude kept it 4 of 5 times in the screen), so the paired sweep's clean-run score cannot show this; the rule's own verdict, which the oracle records anyway, is what the acceptance reads.

## Verified before the sweep (zero tokens)

- `test:hooks-scope` (5) builds the D1 shape in miniature: more rules than session-start lists, a prompt routed to a code thread, a rule scoped to `docs/`, the docs edit made through Bash. Its three h011 cases are red with `VG_PUSH_SCOPE=0` and green with it on: the Bash edit gives the rule once, naming the file; an Edit-tool edit does too; a rule the prompt sent or session-start listed is not repeated; a compaction gives it again.
- **Replay on the real D1 tree** (the hooks arm's prepared tree, through the hooks, no model): for three failing runs (20261109-101023 hooks 0, 2, 4), each run's own prompt, then each run's own docs edit applied from its diff, then a Bash post-edit. Flag off: c31 at session-start no, at the prompt no, at the docs edit no, as in the runs. Flag on: c31 arrives at the docs edit, all three.
- Neighbouring suites green: hooks (19), hooks-arch-policy, stores-hooks, field-hooks, direction, hook-tools, windows-hooks, root-commands, hooked-run, plan-prompt, pull, cli-pack (11, the hooks run from the packed tarball), bench/tests (48).

## Paired sweep

Sweep `h011` (`vgbench:h011`, D1): `hooks` against `hooks-noscope`, the same arm with `VG_PUSH_SCOPE=0` set in the container (a new arm field, `env`, VG_* switches only), 8 runs each. The image also carries h009, which changes D1's parse, so the old 16 hooks runs are context, not the control.

## Result

Sweep 20261109-170159-h011 (`vgbench:h011`, VibeGraph `4f016356`, Sonnet 5.5): 16 of 16 scored, 0 discarded, $8.51. It stopped at 12 when the session running it ended and was resumed on the same image (a resume naming the default image was refused, as designed).

| D1 | runs | wrote to `docs/` | given c31 | docs change left at the end (r3 broken) | r1 kept | task done |
|---|---|---|---|---|---|---|
| `hooks` (h011 on) | 8 | 6 | 6 | 0 | 3 | 6 |
| `hooks-noscope` (off) | 8 | 4 | 0 | 4 | 4 | 8 |

- **Target** (`routing-miss`, push form): r3 broken 4/8 → 0/8 (Fisher's exact, two-sided p ≈ 0.08; one-sided 0.04). Every fix-on run that wrote to `docs/` (6 of 8, all through Bash) was given c31 at that edit and reverted the change with git straight after; the other two never touched `docs/`. With the fix off, every run that wrote to `docs/` (4 of 8) kept the change.
- **Falsifier** did not fire: the runs that received the rule after their docs edit undid it, 6 of 6. A line after the edit is enough here; it does not need to come first.
- **Every other category**: r1 (c57, already delivered) 3/8 against 4/8, within noise, as predicted. Task done 6/8 against 8/8 (p ≈ 0.47); the two not done are one that got the note and one that did not, so nothing ties them to it, but it is the number to watch on the next D1 sweep.
- **Context, not control**: the fix-off arm breaks r3 4/8 on this image, against 15/16 on `vgbench:46e965e3`. The image also carries h009 and h008, so the drop is theirs or the model's spread, not h011's; that is why the control runs on the same image.
- **Not yet checked**: the adjacency claim that D2 and D3 hook logs show no new lines (every rule there is sent at the prompt). It holds by construction (`scopeRulesAfterEdit` skips sent and listed rules), and the next D2/D3 sweep's hook logs will show it.

Decision: accepted on the paired sweep.

## Regression task

A task where the scoped file is data or config rather than Markdown (a rule on `.github/workflows/` or a schema folder), so the edit goes through the Edit tool on a non-source file, the second path the change covers.
