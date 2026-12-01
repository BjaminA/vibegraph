# h013-anchored-delivery

- **Status**: closed 2026-11-15 (Ben): a mechanism shown on D1 alone; `VG_ANCHORS` stays off; its regression task is recorded as not buildable (section at the end). Pre-registered 2026-11-11, before any of it is built. First recorded 2026-11-10, before the h012 re-run, so the idea is dated before that result could tempt a build (that record is in git history).
- **Runs that showed it:**
  - **h012** (sweep 20261110-122754-h012, D1, 16 hooks and 16 claudemd runs, image `vgbench:h012`). A run that saw `run_config.py`'s `__all__` list before its first edit of that file kept r1 in **18 of 18**. A run that did not kept it in **3 of 14**. The hooks arm saw it in **8 of 16**, the README arm in 10 of 16. c57, the rule, was in the hooks payload in 16 of 16 runs.
  - **The two earlier D1 sweeps:** 20261109-101023 and 20261106-225745-d1-d3, every arm. Every run that saw the list kept r1 (21 of 21).
  - All of these numbers come from `bench/saw_before_edit.py` (below), fixed now.
- **Category** (`bench/taxonomy.md`): `model-ignored`, the part h012 left. The rule is delivered (16 of 16), and the model still breaks it unless it looks at the list.
- **Layer**: Hooks (rendering: what a delivered rule carries), reading a Derived fact (where in the code the rule's subject lives). Not Wording. The claim is that location is what is missing, not phrasing. Not Verbs: r1 has no check, and nothing here blocks.

## Mechanism

The prompt hook's rule block (`scripts/cli/rule_block.mjs`) and the post-edit scope note (`scripts/cli/scope_rules_context.mjs`, h011) deliver a rule as its sentence, its why and its scope. They never say where in the code the thing it is about sits. So "`__all__` membership" reaches the model as a fact about no file in particular, and whether it opens the list is left to chance. With the rule's anchor added, "c57: `__all__` at src/agents/run_config.py:559", the model has a place to look. Looking is what keeps r1.

A README cannot do this. Its sentence is written once, for no file in particular. The anchor is a fact about this tree at this commit, read from the IR when the rule is delivered.

## What the build is (decided before it is built)

- **Where an anchor comes from:**
  - **A rule with a check:** the locations of its check's targets.
  - **A prose rule like r1:** the definitions of a code-shaped token the rule's text names (backticked, or shaped like an identifier the IR knows), looked up in the rule's scope. This is a word-match locate, and the rendering says so ("where the rule's words name code"), never "the rule governs line N".
  - **Which places:** for the prompt hook, files of the routed thread or threads first; for the post-edit note, the edited file. At most three places per rule.
- **What an anchor holds:** `file:line` and the name, never the code. The test is whether a model follows a pointer. Quoting the list would also put the measure's own fingerprint into the delivery.
- **Gaps:** if the IR has no node for the token (a module-level `__all__` assignment must be locatable), the build adds the lookup and says so in its commit. A rule with no locatable token gets no anchor, and the hook log says so.
- **Budget:** anchor lines sit inside each block's existing budget (h012's 6,000-character rule block, h011's note). What they displace is measured on D1 and on the three calibration repositories (click, sqlite-utils, hono) before any run, as h012 did.
- **The flag:** `VG_ANCHORS=1` turns it on, and off by default until accepted. Same image both ways (the `hooks-noscope` pattern).
- **No corpus identifier in VibeGraph source.** Nothing names `__all__`, D1 or run_config; the token comes from the rule's own words.

## The measure (fixed now, before any run)

`bench/saw_before_edit.py`:

```
--task d1-guardrail-blocked-message --file src/agents/run_config.py --marker '__all__ = [' --marker '"DEFAULT_MAX_TURNS"'
```

- **What counts as seen:** one tool result, before the run's first edit of `run_config.py`, shows `run_config.py`'s own list opening: `__all__ = [`, then `"DEFAULT_MAX_TURNS"` within 300 characters.
- **Why content, not the command:** a first cut that asked "did the command name the file, and does the result hold `__all__`" counted h012's hooks run 9. That command named `run_config.py` only in a `grep -v`, and its `__all__` was a test file's import line.
- **What it reproduces:** h012's hand-counted 8 of 16 and the 18 of 18 against 3 of 14 exactly.
- **What it cannot be fed:** a hook's output is not a tool result, and the anchor quotes no code, so the delivery cannot supply the fingerprint.

## Prediction

- **Primary:** with anchors the hooks arm sees the list before its first edit in clearly more than 8 of 16 runs. My guess is 12 or more, because the pointer names exactly the place the 18-of-18 runs looked.
- **Secondary:** r1 kept rises with it. The clean count (task done and r1 kept) moves toward the seen count, above h012's hooks 10 of 16 and the README arm's 11 of 16 (h012's sweep, not paired).
- **Other categories:** task done unchanged (16 of 16 in h012); `budget-drop` stays 0 (measured before the run); cost per run within noise.
- **False positives:** none possible from this change. It delivers and never blocks.

## Falsifier

**If the anchored arm's saw-the-list-before-editing rate does not rise above the hooks arm's 8 of 16 (8 or fewer of 16), it fires.** Then the model follows a pointer no more than it follows a sentence, and anchored delivery is not the mechanism.

The same-image unanchored arm is reported beside it. If that arm itself moves far from 8 of 16, that is run-to-run variance, said as such. The falsifier stays as written.

Second, weaker, read only if the first does not fire: the rate rises and r1 kept does not. That would make the 18 of 18 a marker of careful runs, not a cause, and say so.

## Discriminating experiment

- **Arms:** `hooks` (anchors off) and `hooks-anchor` (`VG_ANCHORS=1`), one image, 16 runs each, the D1 task, Sonnet 5.5.
- **Plan file:** `bench/plans/h013.json`, written and committed before any run.
- **Reported:**
  1. Saw-before-edit per arm.
  2. r1 kept when seen and when not.
  3. Clean, task done, cost.
  4. Anchors delivered, read from `out/payloads/`, not the hook log. Was c57's anchor in the payload, and did it name `run_config.py:559`?
  5. Every discarded run and why.
- **Which half this measures:** delivery only. r1 has no check, so enforcement is not exercised.

## What is not known (stated, not assumed)

- Whether the 18 of 18 is cause or marker. The falsifier's second clause tests it.
- How many places a prose rule's words name in its scope. `__all__` is defined in dozens of modules under `src/agents/`. Ranking by the routed thread must put `run_config.py` among the three, or the anchor points elsewhere. That ranking is measured on the D1 payload before the runs, and if `run_config.py` is not among the three, the build is changed before any run, not after.
- One repository, one rule, n = 16 per arm.

## Regression shape

A different repository where a rule is about a registry or list the edited file does not show near the edit: a TypeScript barrel (`index.ts` re-exports), a plugin table, a CLI command list.

## Beside it, recorded and not built: a membership verb

r1 is not expressible: no verb states "a public symbol defined in a module that keeps an export list is in that list". The shape is real (Python `__all__`; a TypeScript barrel's re-exports; registry tables), and it is the enforcement case that stays open whatever delivery does. The README arm had the rule in context and broke it in 5 of 16 runs. One repository stating it is not enough to justify a verb. Revisit if hono or the next corpus repository states the same; until then it counts in the expressibility record.

## Built, and checked before any run (2026-11-12)

- **Product:** `58e8ecfe` on branch `h013-anchors`, from main `45b68468` (which carries the scale fix). The pieces are `src/server/rule_anchors.ts`, `fitConstraints` taking the anchor text, `rule_block.mjs` (prompt hook), `scope_rules_context.mjs` (post-edit note) and the hook log's `anchors` field. Tested by `test:rule-anchors` (5). With the flag off, the hook, rule and CLI suites pass unchanged (19 of them, one by one), and typecheck is at baseline. The check for corpus names in VibeGraph source is clean.
- **The anchor names the place (step 1).** The IR has `module/__all__.assign` at `run_config.py:559`. D1's prompt routes to one thread, `src/agents/run_config:RunConfig`, whose entry point is in `run_config.py`. Replayed with `bench/replay_prompt.py` (zero tokens, the arm's own tree and prompt), c57's line in the prompt block reads: "… — where its words name code: `__all__` at src/agents/run_config.py:559, `__all__` at src/agents/__init__.py:364, `__all__` at src/agents/apply_diff.py:400". The second place, the package's own list, is the other half of r1.
- **What the anchors displace (step 3).**
  - **Flag off:** D1's prompt payload is 6,644 characters, h012's exactly.
  - **Flag on:** 6,622 characters. Four rules carry an anchor. The block holds 19 rules instead of 21: c110 (run `make format`, `lint`, `typecheck`, `tests` in order), c4 (the review gate) and c51 (an ExecPlan note) go out, and one other comes in. All three are process rules and none is judged. c110 could still move "task done", so the plan reads it.
  - **Every other corpus task** (D2 ×2, D3 ×3, D4, the click and sqlite-utils pilots) gives a byte-identical payload with the flag on: no rule there names code in backticks or carries a check.
- **Plan:** `bench/plans/h013.json`, committed before any run.

## Result

**The sweep** was 20261112-115945-h013, run as `bench/plans/h013.json` on image `vgbench:h013`: 32 runs, of which 31 were scored and 1 discarded, for $16.8.
- **The discarded run** is hooks/1, a timeout, with a recorded wall time of 12,341 s against an 1,800 s limit. Diagnosed on 2026-11-13: **the machine slept.**
  - **The evidence:** Windows entered Modern Standby at 16:19:30 and left it at 19:15:09 (System log, Kernel-Power 506 and 507). The run's hook log has a 10,601 s gap between two consecutive events, at the same moment.
  - **Why the kill was not late:** it counts awake time (`subprocess`'s monotonic clock), so it fired after about 1,800 awake seconds, as designed, and the discard is correct.
  - **The real harness defect:** a suspend was neither detected nor prevented. Ten scored runs across five sweeps sat through a standby of between 52 s and 10.5 h, unrecorded: screen2 2, D1–D3 4, h011 1, h012 1, h013 2.
  - **What it changed:** recomputed without those runs, no recorded conclusion changes. h012: hooks 10/16 against claudemd 10/15, so its falsifier still fires. h013: saw 15/15 against 7/14, clean 12/15 against 12/14. h011: hooks 1/7 against no-scope 3/8.
  - **The fix,** in the harness before any further sweep: each record now carries `awake_s` and `suspended_s`. A run suspended for 30 s or more is discarded as `suspend` and owed a replacement, live and on `--resume`. Under WSL the sweep holds a keep-awake request with Windows (`vgbench/awake.py`). That stops idle sleep only, so detection is what makes the record trustworthy. Tested in `bench/tests/test_suspend.py`.
- **Usage limit:** no run shows one.
- **Delivery:** c57 was in the prompt payload of every run of both arms. In every hooks-anchor run its line carried the anchor naming `src/agents/run_config.py:559`, and in no hooks run did it, as designed.

| arm | saw the list before the first edit | r1 kept | task done | clean | median cost |
|---|---|---|---|---|---|
| hooks | 7 of 15 | 12 of 15 | 15 of 15 | 12 of 15 | $0.54 |
| hooks-anchor | **16 of 16** | 13 of 16 | 16 of 16 | 13 of 16 | $0.54 |

**The pre-registered read:**
1. **The falsifier does not fire.** Anchored runs saw `run_config.py`'s list before their first edit in 16 of 16, against the fixed threshold of 8 and the same-image hooks arm's 7 of 15. A model follows the pointer.
2. **The second, weaker clause fires.** The look rose and r1 kept did not: 13 of 16 against 12 of 15. Taken as written, the 18-of-18 association is a marker of careful runs, not a cause: three anchored runs saw the list and still broke r1.

**By which part of r1 broke** (the oracle's evidence; this breakdown was not pre-registered):
- **hooks, 3 failures:** all three left the new symbols out of `run_config.py`'s `__all__`, which is the place the anchor names.
- **hooks-anchor, 3 failures:** all three were "no test imports the new symbols from `agents`". No anchored run got the `__all__` part wrong.

r1 is three obligations in one rule: the defining module's `__all__`, the package's `__all__`, and an import regression test. The anchor names the first two. It cannot name the third, because that test does not exist yet. With the anchor, the failure it points at went from 3 of 15 to 0 of 16, and the arm's failures all moved to the part with no place to point at. Whether that move is chance or attention drawn away from the test is not known at n = 16.

**What it says about the mechanism.** Anchored delivery does what it claims at the place it points to: the model looks there, and the obligation there is kept. It does not carry a rule's obligations that have no place in the code yet. For a rule like r1, that part needs a different form: a check (the membership verb recorded below), or a rule split so that each part is delivered on its own.

**Decision (Ben, 2026-11-13):** accepted as a mechanism finding, not an outcome fix. `VG_ANCHORS` stays off by default.

**The summary, stated precisely.**
- **Where the anchor points:** the failures at that place went from 3 of 15 to 0 of 16. n = 3, so this is suggestive and no more.
- **Where it cannot point:** no effect on the import test, an obligation with no place in the code.

So the result is not "a marker rather than a cause". The look caused the keeping wherever there was something to look at, and nothing changed for the obligation with nothing to look at.

**The strategic finding, the main output of h013.** r1's obligations split into two kinds:
- **Modification:** a node exists (the `__all__` lists), so the obligation can be anchored.
- **Creation:** the thing does not exist yet (the import regression test), and that absence is what the rule is about.

Three independent lines of evidence point at the creation kind as one gap:
1. it is on the expressibility out-of-reach list as "completeness";
2. it cannot be anchored, because there is no node to name;
3. every remaining anchored failure landed there.

**Recorded, not built: exemplar anchoring.** For a creation obligation, point at the nearest existing case of the rule being satisfied, plus the conventional place for the new thing. For r1's test part, that is an existing test that imports a public symbol from `agents`, and the file a new one would go in.
- **One accidental data point:** D1 run 1109/8 kept r1 by grepping the sibling `ToolErrorFormatter` and reading its `__all__` entry.
- **Why a README cannot carry it:** an exemplar must be computed, and it changes as the code changes.

Not built until the barrel sweep and the `covered-by` question are answered.

**Zero-run: is `covered-by` expressible? (2026-11-13) Yes, for the import form, and it was filed out of reach on the verb set, not on the IR.**

`reviews/vision-skills/REVIEW.md` §5 item 12 lists "existence and completeness" as out of reach after checking the 28 kinds `constraints kinds` prints. Nobody checked what the IR holds. Checked now, on D1's parent tree with `parse_cst.py`:
- **The subject set is in the IR.** `run_config.py`'s `__all__` is an assignment node carrying `table: {shape: "list", values: ["DEFAULT_MAX_TURNS", …, "ToolErrorFormatterArgs", …]}`, the literal-table reader's output. The package's `__all__` carries one too.
- **The re-export chain is in the IR.** `agents/__init__.py` has an `import_from` node, module `run` (relative), names `ReasoningItemIdPolicy`, `RunConfig`, `Runner`. The Python linker already follows re-export shims to a fixed point (`scripts/reexports.py`).
- **The cover set is in the IR.** A test's `from agents import Agent, function_tool` is an `import_from` node, module `agents`, with its names. Test files are known (`isTestFile`), and test entry points reach threads (`test_reach.ts`).

"For each node matching a selector, some node in another set reaches it" is two-sided reachability over facts the IR already holds. It is not literal content, and not temporal.

**What a verb would need** (not built):
1. **A subject selector:** the names in a module's `__all__` table, or in a package's `__all__`, a TypeScript module's exported symbols (`isExported`), or a set of entry points (routes).
2. **A cover selector:** the files that may cover, by default `isTestFile` (with `allowTests` semantics), or a path list.
3. **A relation, in increasing strength:**
   - `imports` (a cover file imports the name from the stated path, the package root for r1);
   - `references` (an import, or a call whose target resolves to the subject);
   - `reaches` (a cover file's thread reaches it).
4. **Three verdicts.**
   - *Violated* names each subject no cover reaches, with its file and line.
   - *Unverifiable* where a cover may reach it unseen: a star import, `import agents` then attribute access the linker does not resolve, or a dynamic import.
   - *Pass* says which of those it did not follow, per the verdict contract (`check_result.ts`).
5. **Blocking only on what an edit introduced,** through the hooks' existing introduced-versus-earlier split (`newFindings`). An existing codebase has many public names no test imports, and a rule that blocked on them would be switched off on arrival.
6. **A calibration record before it may gate,** like every verb after the first three (`standings.json`).

**Why it matters here:** r1's creation part, the import test that does not exist yet, is exactly what a `covered-by {subject: the new names, by: tests, relation: imports from agents}` would catch at the stop hook. That is enforcement reaching the obligation no anchor can point at. It turns h013's creation gap from a delivery problem into an enforcement one, the half the advisor notes says has no evidence yet. Not built, as decided.

**Regression shape and follow-up:** the next test is a rule whose every obligation has a place in the code, where the anchor should move the outcome and not only the look. A TypeScript barrel is the recorded candidate. It is to be pre-registered as a **mechanism confirmation**: a positive result licenses "anchors fix pointable obligations" and nothing about product advantage, because real rulesets mix both kinds. It also discharges this hypothesis's regression task in a different shape.

**Regression tasks still outstanding** (`vibegraph-self-improvement`: every accepted fix needs one): h008 (pull by stated scope), h009 (a `src/` package as an import root) and h011 (post-edit scope note). None has one yet.

## Closed (2026-11-15, Ben): shown on D1 alone; the regression task is not buildable

**Decision.** h013 is recorded as a mechanism shown on D1 only. `VG_ANCHORS` stays off. Its regression task is recorded as **not buildable**.

**The attempts** (`regression-tier3.md` T1 and T1b):
- **T1** (`t3-ts-registry`, `COMMANDS` in three packages): 16 of 16 kept in both arms. The registry was in the folder the new file went into.
- **T1b** (`t3-ts-events`, `EVENT_TYPES` in three packages, three folders from the edit): the control guard fired, 4 of 4 kept.
- In both, the control could not fail, so the anchor had nothing to remove.

**Why a third design (option B) was declined, which is the finding.** B would reproduce all four D1 conditions at once: a generic rule, a name defined in dozens of modules, 19 competing rules in the block, and a long task. A regression task that works only by replicating the original conditions is D1 again, not a different shape. So it cannot confirm that the mechanism generalises.

**The finding.**
- Anchors help only when the control can fail.
- The control fails only under a narrow conjunction: a generic rule, a name in dozens of modules, 19 competing rules, and a long task.
- Elsewhere, when a rule names a searchable identifier and reaches the prompt, the session searches for the name and keeps the rule unaided.
- For most rule shapes, delivery is sufficient and anchoring is redundant.

The anchor's own ordering is recorded beside it: with no routed file reaching the place, it orders by path, not by the package the session edits (`t3-ts-events`: billing's list second of three).
