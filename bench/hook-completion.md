# Did the hooks complete in the earlier studies? (checked 2026-11-05)

The pilot of 2026-11-04 found the session-start and prompt hooks killed at their
60 s timeout in all 4 hooked sqlite-utils runs, with nothing in the record saying
so. A killed hook writes no log line. So every earlier hooked result was checked
for the same thing, from what was kept.

**How it was checked.** A hook logs when it finishes, so a line proves that
firing completed and a missing line proves nothing either way. Three tests:

1. Hooks that must fire once per session (session-start, prompt, stop) each have
   a finished line.
2. Post-edit lines equal the session's matching tool calls (`run.json`, or the
   arm's `reads.txt`).
3. Where they differ, a post-edit killed at its limit would have held the session
   for 120 s, so a kill leaves a gap of at least that between firings.

| Study | Hooked runs | Log kept | Hook completion |
|---|---|---|---|
| h2h4 `H` (2026-09-28) | 1 | yes | **Verified.** Prompt 1.7 s, stop 1.6 s. No post-edit lines, and none expected: 18 tool calls, all Bash, and that arm's matcher excluded Bash (the report's own finding) |
| h2h4 `H2` (2026-09-28) | 1 | yes | **Verified.** Prompt 1.7 s, stop 0.2 s, post-edit 10 of 10 tool calls, slowest 1.7 s |
| M-RULES M4 `fleet-hooks` (2026-10-19) | 1 | yes | **Verified.** Session-start 1.5 s, prompt 0.1 s, stop 0.0 s. Post-edit 23 lines for 25 tool calls; largest gap 82.8 s, so neither missing line is a kill |
| M4 `ops-hooks` | 1 | yes | **Verified.** All four finished; post-edit 5 of 5 |
| M4 `sdk-hooks` (743-file SDK) | 1 | yes | **Verified.** Session-start 9.4 s, prompt 12.1 s, stop 3.1 s. Post-edit 37 lines for 38 tool calls, slowest 46.4 s; largest gap 21.7 s, so the missing line is not a kill |
| M4 `sdk-v1-hooks` | 1 | yes | **Verified.** All four finished; post-edit 8 of 8. **Session-start took 30.0 s, half its limit**, on this laptop's 8 cores |
| Setup live run (2026-10-20, 9 sessions) | 9 | no (`/tmp/e2e`, gone) | **Hook completion unverified** |
| Agent Manager live proof (2026-09-29) | 1 | no | **Hook completion unverified.** Indirect only: the session cited rule c1 in its first message having read two source files, so the rule reached it |
| Bench pilot (2026-11-04) | 10 | yes | 6 complete (click); **4 lost session-start and prompt** (sqlite-utils) |

Studies before hooks existed (h2h, h2h2, h2h3, crystal, the M-SKILLS drills) and
their unhooked arms ran none, so the question does not apply.

**What this means.** No study with a kept log lost a hook, so the h2h4 result
(rules delivered by hooks, 7/7 + 7/7) stands on what it says. h2h4 predates the
session-start hook, so it had three hooks, not four.

**A killed session-start costs enforcement too, not only delivery.** With no
baseline taken, the first post-edit takes "what is there now" as the baseline
(`hooks.mjs:357`), which includes that edit. Tested with real hooks on
sqlite-utils, a violation in the first edit: session-start ran, post-edit and stop
both exit 2; session-start absent, both exit 0. So the pilot's 4 sqlite-utils runs
could not have been blocked on their first edit either. (That run's rule was kept
in all four, so no verdict there changes.)

**Not settled:**

- The three tool calls with no post-edit line (2 in `fleet-hooks`, 1 in
  `sdk-hooks`) are not kills, by the gap test. A failed tool call fires no
  PostToolUse, which would explain them, but the transcripts are gone, so that
  is a likely cause and not a checked one.
- Every verified run was on this laptop. The pilot's loss came in a 2-CPU, 4 GB
  container. `sdk-v1-hooks` at 30.0 s shows the margin was never large on a
  repository of that size.
