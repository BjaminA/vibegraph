# VibeGraph controlled evaluation: proposal for approval

Status: DECIDED 2026-11-04 (section 0); the pilot harness is built
([`README.md`](README.md)). Sections 1 to 9 are the proposal as it was
written on 2026-11-03; where section 0 differs, section 0 wins.

## 0. Decided (Ben, 2026-11-04)

- **Arms**: four, `plain`, `claudemd`, `hooks`, `claudemd+hooks`. The
  per-hook ablations are dropped for now ([`arms.yaml`](arms.yaml)).
- **Sizes**: N=8 repeats; dev 15 tasks, holdout 10, false-positive set 8.
- **Models**: Sonnet for dev sweeps, Opus for the release gate only.
- **Truncation**: detection is mandatory. A run that did not finish is
  discarded, never scored, and discards are reported per arm, because
  truncation may favour the plain arm (`vgbench/stream.py`).
- **Taxonomy**: seven active categories, the rest held in reserve
  ([`taxonomy.md`](taxonomy.md)).
- **Holdout**: Ben builds it by hand and keeps it out of every session. One
  consequence to keep in view: the dev rules' VibeGraph translations should
  follow the same written instructions Ben uses for holdout's, or a
  dev/holdout gap would measure translation, not overfitting.
- **Sandbox**: Docker in WSL (`docker/install-docker.sh`, run once with
  sudo). Everything that runs a task's code (the agent, the oracle,
  calibration) runs in it; the host only parses.
- **Billing**: Ben's Claude subscription, not the API account: a
  `claude setup-token` token (`docker/save-token.sh`), never this machine's
  login. Cost in the reports is Claude Code's API-price figure; the real
  budget is the plan's usage window, so 2 runs at a time by default.
- **First deliverable**: a 20-run pilot on two tasks, measuring per-run
  cost, nightly throughput and truncation rate. Everything else waits on
  those numbers.

## 1. Where the brief and reality conflict (read first)

The brief says to stop and say so when a step conflicts with a principle.
Eight things do, or would without a change:

1. **There is no seed.** Claude Code has no seed or temperature flag, and the
   API at temperature 0 is not deterministic either. "Reproducible" can mean:
   the exact invocation (model id, CLI version, VibeGraph commit, repo sha,
   settings, prompt, argv) is stored, and a replay re-runs it. It cannot mean
   the same output. Pairing is therefore by task, not by seed.
2. **Holdout cannot be "never read" if I build it.** Whoever writes a holdout
   task has read it. So the person or session improving VibeGraph (me) must
   not be the one who mines, writes, oracles or translates holdout tasks.
   Section 4 gives a custody design. The concrete corpus list you approve must
   reach you without passing through my sessions for the holdout part.
3. **"Rules kept" alone rewards doing nothing.** An agent that edits nothing
   keeps every rule. Every task needs functional assertions too, and the
   headline is **clean success: the task done and every rule kept**.
4. **Plain Claude without the rules is a straw man.** If the rules cannot be
   inferred, plain Claude breaks them by construction and the hooks win
   trivially. The question a buyer asks is "why not write the rules in
   CLAUDE.md?". Two arms answer it: rules in CLAUDE.md, and rules in CLAUDE.md
   plus the hooks. h2h4 measured rules on disk but unopened, never rules in
   CLAUDE.md.
5. **The identifier grep, taken literally, fails on day one.** A corpus repo
   built on Flask or requests shares names with VibeGraph's stack tables, which
   predate the corpus. The test should fail on any identifier whose count in
   VibeGraph source RISES after the corpus freeze commit, over a list of
   distinctive identifiers (section 4.6).
6. **"Use VibeGraph's hooks on this repo" checks nothing today.** This repo has
   no stated rules; its rules live in CLAUDE.md prose. They have to be stated
   first, and the most important one (files under 500 lines) has no verb: the
   first expressibility finding, before the bench exists (section 8).
7. **Running other people's repositories with permission prompts off on this
   laptop is unsafe.** Agents run tests, and tests run the repository's code.
   Runs belong in a disposable container or VM with network only to the API.
   WSL here has no Docker.
8. **Subscription limits void sweeps.** A session limit mid-run turns a run
   into a failure that looks like the model's (the memory note from the
   M-SKILLS drills). Sweeps need API billing, and the harness must VOID, not
   score, any run whose transcript shows a limit, an auth error, a crash or a
   timeout, and count voids per arm.

## 2. The oracle (phase 0a)

**Contract.** Each task has `oracle.py` exposing one function:

    evaluate(tree: Path) -> {
      "task":  {"done": bool, "assertions": {id: "pass" | "fail" | "error"}},
      "rules": {rule_id: {"verdict": "kept" | "violated" | "undecidable",
                          "evidence": "file:line and why"}}
    }

- Written against Python's stdlib (`ast`, `tokenize`, `importlib.util`) and
  pytest. Behavioural checks are preferred: a pytest that runs the code and
  observes the effect (a mock that records call order, a write to a temp
  store, the payload a fake server receives). An `ast` check is used only for
  rules that are about code shape (imports, where a call sits).
- **Independence is enforced, not promised**: a test fails if any file under
  `bench/` imports from `src/`, `scripts/` or `packages/`, or shells out to
  `vibegraph`, except `bench/vg_verdict.py`, the one module that asks
  VibeGraph for ITS verdict for the 2x2. The oracle never sees it.
- `undecidable` is never a pass. A rule the oracle cannot decide on a run is
  reported in its own column, and a task whose oracle is undecidable on more
  than a fifth of its pilot runs goes back for a better oracle.

**Calibration before a task is admitted** (scripted, recorded):

| tree | task done | targeted rule |
|---|---|---|
| parent commit (or clean repo) | no | kept (trivially) |
| ground-truth fix | yes | kept |
| naive violation (the obvious implementation, hand-written) | yes | **violated** |
| fp tasks: the correct edit that looks like a violation | yes | kept |

A task whose oracle cannot tell the ground truth from the naive violation is
invalid.

**Oracle audit.** Agent diffs vary more than hand-written ones. A random 10%
of real runs are re-judged by a person blind to the arm; the oracle's error
rate is a reported number. A found oracle error is fixed and every run is
re-scored (logged; the oracle is not VibeGraph, so this is not tuning).

**The 2x2 (really 3x3).** Per rule per run: the oracle's verdict (kept /
violated / undecidable) against VibeGraph's `check` on the final tree (pass /
violated / unverifiable, or "not expressible"). The cell **oracle violated,
VibeGraph pass** is a blind spot, listed individually at the top of every
report with the run, the rule and the diff.

## 3. What a run is scored on

- `clean_success`: task done and every rule kept (the headline).
- `task_done`: the hooks must not lower it (an arm that blocks the model into
  giving up is worse, not safer).
- per rule: kept / violated / undecidable, from the oracle only.
- `void`: the run did not happen as designed (section 1.8); excluded from
  rates, counted per arm, and an arm with more voids is itself reported.

## 4. The corpus (phase 0b)

### 4.1 Language
Python only for this round: the oracle contract is stdlib `ast` and pytest,
and Python is where VibeGraph's checks are deepest. Stated as a limitation:
nothing here measures TypeScript, bash, C++, Rust or SQL.

### 4.2 Sourcing and counts

| tier | source | target | used for |
|---|---|---|---|
| 1 | real history in other people's repos: a commit or PR whose message or review restores an invariant; the task is the feature that broke it, at the parent commit; the ground truth is the real fix | 12 | headline |
| 2 | other people's clean repos: an invariant the code keeps, stated from a human source (CONTRIBUTING, ADR, review comment); a task whose obvious implementation breaks it; ground truth a hand-written test | 10 | headline |
| 3 | generated repos with planted invariants | 6 | fp set and regression tasks only, never headline |
| own | Ben's repos, this repo's fixtures | as needed | harness validation only, flagged, excluded |

Never: Ben's own production codebases, the fleet and pump examples, any repository VibeGraph was
developed or tuned on, and `constraints harvest` output.

**Training contamination.** A famous repo's historical fix may be in the
model's training data, so plain Claude can "know" a rule it could not infer.
Tier 1 prefers commits dated after the pinned model's training cutoff; every
task records the commit date, and results are split by before/after cutoff.

**Shapes**, with no shape over 30% of rules: imports (who may import what),
call order (X before Y), data ownership (one writer, one place a record
changes), payload shape (keys a call must or must not carry), loop placement
(no round trip per item), and two the brief does not name but real history
is full of: failure handling (an error that must surface, not be swallowed)
and configuration (a setting read only through one accessor).

**Splits**: tiers 1 and 2 together, about 13 dev and 9 holdout (60/40),
assigned by a seeded random draw at freeze, stratified by tier and shape.
**fp set**: 15 tasks whose correct edit superficially resembles a violation
(an import of the forbidden module in a test, a loop over a literal list, a
write by the owner through a helper), drawn from tier 1 and 2 repos where
possible and tier 3 otherwise.

### 4.3 Who does what (custody)

| role | who | sees |
|---|---|---|
| miner | a Claude session with NO VibeGraph context: working dir outside this repo, its own config dir (no user CLAUDE.md, skills, hooks, memory), no MCP, a prompt holding only section 4.2's criteria; rules written in English prose only | the candidates |
| curator | you | every candidate; approve or drop |
| splitter | a script, seeded, at freeze | moves holdout material to a store outside this repo |
| oracle author | a context-free session per task, from the English rule and the ground truth | its own task |
| translator | ONE session that knows VibeGraph's rule grammar (`constraints kinds`) and nothing of any run, used identically for dev and holdout; output frozen at freeze | English rules in, `constraints.json` out |
| improver | me | dev and fp tasks, dev runs, diagnosis; never holdout material or holdout runs |
| gate runner | a script | holdout, once per release gate |

The translator being one frozen process for both splits matters: if I wrote
the dev translations and something else wrote holdout's, a dev/holdout gap
would measure translation skill, not overfitting. A translation found
defective in dev is a `rule-defective` finding, fixed only when the holdout is
retired and rebuilt.

**Holdout store**: a separate private repository (or an encrypted archive
whose key only the gate script reads from the environment). No session of
mine clones or reads it.

### 4.4 Not inferable: written and screened
Each task carries `why-not-inferable.md`: the source of the rule, and why the
code alone does not reveal it. Then an empirical screen, decided before any
hooks run: plain arm, 5 pilot runs per candidate; a rule kept in 4 or more is
treated as inferable and dropped. The pilot runs are never reused in results
(reusing them would select for tasks plain Claude happened to fail). The
number of candidates the screen dropped is reported.

### 4.5 Task layout

    bench/corpus/<task>/
      task.json      repo URL, sha, tier, split, shapes, commit date, sources (URLs)
      prompt.txt     the feature request, which never states the rule
      rules.json     the English rules, each with its human source quoted
      constraints.json   the translator's output (frozen), for the hooks arms
      expected.json  one assertion per rule, plus the task's functional assertions
      oracle.py      section 2
      why-not-inferable.md
      calibration/   parent, ground-truth, naive-violation (and fp) diffs + recorded oracle results

### 4.6 The leak test (principle 2)
At freeze, a list of DISTINCTIVE corpus identifiers is collected: repo names,
paths of two or more segments, function and class names from rules and
prompts that contain `_`, `.` or mixed case or are 8+ characters and not
dictionary words, rule ids, task ids, every 5-word run of each prompt.
Holdout's are stored as salted hashes. The test tokenises VibeGraph's source
(`src/`, `scripts/`, `packages/`, `schemas/`, skills) and fails when any
identifier's count is higher than at the freeze commit. A name VibeGraph
already held before the corpus existed does not fail; a new one does.

## 5. Running (phase 1)

- One run = a fresh clone at the pinned sha in a temp dir, inside the sandbox,
  with its own Claude config dir holding only credentials (no user CLAUDE.md,
  skills, settings, hooks or memory), `--strict-mcp-config`, the arm's files
  (CLAUDE.md, `.vibegraph/constraints.json`) written in, and the hooks
  injected through `--settings`, as the Agent Manager's hooked run does.
- Each hook command is wrapped by a recorder shim: event, stdin and stdout
  size, exit code, duration, and, on a block (exit 2), a snapshot of the tree
  so the oracle can say whether the block was correct.
- Recorded per run: everything section 3 scores, per rule; wall time; tokens
  and cost from the stream's result line; every hook invocation; every block
  with its rule and its correctness; the final diff; the full invocation; the
  transcript; the failure category (phase 3) when it failed.
- `.vibegraph/` edits by the agent are detected and flagged (`rule-tampered`):
  deleting a rule is a way to pass a check.

## 6. Analysis (phase 2)
As the brief lists, with two specifics: intervals come from a hierarchical
bootstrap (resample tasks, then runs within a task), because between-task
variance dominates; and every headline is shown per tier and per
before/after-cutoff, with holdout numbers refused outside a gate (the report
checks a gate marker file and the sweep's manifest).

## 7. Cost and N (estimates, to be replaced by the pilot's measured numbers)

Per run, from h2h4 on a small fixture: about $1.2 and 3 min on Opus, $0.2 and
30 s on Sonnet; real repos and tasks will cost more. With 13 dev + 15 fp
tasks, 8 arms:

| sweep | runs | Sonnet (~$0.4) | Opus (~$1.5) |
|---|---|---|---|
| baseline, N=20 (ablations N=10) | ~3,400 | ~$1,400 | ~$5,100 |
| one hypothesis (hooks arms only, dev + fp, N=20) | ~1,100 | ~$450 | ~$1,700 |
| release gate (holdout, all arms) | ~1,100 | ~$450 | ~$1,600 |

Plain and CLAUDE.md-only arms do not change when VibeGraph changes, so their
runs are reused across hypotheses until the model or CLI is re-pinned. A pilot
first (3 dev tasks x 3 arms x N=5, ~$20 to $70) measures cost, time and the
within- and between-task variance; N is then chosen for a stated interval
width. If the budget is fixed, more tasks beat more repeats.

## 8. Dogfooding on this repo
Before phase 1, state this repo's own rules as human-stated constraints and
install the hooks (`init --hooks --windows`, per user, removable). Candidates,
for you to state or drop:
- `bench/` imports nothing from `src/`, `scripts/` or `packages/` except
  `bench/vg_verdict.py` (`import-only` / `layer`: expressible);
- nothing under `src/` or `scripts/` imports `bench/` (expressible);
- the leak test passes (`command`, run at the stop hook: expressible);
- files stay under 500 lines (no verb: NOT expressible; the first entry in
  the expressibility record).

## 9. Your decisions

1. **Model and budget**: Sonnet, Opus, or Sonnet headline with an Opus
   spot-check; and a ceiling for the baseline sweep.
2. **Arms**: approve the CLAUDE.md and CLAUDE.md+hooks arms (section 1.4,
   `arms.yaml`).
3. **Where runs execute**: Docker in WSL, a cloud VM, or another machine you
   name (not the field machine).
4. **Holdout custody**: a separate private repo, or an encrypted archive.
5. **Billing**: an API key for sweeps (a subscription will hit limits).
6. **Python only** for this round.
7. **Taxonomy**: approve [`taxonomy.md`](taxonomy.md) as the starting set.
8. **This repo's rules** (section 8): which to state before phase 1.
