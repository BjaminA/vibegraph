# What a structural map and checked rules did for a coding agent: a pre-registered, mostly negative result

**Ben Allott**

Draft, 2026-12-02. Target: arXiv cs.SE.

**Superseded.** The current text is `paper.tex` and `sections/`. This file is the first Markdown draft. Its Opus 5 and model statements were corrected on 2026-12-10 (`claims-audit.md`); nothing else was brought up to date.

## Abstract

We built VibeGraph on a hypothesis: a coding agent becomes a better coder if three things hold.

- Its work is grounded in an intermediate representation (IR) of the codebase.
- The rules a team states are checked against that representation on every edit.
- The project's objective is kept in front of it.

We then tested the hypothesis with pre-registered experiments, each with a falsifier written before its run. The agent experiments used Claude Code on three models:

- **Opus 5**, in four head-to-head studies on an example we wrote (September 2026);
- **Sonnet 5.5**, in the bench sweeps on tasks from four public repositories (November 2026);
- **Opus 5.5**, in the map study on a private project (December 2026).

One task ran on a second model, Sonnet 5, with a different set of rules, so nothing here compares models. Studies that ran no agent used further public repositories.

Most of the hypothesis did not hold.

- **Delivery.** Rules reached the agent through any channel, the code included, and how they arrived did not matter: on Sonnet 5.5, VibeGraph's hooks tied with a plain `CLAUDE.md` on three tasks, at the same cost or more. A rule stated in a file was still broken in 5 of 16 runs; keeping it went with reading the code it governs.
- **Blocking.** Blocking a violating edit was not shown to change an outcome.
- **The check.** It found real mistakes in one project's history, and a free static-analysis tool found the same ones where the two were compared.
- **Finding rules.** Five approaches to finding or translating rules automatically failed.
- **The map.** On Opus 5.5, an exported map of the code was left unopened in most sessions, so its own test is uninformative about it.

One thing did help. On the one task where a context file alone often failed, adding a single line that names the place in the code a rule governs took breaks of that obligation from 6 of 16 runs to 0 of 16. VibeGraph's hooks, carrying the same pointer derived by the tool, scored 0 of 15: the channel added nothing. One task, one rule, one model. This leaves a narrower role for a structural tool, which we state as a hypothesis, not a result: finding those places for the rules a person states, and keeping them current in the context file.

We report each result with its sample, which is small throughout. We also report four defects in our own instrument that would have silently changed results, and how each was found. The record, negatives included, is public. Every arm that worked delivered rules as text a person wrote. A body of 2026 work on context files reaches compatible findings, and we place our results beside it and list what stays open.

## 1. Intent

AI coding agents read code well. What they cannot read is what a team knows and the code does not show:

- the incident behind a rule;
- how an in-house platform behaves;
- what the project is for.

That knowledge sits in people's heads, in a wiki, or in a context file the agent may not open.

VibeGraph was built on a hypothesis about closing that gap. **An agent becomes a more effective coder if:**

1. its work is grounded in a deterministic representation of the codebase (which functions call which, what each entry point reaches, where data is read and written);
2. the rules a team states are checked against that representation on every edit, and an edit that breaks one is stopped;
3. the project's objective stays present in the agent's context.

Each part has a plausible mechanism:

- A map should help the agent answer questions about a large system without reading all of it.
- A check should catch what a model overlooks, at no token cost.
- A block should stop a mistake before it lands, rather than leave it to review.

We state the hypothesis as it was held. It was not a strawman: we built the tool over seven months on it, and we expected the experiments below to support it.

## 2. What was built

VibeGraph keeps three layers apart.

- **Derived:** what the code is.
  - Six language frontends (Python, TypeScript, bash, C++, Rust, SQL) parse source into an IR of structural paths.
  - From the IR, scripts trace each entry point forward as a *thread* across files, and write a per-thread *contract*: data in and out, external effects, and where static knowledge ends.
  - They also build an architecture map of processes, tools and the protocols between them.
  - All of this is deterministic and costs no model tokens.
- **Stated:** what the code must do. These are rules written in English, each optionally with a *check*: a verb over IR facts.
  - `callers-only`: only these files or functions may call a target.
  - `import-only`: only these files may import a module.
  - `calls-through`: every caller of a target also calls a guard.
  - Seven more cover layering, ordering, loops, failure handling and similar.
- **Planned:** what the code will become. This layer played no part in the experiments below.

![VibeGraph's architecture map of a made-up four-language example](figures/arch-map-fleet.png)

**Figure 1.** VibeGraph's architecture map (Overview lens) of `examples/fleet-telemetry`, a made-up example this project wrote: a Python Flask API, a TypeScript Express gateway, bash operations scripts and a C++ command-line tool, 32 source files. The solid boxes and the edges are derived from the IR with no model call. The boxes on the left and in the middle are the code's entry points, clustered by framework family; the boxes on the right are the tools the code leaves the project through. Each edge carries the protocol read from a fact (HTTP, SQL, SSH) and, where known, whether it reads or writes, with a count of call sites. The dashed regions are deployment and trust groups, and the box names, *proposed* by one Claude Code call after Propose groups was pressed. Each group must cite something the model was shown; a group with no citation is marked INFERRED, and the gate refused 13 items. A proposal is used nowhere until a person ratifies it, and this one is not ratified. The left rail lists the threads by kind. The export carries the same map as text (`architecture.md`); that is the form the study of 4.6 used, on a private project that is not shown.

Every check returns one of three verdicts: `pass`, `violated` (naming the offending file and call), or `unverifiable`. **`unverifiable` is never counted as a pass.** A pass also states what it could not follow.

Four Claude Code hooks connect the layers to a session:

| Hook | Kind | What it does |
|---|---|---|
| Session start | delivery | gives an orientation and the stated rules |
| Prompt | delivery | routes the prompt to the threads it names, and adds their contracts and rules |
| Post-edit | gate | re-checks every rule after each edit; a new violation of a gating verb stops the edit with the rule and its reason |
| Stop | gate | checks once more before the turn may end |

Figure 2 shows the terms used in the rest of this paper on one thread of the example in Figure 1.

![VibeGraph's terms on one thread of the made-up example](figures/vocabulary.svg)

**Figure 2.** The paper's terms, on the thread of the Python API's `POST /ingest` route in `examples/fleet-telemetry`. *Derived:* the route is the thread's *entry point* (its seed), and the thread follows its *steps* across files. A *funnel* is a project module that wraps a tool, and the rest of the code reaches the tool through it. A *data boundary* is a call that leaves the project; it carries its effect (a `db` write, `http`) and the tool it leaves through. A call that is decided at run time is *dynamic*: VibeGraph says so and does not guess. Each call is an *IR node*, addressed by its structural path and not by a line number. The *contract* is the thread written out for a reader (one line shown, abridged). *Stated:* rule c1 in English, its *check* (a verb over IR facts) and its *verdict*. The *anchor* is the place in the code that the rule governs, the kind of place the one line added in h028 (4.7) names. *Delivered:* the four hooks, or the same text in a context file. The names, the node id and the verdict are the example's own; the figure is drawn by `paper/scripts/make_vocab_figure.py`.

## 3. Method

The bench is in `bench/` (`bench/README.md`, `bench/PROPOSAL.md`).

**Pre-registration.**
- Each change or claim gets a hypothesis file in `bench/hypotheses/` before its run. The file holds the mechanism, a prediction and a falsifier.
- Results are appended to the same file, and the falsifier is not edited afterwards.
- A dated log (`bench/LOG.md`) records each run.
- We judged "before" from git order: the falsifier's commit against the result's. Git order shows the text came first. It does not show when a run started. The claims audit (`paper/claims-audit.md`) records, per hypothesis, whether the order holds and every change made after data was seen.

**Independent oracles.** Each task has an oracle that decides whether the task was done and whether each rule was kept (`bench/README.md:4`).
- The oracle shares no code with VibeGraph.
- Scoring with the tool under test would be circular. If VibeGraph's checker missed a kind of violation, it would also score that violation as kept, and the tool would look better exactly where it is blind.
- VibeGraph's own verdict is recorded beside the oracle's, never used in its place.

**Paired arms.** Arms differ in one thing, on the same task, tree and prompt:

| Arm | What the session has |
|---|---|
| `plain` | no rules |
| `claudemd` | the rules in a context file |
| `hooks` | VibeGraph's hooks |
| `hooks-noblock` | the hooks with blocking switched off |
| `tools` | the same content as tools the model may call |
| `hooks-anchor` | the hooks, with each rule's place in the code attached (h013, h028) |
| `claudemd-pointer` | the context file, with one line naming the rule's place in the code (h028) |

**Isolation and discards.**
- Each run is a fresh Claude Code session in a Docker container, at a pinned repository commit, on a pinned Claude Code version, with fixed CPU and memory.
- A run that is truncated (an API error, the account's limit, a host that slept) is discarded, not scored. The harness classifies truncation from the session's own stream.

**Models.**
- Every bench sweep used Sonnet 5.5 (`claude-sonnet-5-5` in every run record).
- Three earlier head-to-head studies (`reviews/h2h2` to `h2h4`) and a drill of the packaged tool (`reviews/crystal`) used Opus 5. The first head-to-head did not record its model.
- The map study (h026) used Opus 5.5.
- One task, the region change, also ran on Sonnet 5, with a different set of rules. Nothing here measures a difference between models, and we state none.

**Where the numbers are.**
- Each figure below cites a hypothesis file (`hNNN`, in `bench/hypotheses/`), a log line (`LOG:n`), a report (`reviews/…`), or `bench/results/sweeps.json`.
- `sweeps.json` is a summary of every scored run record, written by `bench/sweep_summary.py`. The records hold whole transcripts and stay outside the repository.

**Who ran it.** The author built the tool and designed and ran every experiment. Most experiments were designed with, and run by, Claude sessions under the author's direction. Model judges were used where no deterministic oracle existed; each such result says so.

## 4. Results

### 4.1 Rules reach the agent through any channel. The mechanism did not matter.

**A control, not a finding.** The bench's rules were chosen because the code does not reveal them, so a session that never sees them cannot be expected to keep them. Figure 3(a) shows that the tasks can fail, which the comparisons after it need. D1 is openai-agents-python, with one of the 128 rules its maintainers wrote in `AGENTS.md`; D2 is click, with one rule constructed for the bench.

![Rules kept, by how they reached the session](figures/fig2-delivery.svg)

**Figure 3.** Runs that did the task and kept the rule, on Sonnet 5.5. (a) The rule given through VibeGraph's hooks, given in a context file, or not given (`h006`, Result; `sweeps.json`; D2's context-file arm ran in a later sweep on the same image, `LOG:14`). (b) Hooks against a context file holding the same rules: D1 in `h012`, Result and `LOG:24`; D2 in `sweeps.json`; D3 (click, three of fifteen constructed rules, three prompt variants) in `LOG:10`. Bars are shares of runs; each is labelled with its count.

On Opus 5, in four studies on an example we wrote, all 8 single sessions that had the rules kept every one, and all 4 that did not broke one or two of the five or six stated (`reviews/h2h2`, `h2h3`, `h2h4`, `crystal`). Each study is one run per arm, and the count was made afterwards. The orchestrated engine showed no such contrast: 2 of 8 runs with the rules broke one, and 3 of 3 without passed every check.

**Hooks against a context file holding the same rules** (Figure 3(b)): the hooks kept the rule in 10, 8 and 11 runs against the context file's 11, 8 and 12, on 16, 8 and 12 runs per arm. The D1 sweep was the pre-registered decider. Its falsifier ("hooks ≤ claudemd") fired.

**Two further readings support "the mechanism does not matter":**
- *A pull arm did worse.* Exposing the same content as tools the model may call lost to both: the model called the tools in 16 of 52 runs (`h006`, Result).
- *Position in the file did not matter.* A rule placed ninth of sixteen in a context file was kept in 8 of 8 runs, as it was alone (`h010`).

**Being given the rule was not enough.** On D1, sessions given the rule in a context file broke it in 5 of 16 runs (`h012`, Result).

**What did predict keeping it** was whether the session read the place the rule governs. Across both arms, runs that read `run_config.py`'s `__all__` list before editing it kept the rule in 18 of 18; the rest kept it in 3 of 14 (`LOG:24`). Plain hooks did not make sessions read it more often than a context file did: 8 of 16 against 10 of 16 (`h012`, Result).

**Rules the code reveals were kept with no rules file at all.** Plain sessions with no context file broke 0 of 6 and 0 of 18 rule-instances where the rule was written beside the code they edited (`h019`, step 3; `h020`), as 4.2 sets out.

**Cost.** On the D1-D3 records (158 runs, one image), cost per clean run was:

| Arm | Cost per clean run |
|---|---|
| Context file | $0.33 |
| Hooks | $0.37 |

(`LOG:20`.) On D2, the hooks cost $0.099 a run against $0.071 for the context file (`sweeps.json`). On the D1 re-run, hooks cost less per run ($0.537 against $0.593, mean) and the same per clean run ($0.86 both) (`sweeps.json`; `h012`, Result). **The hooks cost the same or more.**

### 4.2 The gate was not shown to change an outcome

**The one direct test of blocking was D2**, where the arms differed only in whether the post-edit hook could block (`sweeps.json`, sweep `20261106-225745-d1-d3`):

| Arm | Rule kept | Mean cost a run |
|---|---|---|
| Hooks, with blocking | 8 of 8 | $0.099 |
| Hooks, without blocking | 8 of 8 | $0.076 |

The block fired once in the eight blocking runs.

**Three experiments asked whether an agent breaks a rule at all**, which a block would need it to do. Each used plain sessions with no context file:

| Experiment | Task | Where the rule was | Broken |
|---|---|---|---|
| h019, step 3 | three short tasks on hono | written beside the edit, with tests the session could run (5 of 6 ran them unasked) | 0 of 6 runs |
| h020 | one long task on openai-agents-python, six cleanups | in comments beside the code | 0 of 18 rule-instances, in 3 runs |
| h023, stage 1 | six tasks replaying a private project's past mistakes, from the parent commit | stated nowhere in the tree | 1 of 12 scoreable runs |

h023's 0s are weak, for two reasons:
- 11 of its 12 scoreable runs hit the 40-turn ceiling, and 4 changed no file.
- Every run could read the project's later history.

The author stopped h023 before its second and third stages, for cost; it is recorded as stopped, not as falsified (`h023`, Result).

**Where Sonnet did break a stated rule,** the rule had no check, so the gate could not act. On D1, sessions given the rule in a context file broke it in 5 of 16 runs (`sweeps.json`, sweep `20261110-122754-h012`).

**Taken together:** we found no case where a block changed an outcome.

### 4.3 The check finds real mistakes. A free tool found the same ones where compared.

**The replay.** On one private project, 13 rules a person had written were replayed over 122 past commits that touched what they govern (`FINDINGS.md`, field evidence; `LOG:52,55`).
- On VibeGraph 0.58.3 the check blocked 12 times in 9 commits:
  - 8 blocks were judged real mistakes;
  - 2 were false (both from an allow-list naming only the files that existed when the rule was written);
  - 2 are unsure.
- One model session made those judgements.
- A deliberate break of each rule was read `violated` in 13 of 13 cases.

**Timeliness.** Every rule was written 2 to 12 months after the mistakes it flags (`h025`). So the replay shows the check can see those mistakes. It does not show a rule would have existed in time.

**The comparison.** On the 6 catches from three rules that could be compared, Semgrep's community rules found all 6, with 0 of 8 matches false (`h025`, Move 4). dependency-cruiser found the 3 import-rule catches. The fourth rule's 2 catches were not run in either tool.

### 4.4 Finding or translating rules automatically failed, five ways

| Approach | Experiment | Result |
|---|---|---|
| From prose | h014 | With no person in the loop, an agent with VibeGraph's rule harvest stated rules from a public repository's prose and code. It recovered a median of 1 of 37 invariants its maintainers had written (`h014`, Amendment 3; 3 runs). An earlier run stated 0 of 37. |
| From structure | h016 | Of 199 rules people wrote in three repositories, about 7 (3.5%) sit on a structural fact the IR holds. That figure is extrapolated from a judged sample of 30. Separately, rules derived from structure and replayed over a year of two applications' history caught 0 mistakes, against 2 that drifted (`h016`, tests 1 and 2). |
| By translating stated rules | h017 | A skill turned the same 199 rules into checks. 2 of the 19 checks it returned were faithful, as five fresh model judges graded them: 11%, against a bar of 70%. A reviewer would make 3.75 edits or rejects per accepted rule (`h017`, Result). |
| From fix commits | h024 | Of 120 fix commits sampled from two applications, 1 encodes a rule the verbs can state (0.8%). Two readers agreed on 19 of 20 (`h024`, Result). |
| From a derived list of risky places | h025 | For three rules that later caught mistakes, the list VibeGraph derives from the tree before each rule existed contained 0 of the 3 targets within 30 items. It contained 1 at all, in a list of 441. The lists ran to 265 to 567 items (`h025`, Result). |

Two of these are not discovery in the strict sense, and we label them as they are. h017 translated rules a person had already written. h025 tested whether a derived list held the targets of known rules.

### 4.5 Structural rules reach a small minority of real fixes

![120 fix commits by whether a structural rule could reach them](figures/fig3-fixes.svg)

**Figure 4.** The h024 fix commits, 60 from each of two applications, classified from their diffs: 1 expressible by the current verbs, 14 structural but beyond any verb, 105 (88%) not structural (`h024`, Result).

This agrees with h017's ceiling: at most 34 of 199 written rules (17%) had any checkable part (`h017`, Result). It also agrees with h022's census: of 212 written rules, two judges agreed that 44 were about a kind of code; none of the 44 concerned a route handler, and none a call by its effect (HTTP, database, file) (`h022`, Step 0).

### 4.6 The exported map: uninformative by its own rule

**Design.** h026 asked whether Claude Code (Opus 5.5) answers questions about a private codebase better or more cheaply with VibeGraph's exported map on disk. It had three arms:
- plain;
- the export;
- the export after a Claude session refined it with tool definitions, a software spec, architecture groups and a summary.

There were 13 questions and 2 runs per arm (78 sessions), graded blind by one model judge.

**The pre-registered rule.** The result is uninformative "whatever the counts" if a map arm opens no export file in more than half its sessions. Each map arm left the map unopened in 15 of 26 sessions. **So the rule makes the result uninformative.** We report the counts as counts:

| | Plain | Export | Refined |
|---|---|---|---|
| Closed questions right in both runs, of 10 | 6 | 6 | 6 |
| Cost | 100% | 106% | 109% |

The arms gave the same answer on 9 of the 10. A blind review of the refined map found 4 of 20 added statements false (`h026`, Result).

### 4.7 A pointer to the governed code helps; the channel does not

**First, a lead.** VibeGraph's anchor attaches to each delivered rule the place in the code it governs (h013, D1, Sonnet 5.5; 15 and 16 scored runs):

| | Hooks | Hooks with the anchor |
|---|---|---|
| Read the `__all__` list before the first edit | 7 of 15 | 16 of 16 |
| Broke the obligation the anchor points to | 3 of 15 | 0 of 16 |
| Kept the rule as a whole | 12 of 15 | 13 of 16 |

(`h013`, Result.) The anchored runs' three failures were all the rule's third obligation, an import test, which has no place in the code to point at. Across every D1 sweep, the 54 runs without the anchor that broke the rule all broke the `__all__` obligation first; the context-file arm did so in 10 of 32 runs (`bench/results/sweeps.json`, `rule_broken_by`). The anchor had not been compared against a context file, and its two regression tasks were uninformative, because their controls never failed (`regression-tier3`, T1 and T1b).

**Then the test (h028).** We pre-registered three arms on D1, 16 runs each, before any run: the maintainers' context file alone (C); the same file with one line added after the rule, naming the three `__all__` lists by file and line, the places the anchor names (CP); and the anchored hooks (HA). The primary measure was breaks of the `run_config.py` `__all__` obligation.

![h028: three arms on D1](figures/fig4-pointer.svg)

**Figure 5.** h028 on D1, Sonnet 5.5, 16, 16 and 15 scored runs (`h028`, Result). The hatched bars are the context file with one line added; the line is the only difference from the solid orange bars. Cost per clean run was $0.89, $0.58 and $0.66; median wall time 684 s, 401 s and 827 s, in the same order.

The control failed as it had before: 6 of 16, where an informative test needed at least 3. The pointer arm broke the obligation in no run, so by the pre-registered rule "naming the place helps" is not falsified. The rule was a count; a one-sided Fisher exact test, added afterwards and not pre-registered, gives p = 0.009. The hooks arm also broke it in no run, so it could not beat the pointer by the 3 runs its falsifier required: **VibeGraph's channel added nothing to the pointer.** One hooks run hit the time limit and was discarded, not replaced. Every run in C that read the list before its first edit kept the rule (5 of 5); of the 11 that did not, 5 kept it.

This sharpens 4.1. Keeping a rule went with reading the code it governs, and one line naming that code was enough to make every session read it. A person wrote that line here, from places the anchor had found.

This suggests a narrower role for a structural tool than the one we set out to test. Delivering rules is not that role: a context file delivers them as well. The role is the one a person cannot do by hand at scale: for each rule a person states, find the places in the code it governs, write them into the context file the agent already reads, and keep them current as the code moves. On D1 the anchor found the right three places. Beyond D1 the role is untested, and we state it as a hypothesis (7, item 3), not a result.

**One lead: fewer invented claims with a map.** On the three open questions, sessions without the map made 7 claims the code contradicts. Sessions with it made 1 and 2. Six of plain's seven were on the architecture question; one of those six is an error in the answer key.

This rests on:
- 6 sessions per arm;
- one judge, who could sometimes tell an arm by the files its answer cited.

It was not a pre-registered measure with a bar. We report it as a lead to test, not a result (`h026`, Result).

## 5. Methodology findings

These defects were in our own instrument. Each would have changed a result silently, so each may be the more durable contribution.

### 5.1 A log that recorded a cut rule as sent

**What happened.** The prompt hook routed rules within a character budget. It recorded every routed rule as sent, including those the budget cut. A cut rule was therefore never sent again, and the hook log said it had been delivered.

**What it caused.** On D1 the rule the task turns on was among those cut. Ten failed hooks runs read as the model ignoring a rule it had received, when it had never received it.

**How it was found.** Replaying the hooks in the runs' image produced byte-identical payloads, and the payloads did not contain the rule (`LOG:18-19`; `h012`, Mechanism).

**Scope.** It affected the D1 hooks results from 6 to 10 November 2026, and every release before the fix (`CHANGELOG.md`, 0.56.0).

### 5.2 A gating check that passed on code it had not read

**What happened.** The result contract was designed so that a check can never pass over code it could not read (`h001`-`h005`). Even so, `import-only` passed over two kinds of module load:
- a load written as an assignment (`({ a } = await import("pkg"))`);
- a load through `createRequire`.

It was found on the private project's replay (`LOG:52-53`).

**Why the contract did not prevent it.** The defect was not in how a verdict formed. It was in which expressions the parser counted as an import, a layer below the contract. Those loads were never facts, so there was nothing for the contract to mark as unread.

**A separate case.** A false pass in `callers-only` was found by a regression task (`regression-tier3`, T4).

### 5.3 An agent that could approve its own way past a block

**What happened.** In the autonomous mode built for one experiment, a person's steps were lifted so an agent could take them. One lifted step was accepting a change to a rule. So a session blocked by a rule could:
1. propose a narrower check;
2. accept its own proposal.

**How it was found.** It was found and closed before the experiment's re-run (`h014`, Amendment 1). Changes to a rule in force now stay a person's step.

### 5.4 A killed hook that disabled enforcement, unrecorded

**What happened.** In the first pilot, on one repository, the session-start and prompt hooks were killed at the host's 60-second timeout in all 4 hooked runs, during a cold parse. A killed hook writes nothing. Those runs worked without their rules, under arm names that said otherwise.

**How it was found.** By counting killed hooks from three sources (`LOG:8`; `bench/hook-completion.md`).

**The lesson.** A host can end an extension's process without telling it, so the extension cannot guarantee its own effect. The harness now records each hook's start. It also checks completion from three sources and reports killed hooks per run.

### 5.5 Smaller ones, each found by running

- **Hosts that slept.** A laptop that slept mid-run made a run look like a timeout. Ten scored runs in five sweeps had slept undetected (`LOG:27`).
- **A default that refused the baseline's tools.** A headless session cannot approve a permission prompt, so the first arm runner for h026 refused every shell command in every arm. That made the "normal tools" baseline not normal. It was found when a review session ran out of turns, and fixed before any arm ran (`h026`, seventh amendments).
- **A key written against the wrong tree.** h026's answer key was written from a working folder with uncommitted changes. The arms saw the last commit. On two questions every arm was marked wrong for the right answer (`h026`, Result).

## 6. Related work, and how our results sit beside it

Every arm in our bench that kept the rules received them as text a person wrote:
- the repository's maintainers, on D1;
- the bench's author, on D2 and D3;
- this project, on its example.

The results therefore move the question from "which delivery mechanism" to "what text". A search made after the experiments found that this question already has a literature, most of it from 2026. We searched arXiv and the web for work on context files and instruction adherence for coding agents, and for structural maps given to them. We read each work's abstract, and its results section where the abstract lacked the figures; `paper/citations.md` records what was read. The search was not systematic, and it may have missed work.

### 6.1 Context files are common

- Context files are the most adopted configuration mechanism. One study finds them in 2,586 of 2,853 repositories that configure an agent tool (90.6%) [Galster 2026].
- A census of 22,854 popular repositories finds agent instructions in 26.3% of them, and in 59.6% of the most-starred [Zarzycki 2026].
- A source-code study of eleven harnesses [Barbaste 2026, §9.7] describes eight of them loading a Markdown context file (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md` or similar), six of them across directory levels or scopes. The count is ours, from its per-system descriptions.

### 6.2 What context files contain

Several studies describe the content of real files. They agree that build and test commands, implementation detail and architecture dominate, and that security and performance are rare:
- 2,303 files from 1,925 repositories: test procedures 75.9%, implementation details 70.8%, architecture 68.1%; security 14.8%, performance 14.5% [Chatlatanagulchai 2025a].
- 253 `CLAUDE.md` files: build and run 77.1%, security 8.7% [Chatlatanagulchai 2025b].
- `.cursorrules` files: code quality and project structure dominate; security is less frequent [Sun 2026].

Other findings about content:
- **Reasons are rarely given.** "74.0% of directives give no reason" [Zarzycki 2026].
- **Architectural claims are mostly accurate, rules less so.** Context files make architectural claims that mostly hold (about 2.2% of path claims are real errors). But 33 of 184 dependency rules "were confirmed broken on the day they were written": "Context files are good maps but less reliable rulebooks" [Ghimire 2026].
- **A proposed template.** One study proposes a template of ten required categories [Shanto 2026].

### 6.3 Whether context files change an agent's results

**The closest prior study** measured task success on SWE-bench Lite (300 tasks, no developer files) and CTXbench (138 tasks from 12 repositories that commit their own files) [Gloaguen 2026]. It ran four agent-model pairs, one sample per task and condition.
- Providing context files "does not generally improve task success rates, while increasing inference cost by over 20% on average".
- LLM-generated files lowered the resolve rate in 5 of 8 settings, none significantly.
- On CTXbench, developer-written files beat LLM-generated ones (p = 0.038). Neither beat no file significantly (developer against none, p = 0.21).
- The authors conclude that context files are useful "for specifying non-standard coding practices". They did not test that category directly.
- Repository overviews, "although popular and recommended by model providers, are not helpful". They qualify this: with every other document removed, generated files helped.
- The headline changed across versions. The first said files "tend to reduce task success rates"; the current one says they do "not generally improve" it.
- Instruction-following was not scored, but the traces show it: when a file named a tool, agents used it (for example `uv`, 1.6 times per task when mentioned, under 0.01 when not). The authors say "agents generally abide by them".

**Another study** finds that context strategy "does not measurably move correctness on either agent" in a two-agent ablation on 17 tasks, and that failures came from implementation skill, not missing repository knowledge [Khatri 2026].

**On efficiency,** one study reports `AGENTS.md` lowering Codex's median runtime by 28.64% and its output tokens by 16.58%, "while maintaining a comparable task completion behavior". Correctness was not fully evaluated [Lulla 2026].

**On rule files,** a study of 679 of them over more than 5,000 runs on SWE-bench Verified finds:
- random rules helped "as much as expert-curated ones" (both +13.8 points on a subset);
- rules that "constrain what agents must not do" outperformed those that prescribe [Zhang 2026].

**On how guidance is made,** probe-and-refine tuning of repository guidance raised a resolve rate from 28.3% (a static generated knowledge base) to 33.0% [Shepard 2026].

**How our results sit beside these:**
- *Outcome.* They measure task success; we measure whether a stated rule is kept, judged by an oracle that shares no code with the tool. The two are compatible.
- *Delivery.* Our rules were chosen because the code does not reveal them, the class [Gloaguen 2026] concludes files help with. Agents kept them when they arrived, as their traces suggest agents follow what a file names.
- *Cost.* Our cost result (the hooks the same or dearer than a context file) is in line with their cost increases.

### 6.4 Whether agents follow what a file says

**Structure did not matter; the task did.** A factorial study varied file size (25 to 500 lines), the instruction's position, the number of files and a contradicting file, over 1,650 Claude Code sessions [McMillan 2026]. Its target was a trivial annotation, stated with a reason.
- None of the four variables "produces a detectable contrast after multiple-testing correction".
  - The size and conflict nulls have Bayes-factor support.
  - The position and architecture nulls are failures to reject.
  - All hold within the conditions tested.
- What varied compliance was the task: a 26.2-point gap between two tasks, larger than any structural contrast.
- An exploratory, not pre-specified, decline within a session: about 5.6% lower odds of compliance per generated function.
- On a matched configuration, Opus 4.6 complied 12.8 points less than Sonnet 4.6. The author reads this as one contrast, not a ranking of models.
- Its practical advice is to layer in-session mechanisms, "agent hooks that re-surface the rule", with post-hoc enforcement in linters and CI.

Our h010 agrees on position: a rule kept 8 of 8 alone and 8 of 8 as ninth of sixteen. Our D1 result points the same way as its task effect: what predicted keeping was whether the session read the code the rule governs.

**Its hook advice has two partial tests in our record**, on rule-keeping rather than an annotation:
- *Re-surfacing at the edit.* A hook that re-surfaced a scoped rule at the edit touching its folder cut breaks of that rule from 4 of 8 to 0 of 8 (`h011`), and runs that edited the folder reverted 5 of 5 against 0 of 3 (`regression-tier3`, T3). Both against hooks without that re-surfacing.
- *Against a context file.* The hooks did not beat a context file that stated the rules (4.1). In those arms the context-file sessions had kept the rule anyway.

**Wording mattered, and differently by model.** One study gave one policy (the same annotation, `# @tracked`, in Python) in four wordings to four harness-model pairs, three runs over 86 tasks [Tsuchida 2026].
- "In all three significant combinations, both Explanatory and Prescriptive were higher than Conditional." The fourth pair complied under 1.5% in every wording.
- Prohibitive wording was significantly below prescriptive and explanatory on two of the four pairs.
- Adding a reason "made no difference" on claude-opus-5. It lowered compliance on claude-sonnet-5 (71.6% against 49.4%) and raised it on gpt-oss-120b.
- Task success was not measured.

Its prohibitive result sits uneasily with [Zhang 2026]'s finding that negative constraints work better. The two differ in task, model and outcome.

**Compliance is bimodal.** Mined from 6,541 agent commits, compliance with explicit instructions averages 59.8%, splitting "sharply between instructions followed consistently and those never respected" [Voria 2026]. We report their mean only; their category breakdown we read in summary form.

**A file is advice; a gate is a stop.** One rules file was given to four agents on 20 small constructed applications, with a pre-registered design [Dhuri 2026].
- On hidden tests, the file lowered one agent's pass rate from 99.0% to 67.7%. That agent applied a rule to routes the task had not named. In 11 of 36 steps it reported the task complete with all tests passing while under half the hidden tests passed.
- At three HTTP boundaries, a filter between the agent and a local mock refused forbidden requests by method and path.
- A run-script error placed the no-file and rules-file arms always behind that filter. So the study "could not test whether the file changes what an agent does there". Its "the file acted as advice" is a reading "on what I could measure".
- Its conclusion: "A file tells an agent what you want. A gate decides what it gets."

**How this sits with ours:**
- Our gate was a check on edits, against rules that sessions given the rule mostly kept (4.2).
- [Dhuri 2026]'s gate was a request filter at security boundaries.
- Neither study isolates whether a gate changes an outcome where a session given the rule would otherwise break it.

**One more point of contact.** [Dhuri 2026]'s Claude Code arm ran the model our h026 used (Opus 5.5).

### 6.5 Structural maps

**Positive results** come where the structure is placed in the agent's context or offered as a tool it is designed to call:
- A deterministic architectural map injected as JSON into the agent's context improved accuracy by 12.2% on structured questions over eight repositories, seven of them synthetic [Cherny-Shahar 2026].
- A repository graph added to four SWE-bench Lite systems raised resolve rates by about 2 points each [Ouyang 2025].
- Graph-guided tools improved repository-level generation [Li 2025].

**When the map is offered on request, it is often not taken.** A system that renders repository views on the agent's request found that "at least one view is obtained in only 40.5% of instances" [Zhang Y. 2026].

**Our h026** left the export on disk with a pointer in `CLAUDE.md`, and the model left it unopened in 15 of 26 sessions per arm. Ours is the weaker form of delivery. The results above suggest that how a map reaches the context, more than whether it exists, decides whether it is used.

### 6.6 Harnesses as a lever

Work on recursively improving harnesses treats the harness as a lever on capability, measured on benchmarks [Xu 2026]. The studies above begin to do the same for the content a harness delivers.

## 7. What stays open

The literature answers parts of the questions our results raised. It does not answer these, and our bench is placed to test them. Each is a hypothesis we have not run.

1. **A context file a tool derives from the code, against a maintainer's.** [Gloaguen 2026] compared generic LLM-generated files with developer-written ones on task success. No study we read compared a file derived from a structural analysis of the code (VibeGraph's export, or an architectural map) against a maintainer's, on whether stated rules are kept. h027 records this test.
2. **Injected against on-request structure, on one tool.** [Cherny-Shahar 2026] injected its map; our h026 left the map on disk; [Zhang Y. 2026] offered views on request. A paired test of the same map, delivered both ways, would separate delivery from content.
3. **A tool that writes and maintains the pointers in a context file.** h028 showed, on one task, that a pointer to the governed code helps and that the channel does not matter (4.7). The hypothesis that follows: a person states the rules; a structural tool finds the places each rule governs, writes them into the context file, and keeps them current.
   - *Why a tool.* In a large project a person cannot list the places for every rule by hand, and a line number written by hand goes stale at the next edit above it. A tool that resolves each place from the code's structure on every export would not go stale in that way.
   - *Finding.* Across other rules and repositories, does the tool name the right places and miss few? Our anchor did on D1. Its two regression tasks could not test it, because their controls never failed.
   - *Keeping.* Over months of commits, do generated pointers stay right where hand-written ones drift? A replay of a project's history would answer this at zero tokens to score.
   - *Effect at scale.* Does a file with many rules, each with its pointers, keep the gain one rule showed? On one task a rule was kept as often among sixteen as alone (h010), and [Gloaguen 2026] found LLM-generated context files did worse than developer-written ones. A generated file of pointers beside a maintainer's rules is a different thing from either, and untested.
   - *What argues against.* This is not built: VibeGraph delivers its anchor through hooks, not into a context file. Finding the rules themselves failed five ways (4.4), and the refined map added false statements (4.6), so the tool's part would be places for rules a person wrote, never the rules. And VibeGraph does not yet scale freely: on one public repository in the bench, a single rule check loaded more than 6 GB (`bench/LOG.md`, 2026-11-20).
4. **Reasons, on rules an oracle checks.**
   - [Tsuchida 2026] found a stated reason made no difference, or a difference in opposite directions, by model, for one trivial annotation.
   - [Zarzycki 2026] finds most directives give no reason.
   - On D1 the best predictor of keeping a rule was reading the code it governs (4.1).
   - Open: whether a stated reason raises keeping on rules the code does not reveal, where breaking them has consequences an oracle can check.
5. **Where a gate on edits earns its place.**
   - [Dhuri 2026] gated requests at security boundaries but, by a run-script error, could not compare the file with and without the gate there.
   - Our one blocking test (D2) found no block needed.
   - The open case is a rule that sessions given the rule break often, with a check that can decide it. D1's rule was such a rule, and had no check. With a pointer to its place it was no longer broken often (4.7), which narrows the case for a gate further.
   - [McMillan 2026] recommends hooks that re-surface a rule within a session. Our h011 supports re-surfacing at the edit, against hooks without it; a test against a context file on a rule that is often broken is open.
6. **Invented structure on broad questions.** Our lead (4.7): fewer claims the code contradicts with the map, on 6 sessions per arm. A test with questions written by the project's people, more runs, and a key written against the tree the arms see would settle it.
7. **A model comparison.** Only the region task ran on two models, with a different set of rules on each and one run per arm. The literature reports that results vary by agent and model ([Tsuchida 2026], [Voria 2026]). Any comparison needs the same tasks on both.

## 8. Limitations

- **One codebase per study, small samples.**
  - Delivery: 6 to 16 runs per arm, on three tasks in two repositories.
  - Opus: one run per arm, on one example we wrote with its rules.
  - The map: one private project.
  - The pointer (h028): one task, one rule, 16 runs per arm. The pointer was written from places the tool had already found, so it shows that a pointer works once written, not that a person would write it.
- **One model per sweep.** Each sweep used a single model, and nothing here supports a statement about models in general.
- **The author built the tool and ran the tests.** Pre-registration, independent oracles and the public record limit this. They do not remove it.
- **Model judges.** These decided several results: h016's precision, h017, h022, h024, the replay's catch labels, and h026's grades. The author had not checked h026's grades line by line when this draft was written.
- **h026's questions were written by a Claude session**, not by the project's owner, as the design first required. The answer key held an error. The judge could sometimes infer the arm.
- **Shell commands refused.** During h026 the arms had 126 shell commands refused (plain 35, export 41, refined 50), each costing a turn or two.
- **Changes after data was seen.** Some designs changed after data was seen, each recorded in its file: h016 dropped a repository and named two new ones; h018 changed a classification; h014's measure was revised during its runs; h022 closed on a criterion its falsifier did not list.
- **Stale status lines.** Nine hypothesis files carry a status line older than their result. Cite results, not status lines.

## 9. Artefact

The repository is public under the Apache License 2.0 at https://github.com/BjaminA/vibegraph. It holds:

- the tool;
- `bench/`: every hypothesis file, the log, the harness, the oracles, the task corpus, `results/`, and `sweeps.json`;
- `paper/claims-audit.md`, which lists every pre-registered hypothesis with its falsifier and outcome;
- `bench/THIRD_PARTY.md`, which lists the text quoted from other projects and their licences.

The private project's code and names are not in the repository. Only counts from it are reported.

## References

All arXiv preprints unless a venue is given. What was read of each is in `paper/citations.md`.

- [Barbaste 2026] P. Barbaste, T. Darrigol, G. Vu, T. Wiltberger. *Harness Engineering: Anatomy, Architecture, and Evolution of Coding Agents -- A Source-Code Study of Eleven Systems.* arXiv:2609.00006, 2026.
- [Chatlatanagulchai 2025a] W. Chatlatanagulchai, H. Li, Y. Kashiwa, et al. *Agent READMEs: An Empirical Study of Context Files for Agentic Coding.* arXiv:2511.12884, 2025 (v2 2026).
- [Chatlatanagulchai 2025b] W. Chatlatanagulchai, K. Thonglek, B. Reid, et al. *On the Use of Agentic Coding Manifests: An Empirical Study of Claude Code.* PROFES 2025. arXiv:2509.14744.
- [Cherny-Shahar 2026] T. Cherny-Shahar, A. Yehudai. *Repository Intelligence Graph: Deterministic Architectural Map for LLM Code Assistants.* arXiv:2601.10112, 2026.
- [Dhuri 2026] S. Dhuri. *Markdown Is Not a Firewall: four coding agents, one rules file, four boundaries.* arXiv:2611.27112, 2026.
- [Galster 2026] M. Galster, S. Mohsenimofidi, J. L. Lulla, et al. *Harness Engineering for Agentic AI Coding Tools: An Exploratory Study.* AIware 2026. arXiv:2602.14690.
- [Ghimire 2026] B. Ghimire, D. Damian. *Does the Agent's Map Match the Territory? Architectural Claims in AI Agent Context Files and Their Fit with the Code.* arXiv:2611.29916, 2026.
- [Gloaguen 2026] T. Gloaguen, N. Mündler-Sasahara, M. N. Müller, et al. *Evaluating AGENTS.md: Are Repository-Level Context Files Helpful for Coding Agents?* arXiv:2602.11988, 2026 (v3).
- [Khatri 2026] P. Khatri. *Do Context Files Help Coding Agents? A Two-Agent Ablation Study on Real Repositories.* REALM 2026. arXiv:2607.27250.
- [Li 2025] J. Li, X. Shi, K. Zhang, et al. *GraphCodeAgent: Dual Graph-Guided LLM Agent for Retrieval-Augmented Repo-Level Code Generation.* arXiv:2504.10046, 2025.
- [Lulla 2026] J. L. Lulla, S. Mohsenimofidi, M. Galster, et al. *On the Impact of AGENTS.md Files on the Efficiency of AI Coding Agents.* arXiv:2601.20404, 2026.
- [McMillan 2026] D. McMillan. *Instruction Adherence in Coding Agent Configuration Files: A Factorial Study of Four File-Structure Variables.* arXiv:2605.10039, 2026.
- [Ouyang 2025] S. Ouyang, W. Yu, K. Ma, et al. *RepoGraph: Enhancing AI Software Engineering with Repository-level Code Graph.* ICLR 2025. arXiv:2410.14684.
- [Shanto 2026] M. H. Shanto, M. A. Islam, M. Asaduzzaman, et al. *Toward an Evidence-Based Template for Agent Instruction Files: An Empirical Study of Adoption, Consistency, and Maintenance.* arXiv:2611.02383, 2026.
- [Shepard 2026] A. Shepard, J. Albrecht. *Probe-and-Refine Tuning of Repository Guidance for Coding Agents.* arXiv:2606.20512, 2026.
- [Sun 2026] S. Sun, J. Akhoundali, A. Kudriavtseva, et al. *A Study of Cursorrules Files in GitHub Open Source Projects.* ICSOFT 2026. arXiv:2608.10622.
- [Tsuchida 2026] R. Tsuchida, Y. Fan, K. Shimari, et al. *Do Coding Agents Follow AGENTS.md? The Effect of Policy Wording on Instruction Compliance.* arXiv:2611.04367, 2026.
- [Voria 2026] G. Voria, Y. Kashiwa, G. Catolino, et al. *Do They Do as They Are Told? Investigating Coding Agents' Adherence to Explicit Instructions in Context Files.* arXiv:2611.13709, 2026.
- [Xu 2026] R. Xu, Y. Chen, Z. CuiZhu, et al. *Harness^2: Recursive Agent Harnessing for an Open World.* arXiv:2610.14224, 2026.
- [Zarzycki 2026] P. Zarzycki. *What Open-Source Projects Tell Their Coding Agents: A Census of AGENTS.md and CLAUDE.md.* arXiv:2610.31715, 2026.
- [Zhang 2026] X. Zhang, G. Wang, Y. Cui, et al. *Guardrails Beat Guidance: A Large-Scale Study of Rules, Skills, and Persistent Configuration for Coding Agents.* arXiv:2604.11088, 2026.
- [Zhang Y. 2026] Y. Zhang, H. Wang, J. Guo, et al. *RepoAtlas: Guiding Coding Agents via Evolving Multimodal Repository Views.* arXiv:2609.16936, 2026.
