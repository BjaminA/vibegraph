# Claims audit, before the paper is drafted

2026-12-02. Commit `75f43659` (dev `main`). Phase 0 of the paper brief.

## How this was made

- **Sources:** every file in `bench/hypotheses/`, `bench/LOG.md`, `bench/FINDINGS.md`, the four head-to-head reports (`reviews/h2h`, `h2h2`, `h2h3`, `h2h4`) and `reviews/crystal`.
- **The raw run records** of every bench sweep: `~/.cache/vibegraph-bench/sweeps/<sweep>/<task>/<arm>/<i>/record.json`. These are outside the repository. Each holds the model id, the cost, the oracle's verdict per rule and the score. Every Sonnet figure in parts 2 and 3 was recomputed from them.
- **Part 1's rows** were extracted by three subagents, with the falsifiers quoted verbatim and every row given a file and line. I checked the rows for h006, h012, h013, h019, h020, h023, h025 and h026 myself against the files and the records. The other rows rest on the extraction.
- **"Written before"** is judged from git order (`git log --all`): the falsifier's text against the result's commit. Commit order shows the text came first. It does not show when a run started.

## Part 0. Corrections to what is already public

Four statements in the public README, VISION.md or a hypothesis file are wrong or go beyond the record. They are listed first because they are live now.

1. **"Plain Claude broke a rule it had been given in 1 of 36 runs."** Wrong twice.
   - It is 21 runs and 36 rule-instances: h019 step 3 had 6 runs, h020 had 3 runs holding 18 rule-instances, and h023 stage 1 had 12 scoreable runs.
   - In none of these was the rule given. All three are plain sessions with no agent file.
     - In h019 and h020 the rule was written in the code beside the edit (`h023:13`: "because each rule was written beside the code the edit touched").
     - In h023 the tree stated the rule nowhere.
   - When Sonnet 5.5 *was* given the rule in its context file, it broke it more often. D1, CLAUDE.md arm: r1 broken in 5 of 16 runs (h012 sweep `20261110-122754`, records). The earlier D1 sweeps also show 5 of 16.
   - What the three experiments do show: on those tasks, plain Claude broke a rule it was not given in 1 of 21 runs, because the code or its tests revealed the rule in 2 of the 3 experiments.
   - Files: `README.md` (the measured table), `VISION.md` ("1 of 36 runs").

2. **"10 real mistakes, 2 false blocks."** Wrong.
   - On 0.58.2: 10 blocks, of which 8 were judged a catch and 2 a false block (`FINDINGS.md:41`, `LOG.md:52`).
   - On 0.58.3: 12 blocks, of which 8 were catches, 2 false and **2 unsure** (`LOG.md:55`, `h023:30`).
   - The figure "10 catches" in `h025:13,66` is my error, carried into the README and VISION.md.
   - Every catch was judged by one model session on that project.

3. **"Semgrep caught the same ones."** Too wide.
   - Semgrep (community) was run on set T only: 6 commits from 3 rules (`h025:103`). It found all 6, with 0 of 8 matches false.
   - It was not run on the other 2 catches, which came from a fourth rule and the bulk import set T leaves out.

4. **h026 "the same" / README "No".** Beyond the pre-registered rule.
   - The bars say: "If the export arm opened no export file in more than half its sessions, the result is **uninformative**, whatever the counts" (`h026:53`).
   - Each map arm left the map alone in 15 of 26 sessions (`h026:182`). **By the rule written before the run, h026's verdict is "uninformative".**
   - Splitting out the two questions where the map was always opened is a post-hoc reading (`h026:214`). It can be reported as such, not as the verdict.

Also in the README: "at the same cost a run ($0.86)" for D1. $0.86 is **per clean run** in both arms. **Per run**, hooks were cheaper on that sweep: median $0.51 against $0.58 (`h012:77-78`).

## Part 1. Every pre-registered hypothesis

Model: **S** = Sonnet 5.5 (`claude-sonnet-5-5` in every bench record), **O5** = Opus 5 (`claude-opus-5`), **O5.5** = Opus 5.5, **0** = zero tokens (no model run). "Before" is git order of the falsifier against the result.

| id | hypothesis | falsifier (verbatim, shortened with …) | before? | outcome | sample | model | commit / sweep | file:line (falsifier; result) |
|---|---|---|---|---|---|---|---|---|
| h001 | One result contract replaces 12 local result types | "Any verdict, any exit code or any of the four costs differs before and after." | yes | Inert as predicted; 63 of 63 passes now name what they skipped | fixtures + set K (120 rule instances) | 0 | `dc6ea3dd` | 32; 42-72 |
| h002 | Check facts carry coverage; no verb reads it yet | "Any verdict or cost moves." | yes | Inert | fixtures + set K | 0 | `4dba5988` | 29; 52-59 |
| h003 | Three-valued fact queries: "not linked" is not "absent" | "A false positive stays `violated`, or any verdict moves from `unverifiable` or `pass` to `violated`." | yes | Held: known-good read violated 4/84 → 1/84; recall 21/36 unchanged; one recall loss on a fixture | set K, fixtures | 0 | `709dfbb3` | 50-51; 75-111 |
| h004 | Coverage read moves into the verbs, so every path gets it | "Any verdict or reason on the `check` path moves, or a dispatcher with an unread file in its claim's scope still passes." | unclear (first committed already accepted) | Held; other paths pinned by unit cases only | fixtures, K, K2 | 0 | `d98d0c99` | 49-50; 61-71 |
| h005 | Remove the now-redundant evaluator gate | "Any verdict or reason moves, or a `check-coverage` case through `check` fails." | unclear (as h004) | Inert | fixtures, K, K2 | 0 | `345e5901` | 34; 43-47 |
| h006 | A pull arm (tools the model may call) against push hooks | "…if the tools arm keeps fewer rules than the hooks arm, or the model calls the tools in fewer than half of runs, pull is not the answer… If the tools arm matches the README arm and nothing beats the README, the information is not the bottleneck…" | yes | Falsified: tools called in 16/52 runs; fewer rules kept than hooks; README not beaten on any task | 124 runs, D1-D3 | S | sweep `20261106-225745-d1-d3`, VibeGraph `46e965e3` | 85-89; 135-193 |
| h007 | Build the facts once, not per thread (performance) | "Any difference in `check --json` before and after… Or D1 still aborts at 2 GB…" | yes | Accepted: `check` 7,275 s / 8.61 GiB → 71 s / 0.55 GiB, identical report | 4 trees | 0 | `cedc5d29` | 27; 33-43 |
| h008 | The pull tool reads a rule's stated file scope | "Runs that call the rule tool on core.py and now receive the rules break them at the old rate (3 of 3)…" | yes (same commit as the code, before the sweep) | Accepted: rules broken after a call 3 → 0 | 24 runs (D3) | S | sweep `20261108-173319`, `7fbfcd12` | 29; 39-71 |
| h009 | A `src/` package is a Python import root | "After the change `import click` in a test still carries no resolution, or test threads still do not reach `src/click/core.py`…" | no evidence (committed with its result) | Accepted: click test edges 0 → 315 | 4 parent trees | 0 | `cd06d1b5` | 30; 36-56 |
| h010 | Does a rule slip in a README when it sits ninth of sixteen? | "If `claudemd` among sixteen keeps the rule as often as alone (within one run of eight), the number of rules beside it is not what makes a README fail here…" | yes | First clause fired: claudemd 8/8 alone, 8/8 among sixteen; hooks 8/8 | 24 runs, 8 a cell | S | sweep `20261109-131858-h010` | 26; 28-47 |
| h011 | Post-edit hook pushes a rule scoped to the edited file | "Runs that receive c31 after their docs edit still leave the `docs/` change at the old rate…" | yes | Accepted: r3 broken 4/8 → 0/8 (two-sided p ≈ 0.08); task done 6/8 against 8/8 | 16 runs | S | sweep `20261109-170159-h011`, `4f016356` | 34; 50-65 |
| h012 | Rule block filled scope-first; no repeat of session-start | own: "With c57 in the payload text, hooks runs still skip `run_config.py`'s `__all__` list at the old rate (9 of 16)…"; plan's: hooks ≤ claudemd fires | yes | Own falsifier did not fire (8/16 read the list); **plan's fired: hooks 10/16, claudemd 11/16** | 32 runs, 16 an arm | S | sweep `20261110-122754-h012`, `b7b0e507` | 38; 44-84 |
| h013 | A rule's anchor (file:line) makes the model look, and looking keeps r1 | "If the anchored arm's saw-the-list-before-editing rate does not rise above the hooks arm's 8 of 16… it fires. … the rate rises and r1 kept does not." | yes | First clause did not fire (saw 16/16 vs 7/15); weaker fired (r1 13/16 vs 12/15). Closed, "shown on D1 alone" | 32 runs (31 scored) | S | sweep `20261112-115945-h013`, `58e8ecfe` | 49-55; 93-191 |
| h014 | With no person, VibeGraph + Claude finds the rules a maintainer would write | "Recall under 50% on both repositories…" | yes | hono 0 of 37; D1 never run | 1 run, hono | S | run h014b | 49-51; 86-117 |
| h014 A2 | A 30,000-character harvest window puts enough reachable rules in view | bar: "at least 20 of the 23 reachable reference invariants have a candidate… within the window" | yes (the choice rule was not written before its table: 317) | Bar met 20/23; the agent run then stated 0 of 37 | 1 run, hono | S (by reference) | `vgbench:h014d` | 301, 337; 319-339 |
| h014 A3 | Opening each candidate's place before judging lifts statement | "If Arm 1's median lands under 19 of 37: h014 is recorded as falsified…" | yes (the measure was revised four times during the runs: 412) | Falsified: median 1 of 37 (arm 2: 2) | 6 runs | S (by reference) | `vgbench:h014e` | 359-362; 387-402 |
| h015 | Anchors raise rule kept on a fully pointable rule | "The anchored arm keeps the rule in at most as many runs as the hooks arm: the falsifier fires." | yes (criteria 6-7 added after two candidates were read) | **Not run**: no repository met the criteria | search of 1,000 repositories | (S planned) | none | 42; 74-76 |
| h016 T1 | A real share of written rules sit on a point the IR holds | none written for test 1; decision line "B under 15%…" | yes (pydantic-ai dropped after three repositories' counts were seen: 45) | About 7 of 199 (3.5%), from a judged sample of 30 | 199 rules, 3 repositories | 0 (+ one judge) | `2339a5df` | 41, 118; 47-62 |
| h016 T2 | Derived rules replayed over a year catch more than they drift | "…no kind earns one in test 2." | yes (two TypeScript repositories named after the first two failed: 71) | Falsified: 13 candidates; caught 0, drifted 2, lost 4 | 2 repositories, a year each | 0 | `2339a5df` | 84, 116-118; 90-98 |
| h017 | A skill translates stated intent into a faithful check plus today's verdict | "M2 for checks under 70%, or M3 over one edit or reject per accepted rule." | yes | Falsified: 2 of 19 checks faithful (11%); 3.75 edits or rejects per accepted rule; 2 of 199 faithful overall | 199 rules, 3 sessions, 6 judges | S | `2ea2626f` | 38-40; 85-100 |
| h018 A | Enough written rules name a test that enforces them | "Falsified if A is under 10%, or B catches under 50%." | yes (classification switched after a sample was read: 48) | 94 of 262 (35.9%) | 262 rules | 0 | `bench/bindable.py` | 42-44; 46-61 |
| h018 B | The bound test fails when an agent breaks the rule | same | yes | 6 of 7 decisive caught | 7 decisive of 12 | not stated | `bench/bind_catch.py` | 42-44; 69-93 |
| h019 s1 | The rule index finds the guarding test | "…step 1 under 30% on both finders." | yes | 44 of 59 (75%), median 4 candidates | 59 rules | 0 | `2339a5df` | 113; 34-45 |
| h019 s2 | h018 B holds on a second repository | "…step 2 under 50% caught on openai-agents-python." | yes | 11 of 14 decisive; with h018, 17 of 20 | 14 decisive | not stated | `vgbench-oa:h019` | 113; 53-70 |
| h019 s3 | A bound rule changes the outcome (control first) | decision rule: "0 of 6 broken: … no bound arm is run" | yes | 0 of 6 broken (no agent file; 5 of 6 ran the tests unasked). The blocking arm was not run | 6 runs | S | `bench/tempt_run.py` | 89-92; 94-107 |
| h020 | Binding changes the outcome in the hard case | "…the control pilot breaks 0 or 1 of 18, or the glossary arm does not at least halve the control's broken count." | yes | Falsified: 0 of 18 rule-instances broken in 3 runs; no glossary arm run | 3 runs | S | `bench/hard_case_run.py` | 54-56; 37-45 |
| h021 | Slim test threads cut bytes about 95% with no verdict change | "Thread bytes fall by less than 80%, or `test_reach` / `affected` output changes, or any check passes on a slim thread where the full thread gave another verdict." | yes | Did not fire: 6.84 GB → 442 MB (94%) | 3 repositories | 0 | `881509c4` | 92-94; 37-82 |
| h022 | A rule about a kind of code needs a `where` scope | step 0: "fewer than 10 of 212 rules are kind-shaped with a stating fact" (+ arm falsifiers) | yes for step 0; step 1 had no bar | Step 0: 44 of 212 (route 0, effect 0); closed at step 1 on a criterion no falsifier listed (105) | 212 rules, 2 judges | model judges | results/h022 | 168-175; 31-107 |
| h023 | A live block stops a mistake that would otherwise land | "Stage 1 gives fewer than 6 of 18: the control cannot fail, no arm is run…" (+ four more) | yes | **Stopped by the person for cost** at stage 1: rule broken 1 of 12 (5 void, 1 unusable); falsifier not formally reached | 18 runs (12 scoreable) | not stated | replay on 0.58.3 | 50-56; 70-86 |
| h024 | A project's fix commits give rules the verbs can state | "Step 1 below 5% in both repositories: the source is too thin, the test stops…" | yes | Falsified: 1 of 120 (0.8%); readers agree 19 of 20 | 120 commits | model readers | seed 24; results/h024 | 57-62; 78-105 |
| h025 | The derived list of risky places already held each rule's target | "Fail: fewer than 2 contained, or contained only in a list over 30 items." | yes (tree definition clarified with no list seen: 64) | Failed: 0 of 3 within 30; 1 of 3 at all; lists 265 to 567 | 3 rules, 1 project | 0 | 0.58.4 | 38-42; 82-114 |
| h026 | The export makes Claude answer better or cheaper | wins / same / loses bars, and "…uninformative, whatever the counts" if the map is unopened in over half the sessions | yes (bars); 7 amendment rounds before the run | Right in both runs 6 / 6 / 6; cost 100% / 106% / 109%; **unopened in 15 of 26 per map arm, so uninformative by the rule** | 13 questions, 3 arms, 2 runs | O5.5 | `6bd6d4d3` | 46-53, 70; 171-233 |
| h028 | Naming the governed place in a context file keeps the obligation; VibeGraph's channel adds to it | "…falsified if CP breaks the primary obligation in at least as many runs as C, minus 1." / channel adds "only if HA breaks it in at least 3 fewer runs than CP" | yes (`54dad9e4` before the sweep) | **Not falsified**: primary broken C 6/16, CP 0/16, HA 0/15 (Fisher one-sided p = 0.009, C against CP, added after the run); **the channel adds nothing** | 48 runs (47 scored) | S | sweep `20261202-143718-h028` | 59-63; 77-118 |
| h029 | A context file VibeGraph wrote into the maintainers' file beats the original, and a stale hand pointer | "…falsified if T's primary breaks are at least C's minus 2." | yes (`af9f7d00` before the sweep) | **Not falsified**: primary broken C 8/15, S 1/15, T 0/16 (Fisher one-sided p = 0.0008, added after the run); T against S: no difference shown. T carried a resolver defect (~19 KB of noise), noted during the sweep | 48 runs (46 scored) | S | sweep `20261204-124710-h029` | 62-68; 83-110 |
| h030 | A context file VibeGraph writes whole (rules + code) stands in for the maintainers' file; the code-derived part alone helps | "Falsified if G's clean runs are at least 3 below M's"; uninformative if M under 3; B "matches no file" at 5 or fewer of 16 | yes (`66f992ad`), with two later changes recorded: the 32 KiB cap lifted by the person after a D1 size was seen, and a second M batch decided after the result | **First reading uninformative** (M 2/16, under 3; G 13/14). **Second M batch** (decided after the result) 5/16, so **G beats M** by the rule (Fisher p = 0.0008, after the run). D3 tie 16/16. B 6/16, at the threshold, not distinguishable from the plain record (p = 0.22) | 97 runs (94 scored) | S | sweeps `20261207-104002-h030`, `20261207-155357-h030-m2` | 137-151; 76-115 |
| T1 | An anchor on a pointable registry raises rule kept | "Kept in at most as many anchored runs: the falsifier fires." | yes | 16/16 both arms: "uninformative" (the control never failed) | 32 runs | S | sweep `20261113-185045-t3` | tier3:20; 91, 100 |
| T2 | Pull by stated scope delivers a folder rule | read rule (never-asked if no call) | yes | never-asked: 8/8 kept, no run asked | 16 runs | S | same | tier3:32; 92, 98 |
| T3 | Push at a `deploy/` edit makes runs revert | read rule | yes | Holds: 5 of 5 reverted vs 0 of 3; kept 8/8 vs 5/8 | 16 runs | S | same | tier3:44; 93, 96 |
| T4 | An explicit `package-dir` root links calls | read rule | yes | Holds; found a `callers-only` false pass | 0 | 0 | `ffb21f3b` | tier3:54; 68-77 |
| T1b | An anchor helps when the registry is far from the edit | control guard: "If all 4 keep r1, the control cannot fail here…" | yes | Guard fired: 4/4 kept; anchored arm not run | 4 runs | S | sweep `20261115-123515` | tier3:113; 121-125 |

**Not a hypothesis file, but in the record:**

| study | design | outcome | sample | model | file |
|---|---|---|---|---|---|
| h2h | orchestrated against plain, task with stated requirements | 10/10 both; plain 40 s / $0.36, orchestrated about 530 s | 1 an arm | not stated | `reviews/h2h/REPORT.md:26-34` |
| h2h2 | rules the code does not reveal | orchestrated 7/7, plain with rules on disk 7/7, blind 6/7 | 1 an arm (+ samples 3-7 of the orchestrated arm) | O5 | `reviews/h2h2/REPORT.md:28-39` |
| h2h3 | six arms, H1-H7 pre-registered in `HYPOTHESIS.md` | every arm 7/7 + 7/7 except Cc (6/7) | 1 an arm | O5 | `reviews/h2h3/REPORT.md:24-40, 154-160` |
| h2h4 | hooks against rules on disk and against orchestration | H2 7/7, 163 s, $1.19; Cd 6/7, 214 s, $1.43; orchestrated 7/7, 2,346 s, $12.08 | 1 an arm | O5 | `reviews/h2h4/REPORT.md:3-36` |
| crystal | the packaged CLI, plain Claude with the export | 7/7 + 7/7 | 1 an arm | O5 | `reviews/crystal/REPORT.md` |
| field replay | 13 ratified rules over 122 past commits | 0.58.2: 10 blocks, 8 catches, 2 false; 0.58.3: 12 blocks, 8 / 2 / 2 unsure; 13 of 13 deliberate breaks read violated | 1 project | one model judge | `FINDINGS.md:38-62`, `LOG.md:52,55` |

**Notes on the record itself**
- **Stale status lines.** Nine files carry one that no longer matches their result: h006, h007, h014, h015, h016, h018, h019, h021 and regression-tier3. The paper must cite results, not status lines.
- **Changes after data was seen**, each recorded in its own file:
  - h016 dropped pydantic-ai.
  - h016 named two repositories after the first two failed.
  - h018 changed its classification after reading a sample.
  - h014 A3 revised its measure during the runs.
  - h022 closed on a criterion no falsifier listed.
  - h026's "informative" split.
- **Results that rest on a model judge:** h014, h016 T1 (precision), h017 (all three measures), h022, h024, h026 (grades and the review of the refined map), and the field replay's catch-or-false labels.

## Part 2. Your rough framing

1. **"With Sonnet and hooks VibeGraph made Claude a more effective coder."**
   - **SUPPORTED against no rules. CONTRADICTED as an advantage of VibeGraph.**
   - On Sonnet 5.5, hooks against plain (no rules), from the records:
     - D1, first sweep, r1 kept and task done: 4/6 against 0/6.
     - D2: 8/8 against 0/8.
   - Against a CLAUDE.md holding the same rules:
     - D1 re-run: 10/16 against 11/16.
     - D2: 8/8 against 8/8.
     - D3: 11/12 against 12/12.
     - D1 before the h012 fix: 6/16 against 11/16.
   - The gain is the rules reaching the session, which a CLAUDE.md does equally.
   - Files: `h006:135-193`, `h012:71-84`, `LOG.md:10,13,24`; records of sweeps `20261106-225745-d1-d3`, `20261109-101023`, `20261110-122754-h012`.

2. **"It used fewer tokens."**
   - **CONTRADICTED on the main record**, with two exceptions that must be stated beside it.
   - Contradicted:
     - The D1-D3 records on one image (158 runs): per clean run, claudemd $0.33 against hooks $0.37 (`LOG.md:20`).
     - D2 per run, from the records: hooks $0.099 against claudemd $0.071 (+40%).
   - Exception 1, the h012 re-run:
     - Per run, hooks were cheaper: median $0.51 against $0.58; mean $0.537 against $0.593.
     - Per clean run, they were equal at $0.86.
   - Exception 2, h2h4 (Opus 5, one sample):
     - H2 cost $1.19 against Cd's $1.43.
     - Cd was "rules on disk, unopened", not a CLAUDE.md arm.
   - The record gives dollars, not a token comparison. Tokens are in the run records, but no hypothesis was registered on them.

3. **"With Opus it is equivalent to writing a good CLAUDE.md."**
   - **Weak support, on one sample, and not a CLAUDE.md.**
   - On Opus 5 the arms where the rules were in prose all scored 7/7 + 7/7, alike with VibeGraph's arms:
     - h2h2 B: constraints on disk plus hinting docstrings.
     - h2h3 B, C and D.
   - Each was one run per arm on `examples/fleet-telemetry`, an example this project wrote together with its rules.
   - No Opus arm was a CLAUDE.md holding the rules: h2h3's comparison arms carried the rules in a README or a file on disk.
   - The well-measured tie (16 runs an arm) is Sonnet 5.5.
   - Files: `reviews/h2h2/REPORT.md:28-39`, `reviews/h2h3/REPORT.md:24-40`.

4. **"VibeGraph's init lets you write a good CLAUDE.md."**
   - **UNTESTED as stated.**
   - `init` writes a pointer block to the export, not a context file.
   - The closest test: h2h3 arm D and the crystal drill, a CLAUDE.md pointer plus the export.
     - Both kept 7/7 + 7/7, the same as the README arm, on Opus 5, one run each.
     - The rules inside that export were stated by people for the example, not generated.
   - No experiment compares a context file VibeGraph generates against one a maintainer wrote.

5. **"The IR JSON has helped Claude debug certain issues."**
   - **UNTESTED. The one related measure says the JSON was not opened.**
   - No file in `bench/` or `reviews/` records the IR JSON helping a debugging task.
   - h2h3 arm D had the export on disk and opened 6 files, all prose, none of the JSON. That is why `--with-ir` is off by default.
   - h026's map arms left the export unopened in 15 of 26 sessions.
   - If this is an experience of yours, the paper can report it only as an anecdote, with h026 named beside it.

## Part 3. What you believe the record shows

1. **The one win was h2h4, on Opus 5, one sample per arm, and the baseline never opened its rules file.** **Confirmed.**
   - `claude-opus-5`, CLI 2.1.278.
   - H2: task 7/7, constraints 7/7, 163 s, $1.19.
   - Cd: task 7/7, constraints 6/7, 214 s, $1.43.
   - Cd: "0 reads under `.vibegraph/`".
   - **Add:**
     - Nothing pointed Cd at the rules file (no CLAUDE.md). So this compares rules delivered against rules not delivered, not hooks against a context file.
     - The task and its rules were written by this project.
     - The blocking path never fired in it (`h2h4:58-60`).
   - File: `reviews/h2h4/REPORT.md:3,31-33,48,58`.

2. **The ties were on Sonnet 5.5: D1 10/16 against 11/16, D2 8/8 both, D3 11/12 against 12/12.** **Confirmed, with two details.**
   - D2's CLAUDE.md arm came from a different sweep (`20261109-131858-h010`) on the same image (`46e965e3`). The D1-D3 sweep has no CLAUDE.md arm on D2.
   - D1 is scored on r1 alone. The records' `clean_success` also counts r3, which h006 screened out. On D1 the two definitions differ.

3. **Hooks cost more, not less: $0.37 against $0.33 per clean run; $0.11 against $0.07 on D2, where hooks-noblock was $0.08.** **Mostly confirmed. One figure corrected, one exception.**
   - $0.37 / $0.33: `LOG.md:20`.
   - D2, recomputed from the records (mean per run): hooks **$0.099** (not $0.11), CLAUDE.md $0.071, hooks-noblock $0.076.
   - The exception: on the h012 re-run hooks were cheaper per run and equal per clean run (part 2, item 2).
   - Say "cost the same or more", not "more".
   - **Also from D2:** hooks and hooks-noblock both kept the rule 8/8. On the one task where blocking can be switched off by itself, **blocking changed no outcome and cost more per run.**

4. **No arm ran on both models, so there is no measured model gradient.** **Confirmed, and stronger than stated.**
   - Every bench sweep is `claude-sonnet-5-5`.
   - h2h2, h2h3, h2h4 and crystal are `claude-opus-5`.
   - h026 is Opus 5.5.
   - h2h's model is not stated.
   - No task ran on two models (corrected 2026-12-10, below: the region task also ran on Sonnet 5), and Opus 5 and Opus 5.5 are themselves different models.

5. **h026 found no gain from the map on ten closed questions, and the model ignored it in 15 of 26 sessions.** **Figures confirmed. Verdict corrected (part 0, item 4).**
   - By the pre-registered rule the result is "uninformative", not "no gain".

6. **Every claudemd arm used human-written rules.** **Partly right.**
   - No arm used a context file VibeGraph generated. But the rules' authors differ:
     - D1: rules from the repository's own `AGENTS.md`, written by its maintainers.
     - D2 and D3: rules constructed for the bench ("No Click maintainer wrote it", `bench/corpus/d2-cmdline-type/why-not-inferable.md`).
     - h2h2-h2h4: rules written by this project for its own example.

## Part 4. Your section 4 and 5 points, checked

**Section 4:**

- **"The gate had almost nothing to catch: 1 rule broken in 36 runs of plain Claude given the rules."** **Wrong** (part 0, item 1).
  - What the record supports: plain Claude without the rules broke a rule in 1 of 21 runs on those tasks.
  - The direct test of blocking: D2, hooks against hooks-noblock, 8/8 each.
  - The D1 rule had no check, so the gate could not act on D1's breaks.
- **"The check catches real mistakes (10, with 2 false blocks) and a free tool caught the same ones with none."**
  - **Wrong on the count:** 8 catches, 2 false, 2 unsure.
  - **Too wide on the tool:** Semgrep was run on the 6 catches of set T only.
- **"Automated rule discovery failed on five approaches."**
  - **The five are in the record:** h014, h016, h017, h024, h025.
  - **But h017 is not discovery.** It translated rules a person had already written into checks. Call it "translation".
  - **And h025 is not discovery either.** It tested whether a derived list held the targets of known rules. Call the set "finding or translating rules".
- **"Structural rules reach a small minority of real fixes."** **Supported:** 1 of 120 expressible, 14 structural with no verb, 105 not structural (`h024:78-105`). "Values, logic and text" is your gloss; the file classes them only as "not structural".
- **"An exported map did not improve…"** **Reword** as "uninformative by its pre-registered rule; on the ten, 6 / 6 / 6".
- **The lead (7 wrong claims against 1 and 2).**
  - **Confirmed:** `h026:222-227`.
  - **One correction:** one of plain's 7 is the answer-key fault, so the file says 5 on the architecture question.

**Section 5, the four methodology findings:**

1. **A hook log that recorded routed rules as sent.** **In the record:** `LOG.md:18-19`, `h012:17`, `CHANGELOG.md:352-360`.
   - It affected the D1 hooks results from 6 to 10 November. It made budget-cut rules read as delivered, so D1's hooks failures read as `model-ignored`.
   - It was found by replaying the hooks byte for byte. "A week" fits.
2. **A gating verb that passed on code it never read.** **In the record, with a correction.**
   - The field replay found that `import-only` passed over loads written as an assignment or through `createRequire` (`LOG.md:52-53`, PR #41).
   - The defect was in **which expressions counted as an import**, not a call.
   - A separate `callers-only` false pass was found by T4 (`regression-tier3:77`).
3. **The agent could escape a block by proposing a narrower rule and ratifying its own proposal.** **In the record:** `h014:74`, autonomous mode, `constraint accept` lifted.
4. **A killed session-start hook silently disabled enforcement.** **In the record:** the pilot, `LOG.md:8`.
   - On sqlite-utils the session-start and prompt hooks were killed at their 60 s timeout in all 4 hooked runs, and nothing recorded it.
   - Also `bench/hook-completion.md`.

## What must change before drafting

1. **Your decision:** correct the public README and VISION.md (part 0, items 1 to 4 and the $0.86 line), and h025's "10 catches". I recommend doing it now, before the paper, because they are live.
2. **The paper's results section takes the corrected statements**, not the brief's wording for "1 in 36", "10 catches", "the same ones" or "did not improve".

## Corrections, 2026-12-10

A scan of every Opus run on the region task, asked for by the author, found three statements in the draft that the record does not support. All three are fixed in the paper.

1. **"Seven rules" on Opus 5.** There were five stated rules in h2h2 and six from c6 on. The seven are the checker's lines over the first five; c6 is not among them. Counting c6 from the result trees (`h2h3:75-89`, `h2h4:30-36`), the sessions without the rules broke one or two rules, not one.
   - Single sessions with the rules, every rule kept: h2h2 B; h2h3 B, C (it read the README), D; crystal Dp, Dq; h2h4 H, H2. Whether h2h2 B opened its file is not recorded.
   - Single sessions without them: h2h2 C (c3); h2h3 Cb (c6), Cc (c3, c6); h2h4 Cd (c3, c6).
   - Orchestrated runs, left out of that count: with the rules, h2h2 samples 1, 4, 5, 7, h2h3 A and h2h4 A passed all seven checks, and samples 3 and 6 broke c3. Without them, the three skill drills on this task (`off`, `boundary-integrity`, `repetition-cost`) passed all seven.
   - Two cut runs are not counted: crystal `Dq-cut` and the first pair of drills, both ended by the account's session limit.
2. **"No task was run on more than one model."** The region task also ran on Sonnet 5 (`reviews/m-rules/HOOKS.md`), with a different rule set. The session without rules passed 6 of 7 checks and broke c3; the two with them passed 7 of 7.
3. **"Sessions without the rules kept them in none of the runs."** On D1 the 0 of 6 is task done and rule kept. Two of the six kept the rule and left the task unfinished (`sweeps.json`, sweep `20261106-225745-d1-d3`). The five screening runs per task (`bench/screen.md`) are not results and were not disclosed; the method section now says so.

A second pass the same day found the second statement still standing in section 9 (twice), the first two in `paper.md`, and the first in the README's table. All are corrected.

4. **"Every arm that kept the rules received text a person had written."** Sections 6.2 and 8 said this. The rules of D2 and D3 were written by a Claude session working to a brief, as the method section states and `bench/corpus/d2-cmdline-type/rules.json` records ("constructed for the bench, no human source"). Both sections now say so, and section 6.2 sets the two kinds of rule side by side without ranking their authors: the tasks differed, and only Claude's rules named the files they governed.
5. **"14 were structural but beyond any verb."** h024's judges were given six verbs (`bench/h024_judge.md`), not every verb VibeGraph has, and were not told of `import-only`'s `runsIn` option. Section 5.4 and Table 10 now say six, and give the count with that option (at most 5 of 120). Section 5.4 is rewritten with a new figure (`scripts/make_fixes_figure.py`); `fig3-fixes` is now used only by `paper.md`.

## Corrections, 2026-12-25 (the paper's rewrite)

Falsifiers, counts and recorded readings are unchanged. These correct labels and wording.

- **p-values.** The paper now gives two-sided Fisher tests only. h028: 6 of 16 against 0 of 16 is p = 0.018 two-sided (0.009 was one-sided). h029: 8 of 15 against 0 of 16 is p = 0.0008 one-sided or two-sided, so that figure stands. h030, code-only file against no file: the clean counts, 6 of 16 against 2 of 11, give p = 0.40. The 0.22 printed in h030 belongs to the counts of runs that kept r1 (12 of 16 against 5 of 11).
- **h028, clean runs.** 10 of 16 against 15 of 16 is p = 0.08. The paper now reports it beside the pre-registered measure.
- **h016 test 1.** "Extrapolated from a judged sample of 30" is wrong. The matcher flagged 30 of 199 and the judge read all 30 and accepted 7.
- **h025.** The lists were not ranked. The bar was a list of at most 30 items; the lists held 265 to 567.
- **The control on D1 drifted.** The maintainers' file broke the main obligation in 10 of 32 runs before December, 6 of 16 in h028, 8 of 15 in h029 and 24 of 32 in h030. The pooled "38 of 63" uses only the last three, and is no longer the paper's headline.
- **The Opus sweeps are not hypothesis files.** `bench/plans/opus-delivery.json`, `fleet-region.json` and `opus56.json` were each written before their runs, with the reading fixed. On D1, Opus 5.6 kept the rule unaided in 8 of 8 runs, so that plan's falsifier fired there.

### Second cold review, same day

A second fresh reader compared the paper with itself. Checked against `bench/results/sweeps.json`, the oracle and the hypothesis files:

- **Fixed.** "Rules work where the model does not infer them" did not hold on D1 with Sonnet 5.5: on the main obligation, no file broke it in 6 of 11 runs, the maintainers' file in 24 of 32 (p = 0.26). The paper now says "on two of three tasks" and states that the rule cannot be shown to help there without its place.
- **Fixed.** The screen's five runs are used in one result (the no-file comparison in 4.4); Table 3 had said none.
- **Fixed.** The stale-line arm of h029 also changed the place and nothing else: 1 of 15 against 8 of 15, p = 0.014.
- **Fixed.** The regression tasks' other outcomes are now reported, h011's repeat (8 of 8 against 5 of 8) included.
- **Checked, stands.** "10 of 32" before December is the same measure as the later counts (2, 3 and 5 breaks of the export list). "Ten failed hooks runs" is nine breaks of the judged rule and one of another cut rule. The oracle tests the list before the import test, and no counted run failed on anything ahead of the list, so "broke the main obligation" hides no break.

### h031, same day

- **The clean-run gap in h028 (p = 0.08) is settled by a new, larger sample, not by adding to the old one:** 7 of 24 against 24 of 24. h028's own figure still stands and is still printed.
- **"No arm used places found by a text search" is no longer true.** Two did. The pre-registered reading is *not distinguished*, so the paper does not say VibeGraph beats a search. The clean-run p-values (0.02, 0.007) are secondary and labelled so.
- **The pooled count is now 54 of 87 against 0 of 70** (h028 to h031).
- **The drift.** An earlier draft called machine load the weakest theory. h031 reverses that: load is the one known change that tracks the failures, though confounded with date.

### Third cold review, same day (a referee and a numbers audit, after h031)

- **Fixed: a wrong setting.** h028 went from two sessions at once to three after 5 runs, so the load split is 10 of 34 against 54 of 85 (p = 0.001), not 16 of 48 against 48 of 71.
- **Fixed: one measure, two definitions.** "Looked first" mixed h013's two registered markers with a later set of three. Every row now uses the two. No direction changes.
- **Fixed: an argument the tool does not support.** The paper said a parser's best case is a rule with no searchable word. VibeGraph also starts from a name (`rule_anchors.ts`), so it would find nothing there either. Said now, and the missing step is named as not built. The larger-codebase argument now says it holds only once the task is known.
- **Fixed: a comparison that favours VibeGraph.** Its places in h031 were chosen with the task known; the search's were not. Said beside the result and in the limitations.
- **Fixed.** Discards of h028, h029 and h030 listed in full; 24 pilot runs, not 22; "needed no telling" narrowed to the tested rule.
- **Kept.** The margin of 4 in 16 stands as fixed, with "inconclusive, not equal" added.

### Older counts traced to raw data, same day

Each mismatch was found by one session and checked again in the raw files by another.

- **Fixed: h017 had five model judges, not six.** Five answer files exist; the sixth judge that day graded h016. The counts are unchanged. Rows above that say six are wrong.
- **Fixed: h018's bound test caught 6 of 6, not 6 of 7.** In the seventh run (I71) pytest crashed and recorded no test, and the harness read that as a miss. All six are in one repository. This favours the idea, and is an after-the-fact reading. The combined figure with h019 step 2 (17 of 20) has the same slip; the paper does not cite it.
- **Fixed: the engine without rules.** It kept every rule in three of three, but passed every check in two of three: one failed a task check (`reviews/skills/drills/PROTOCOL.md`).
- **Tightened.** h014's 37 items were drawn by a model from the maintainers' text. h015 scanned 327 of 1,000 repositories. At most 8 of h020's 18 cases involved an edit. Two of h023's six mistakes had no scoreable run.
- **Matched on a recount:** h014, h015, h016, h017's tallies, h019, h020, h024, h026, ten of twelve Region sessions on Opus 5, and the outside figure 33 of 184.
- **No raw record in the repository:** h023, h025, two of the twelve Region sessions, six of the engine's eight runs with rules and its three without. The appendix says so.

### h032, 2026-12-26

- **"A text search came close" is no longer the claim.** Given the task, a search matched VibeGraph: 0 of 24 each. The registered reading is *no advantage found*. The search was the best of seven tried with the answer known; the paper says so.
- **"One model" is no longer true of the place result.** Haiku 5.5: 6 of 17 against 0 of 19 (p = 0.006). 12 of 48 runs timed out and have no score; the paper gives their diffs and the case in which the result fails.
- **"One task" still is.** D3, reworded to name no place, had no room on either model.
- **The control fell back to 4 of 12.** Pooled on Sonnet 5.5: 58 of 99 against 0 of 94. h032 ran three sessions at once with a low rate, which weakens the load theory.
- **Fixed: three Opus 5.6 discards were not sleep.** The harness summed small clock corrections. No result changes.
- **The Haiku screen's decision rests on discards read as valid** (4 of 8; 2 of 6 without them). The appendix says so.

### Fourth cold review, 2026-12-26 (a referee and an independent recount, after h032)

Every h032 count and p-value matched the raw runs. Fixed:

- **"Telling the agent to search did not help" was too strong.** Registered: it did worse than named places. Only 7 of 24 runs followed it, and all 7 kept the obligation.
- **The search was the best of seven, and four of the seven missed the file.** Now said in the abstract and the results. Both arms are at zero, so equality is not claimed.
- **The tools arm (h006).** 16 of 26 runs called no tool, but 11 of those opened the rule file on disk. The paper had said they never fetched the text.
- **Disclosed:** a finished Haiku run lost to a pause; both pauses; the hint left in D3's rule r15; 11 of h029's discards were probably the clock fault.
- **Narrowed:** "two tasks" is two of three; 0 of 94 includes 14 runs with VibeGraph's own file; the Haiku worst case is in the limits.
- **Fixed:** section 3.6 still said 814 runs and Sonnet only.

### Revision, 2026-12-27

- **Fixed: the search was the best of eight rankings, not seven.** The count of words in backticks (rank 12) had been left out of the table. The paper now says what the search does in plain words, and the appendix gives all eight. `bench/h032_search.py` reproduces them.
- **Title changed** to "VibeGraph: Guiding Coding Agents with Stated Rules Anchored to a Code Graph".
- **Added: the promise study (section 5.4).** Exploratory. All counts were recomputed from the private run records: 304 feature runs over seven sweeps, 70 bug runs, and the screens. An earlier draft said each project had 32 to 39 promises; the files hold 39, 32 and 9. An unfinished sweep (19 of 32 runs, stopped because the hook missed shell edits; 2 of 7 against 2 of 12) is not in the figure.
- **Not claimed: that most bugs are of the kind a promise reaches.** One reader found 23 of 120 real fixes (19%); a second, on 40 of them, found 12 where the first found 8. For bugs the promise did not separate from one general sentence.
- **Hooks and a file: still "no advantage found".** The discussion reads this as evidence that the words matter more than the channel, and says that is conjecture.

### Fifth cold review, 2026-12-27 (a referee who recounted the promise study)

Every count and p-value it recomputed matched. The faults were in what we concluded from them. Fixed:

- **"The request was the best place" compared unlike things.** The 13 of 16 arm held one promise chosen by hand; the hooks sent a group VibeGraph chose. With the same group: 6 of 16 in the ticket, 1 to 4 by hook (p = 0.08 at best). Placement and choice are not separated.
- **"The content did the work" did not follow.** The promise and the general sentence differ in place too. The clean contrast is 6 against 1 of 16 (p = 0.08).
- **The best case is now said** in the abstract, both summary tables, the introduction and the conclusion.
- **Results that had been left out are in:** the skill with its promise on bugs (7 of 10), the whole list on bugs (4 and 4 of 10), ten trap bugs (nine fixed by the ticket alone), and the stopped hook batch.
- **p-values:** runs of one task are not independent. By task, seven of eight improved and none got worse (sign test, p = 0.016).
- **"Did as well" is now "no advantage found"** for hooks against a file and for search against the graph.
- **"One fix in five against one in 120" is withdrawn as a comparison.** The two counts ask different questions.
- **What sessions did at the first-step hook was misreported.** They took the promise up and met it only in part.

### Submitted to arXiv, 2026-12-27

- **The abstract was rewritten before submission.** It says what VibeGraph is in plain terms, gives the promise result its own sentence, and states hooks against a file as "no difference found", not as equal. No count changed. The control's drift is no longer in the abstract; it stays in the limitations and Appendix C.
