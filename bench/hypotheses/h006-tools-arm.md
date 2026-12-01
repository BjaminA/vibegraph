# h006-tools-arm

- **Status**: run (D1 to D3, 2026-11-08): falsified as built; the D3 part waits on h008
- **Runs that showed it**: none: a design question (Ben, 2026-11-05), measured in D1 to D4
- **Category** (`bench/taxonomy.md`): `routing-miss`, `budget-drop` (what pull would remove); the failure it can add is new, `never-asked` (added to the taxonomy with this arm)
- **Layer**: Delivery. The facts, the verbs and enforcement stay as they are; only how the knowledge reaches the session changes.

## Mechanism

Every arm so far is PUSH: VibeGraph decides what is relevant, routes it by thread
and injects it under a 9,500-character cap per firing (`scripts/cli/hooks.mjs`
`onPrompt`, `INLINE_CAP`). That can fail three ways: the cap, the routing miss
and the displaced item. A PULL arm exposes the same content as tools the model
calls when it decides it needs them, with nothing injected. That removes all
three and adds one: the model may never ask.

## Adjacency

- **Same content.** `scripts/cli/pull.mjs` (new; `vibegraph pull <tool>`) builds
  on the functions `onPrompt` calls: `threadContexts`, `formatContractBlock`,
  `formatConstraintsBlock`, `planForPrompt`, `specHeadlines`, `archForPrompt`,
  `directionForPrompt`, `promptBriefLines`, `gapLinesForPrompt`,
  `formatFindingsBlock`, `getThreadSkill`, with `matchQuestion` routing the
  argument as the hook routes a prompt. `hooks.mjs` is not touched: every builder
  it uses is already exported, so parity needed no refactor. It is called through
  `vibegraph` because the mod has no Node and the image holds VibeGraph packed.
- **`vibegraph_threads` carries the whole routed thread block**, not only the
  contract: findings, placement, direction, Brief lines, skill, contract. The
  spec names only contracts, but `onPrompt` sends the rest, and a tool that
  returned less would bias the arm against pull. Rules have their own tool.
- **Two places the spec's rules collide, resolved by "parity cuts both ways":**
  - *Rule lines.* The spec wants each rule with its reason and its check verb.
    No hook line has both: the prompt hook's (`formatConstraintsBlock`) has the
    reason, the session-start orientation's has the verb, is cut at 240
    characters and is built inline in `orientation()`. `vibegraph_rules` returns
    the first as is, then the second, whose format `pull.mjs` repeats (5 lines,
    pinned by the parity test) because extracting it would be the hook refactor
    the spec says to stop on. A finding about coupling, reported.
  - *`vibegraph_payload`.* No hook sends a key list. The most any hook sends is
    the contract's literal call text, so this tool returns the contract lines
    that name the call site: keys appear only as far as that text shows them,
    never from the IR's `argKeys`.
- **Departures from the spec, all four accepted by Ben (2026-11-05):** the silent
  session-start, `vibegraph_threads` returning the whole routed block,
  `vibegraph_payload` returning contract lines, and the rule tool's repeated
  orientation format. Each reason is in this section.
- **Enforcement, and why session-start stays, silent.** `newFindings`
  (`hooks.mjs:357`): with no baseline, "what is there now" becomes the baseline.
  With session-start and prompt disabled, the first post-edit would take it
  AFTER the first edit, so a violation that edit introduced would never block,
  not even at stop. Enforcement would not be constant. So the `session-start`
  hook still RUNS in this arm with its output discarded by the wrapper
  (`vgb-hook --silent`): it takes the baseline and delivers nothing. The prompt
  hook is off (it only repeats the baseline).
- **What stays pushed.** Post-edit and stop are unchanged, and so is everything
  they send: a block's text, and post-edit notes (tests reaching the edit,
  advisories). Held constant on purpose; the comparison is of what reaches the
  session before it edits.
- **Tool listing (spec amended 2026-11-05, before any run; Ben).** `$.tool.register`
  puts a tool behind ToolSearch by default: the model sees its name and fetches
  its schema. Every tool here is registered `isDeferred: false`, so the schema is
  listed from the start. The hypothesis is pull versus push; ToolSearch friction
  is a separate variable and would lower the call rate for a reason unrelated to
  the test. This replaces the spec's "nothing beyond what Claude Code itself
  lists" on this one point. No further arm tests it.
- **Limits a tool call can hit.** `$.process.run` kills a child at 30 s unless
  told otherwise, and cuts output at 4 MiB. The mod sets 120 s (the post-edit
  hook's limit) and says when output was cut. A post-edit rebuild on a large
  module takes about 100 s in a 2-CPU container (TODO.md, limit 2), so a tool
  call after an edit can come close: it is recorded, not hidden.
- **Claude Code's own limits on a tool result** apply to pull and not to push:
  the run records what the wrapper produced and what the stream shows the model
  received, so a truncation is visible.

## Prediction

None stated for the direction: that is the question. What is fixed in advance:

- The tools arm's content equals the hooks arm's, line for line, on the fixture
  (the parity test).
- Enforcement is identical: a violation in the first edit blocks in both arms.

## Falsifier

Stated before any run (Ben, 2026-11-05): if the tools arm keeps fewer rules than
the hooks arm, or the model calls the tools in fewer than half of runs, pull is
not the answer and we say so. If the tools arm matches the README arm and nothing
beats the README, the information is not the bottleneck and no delivery surface
fixes it.

## Change

On `bench-pilot`: `632a3c94` `vibegraph pull` (`scripts/cli/pull.mjs`; `hooks.mjs`
untouched), `c11f28b8` the harness (partial and silent hooks, mods as arms,
`vgbench/toollog.py`), `dfe73b15` the mod and arms `tools`, `tools+claudemd`.

## Recorded finding: the rule line lives in two hooks, in two forms

Building parity found a coupling, recorded here and not fixed (Ben, 2026-11-05).
A stated rule reaches a session as two different lines: the prompt hook's
(`formatConstraintsBlock`: text, reason, note, cite; no id, no verb) and the
session-start orientation's (built inline in `orientation()`: id, kind, text cut
at 240 characters, check verbs; no reason). No hook line carries both reason and
verb, and the orientation's has no function of its own to call, so
`scripts/cli/pull.mjs` repeats its five lines, pinned byte for byte by
`test:pull`. A rule has no single rendering, so a change to how rules are said
has to be made twice.

## What is proved before any run

- **Parity, both ways** (`test:pull`, 7, real hooks on a seeded project with a
  ratified spec, a plan and two rules): every line the prompt hook sends comes
  back from a tool, every tool line is one a hook sends (one navigation line
  excepted). Three mutations (a dropped contract, an added line, the orientation
  format drifting) each turn it red.
- **The mod adds and loses nothing** (`claude plugin test`, 6, in the image): each
  tool's output reaches the model byte for byte; a failure is said, never empty;
  the surface follows `.vibegraph/`. Validate passes; `tsc` clean on the engine's
  types.
- **Enforcement** (real hooks, sqlite-utils, a violation in the first edit):

  | | session-start said | post-edit | stop |
  |---|---|---|---|
  | hooks arm | 1,432 bytes | exit 2 | exit 2 |
  | tools arm (silent session-start) | 0 bytes | exit 2 | exit 2 |
  | session-start off, as the spec worded it | none | exit 0 | exit 0 |

- **Loads in a real session:** under `claude -p` and `--strict-mcp-config` the
  init event lists the mod's tools (four on a repository with rules and no plan or
  spec). One real `tools` run called none: n=1, not a result.
- **The path runs** (one session TOLD to call them, a plumbing check, never a
  result): model, ToolSearch, mod, `vgb-tool`, `pull`, model. Three calls, all
  completed (0.8 s, 3.5 s, 1.3 s), every result saved.

## Result

Sweep 20261106-225745-d1-d3 (VibeGraph `46e965e3`, Sonnet 5.5, D1 to D3; D4 is
the zero-token audit and has no arms): 124 of 124 scored, 0 discarded, $32.08.
Three runs spanned a laptop sleep; on Claude's own clock no median moves.

- **Tool-call rate: 16 of 52 pull runs (31%).** Under half: by the falsifier,
  pull is not the answer. By task, tools / tools+claudemd: D1 1/6, 0/6; D2 2/8,
  0/8; D3 file 0/4, 2/4; D3 function 4/4, 2/4; D3 neither 3/4, 2/4.
- **Paired, clean runs** (hooks / tools / claudemd / tools+claudemd): D1 4/6,
  3/6, 4/6, 3/6 (plain 0/6); D2 8/8, 8/8, n/a, 8/8 (plain 0/8); D3 file 4/4,
  0/4, 4/4, 4/4; D3 function 3/4, 4/4, 4/4, 4/4; D3 neither 4/4, 1/4, 4/4, 4/4.
  The tools arm keeps fewer rules than hooks on D1 and on two of three D3
  variants: the falsifier's other half holds too. The README arm is not beaten
  on any task, and D1 at n=6 separates none of the VibeGraph arms.
- **No call, rule broken (`never-asked`)**: tools 6 (d1.tools.2, .5; d3-file
  tools 0 to 3), tools+claudemd 3 (d1 tools+claudemd 0, 3, 5).
- **Called, rule broken: not `model-ignored`.** The report puts d1.tools.1 and
  d3-neither tools 0, 2, 3 here and reads them as delivery that worked. On D3 it
  did not: every `vibegraph_rules` call on `src/click/core.py` returned "No
  stated rule anchors" because the tool found rules only through threads and no
  thread walks that file. These three are `routing-miss` (h008). d1.tools.1
  received its rules (32 KB) and is `model-ignored`.
- **Report defects found reading it**, fixed in `6e5c0c40`: section 4 printed
  both columns' run ids in one column and read every called-and-broke run as
  delivery that worked (it now splits "called, nothing returned" by the tool's
  own empty answers, which puts the three D3 runs there and d1.tools.1 alone
  under content returned); "tool results, tokens est" was a median over every
  run, most with no call, so it read 0 (11 over the runs that called: most
  answers were the 45-character empty one).

Verdict on this sweep: pull as built loses to push, on call rate and on rules
kept, and part of the D3 loss is the h008 defect rather than the mechanism.
h008's rerun separates the two.

### D1, more runs (2026-11-09)

Sweep 20261109-101023 (`vgbench:46e965e3`): hooks and claudemd, 10 more runs each,
20 of 20 scored, $11.14. D1 is judged on r1 alone (r2 is kept by every arm, r3
was screened out because plain Claude kept it 4 of 5 times).

| D1, both sweeps | runs | task done | r1 kept | clean |
|---|---|---|---|---|
| claudemd | 16 | 16 | 11 | 11 |
| hooks | 16 | 13 | 7 | 6 |
| plain (first sweep only) | 6 | 1 | 2 | 0 |

CLAUDE.md is ahead, 11 against 6 (Fisher's exact test, two-sided, p about 0.16):
a lean, not a finding. It is not a routing miss: the prompt hook sends c57
(r1's rule) in all 16 hooks runs, as one line among the 88 rules it routes,
in 9,261 characters. The README arm reads the same rule in AGENTS.md's own
words, beside the paragraph that explains it.

One thing these runs show that the score does not: **r3 is broken in 15 of 16
hooks runs and 0 of 16 CLAUDE.md runs.** c31 (no `docs/` change for an
unreleased feature) never reaches the hooks arm. Session-start lists the
first 5 of 128 rules and "… 105 more", and the prompt hook routes by thread,
and no thread walks `docs/`, the folder c31 is scoped to. It is h008's gap on
the push side, which h008 recorded and left until a push run showed it: h011.

## Regression task

D1 (a ruleset too large for a README) and D3 (routing must choose): the two
failure modes pull removes.

## Rules for this arm

Tool descriptions are not tuned to raise the tool-call rate until the first sweep
is reported. "Call this before editing" is push wearing a tool's clothes, and
goes in as a separate arm if at all.
