# h022-kind-scopes

- **Status**: closed, not supported (2026-11-28). Proposed by Ben the same day. Step 0: the stop rule did not fire (44 of 212), but route and effect kinds have 0 rules. Step 1: the two kinds that do have rules (tests 25, families 11) are already reached by a folder scope (tests 25 of 25, families 9 of 11). Nothing built.
- **Origin**: not a bench failure. A design question from Ben: by what vocabulary does a rule say where it lives, and how does a hook use the IR to give the rule at the right moment?
- **Category** (`bench/taxonomy.md`): `routing-miss`, for code that does not exist yet when the rule is written.
- **Layer**: Hooks (routing): `src/shared/scope_route.ts` (the one scope predicate), `scripts/cli/scope_rules_context.mjs` (h011, rules pushed after an edit). Derived facts are read, not changed.

## The question in one example

A person states: "API endpoints use gRPC, behind the proxy." Later a session adds a new endpoint, in a new folder, with plain HTTP.

- A scope of `files: ["api/"]` does not reach it: the folder is new.
- A scope of `stack: ["grpc"]` does not reach it: the file does not import gRPC. That is the mistake.
- A scope of `all` reaches it, with every other rule. A scope that fires everywhere selects nothing.

The IR knows, as soon as the edit is parsed, that the new function is a `route` entry point. No scope can say so.

## Mechanism

A rule's scope (`RuleScope`) can name four things: `all`, entry point ids, files or folders, and tool names. Three of them name things that exist today. Only `stack` follows facts, and it follows a fact (an import) that is absent in exactly the case where the rule is broken by using something else. So a rule about a KIND of code cannot be routed to new code of that kind: `scopeReaches` has no term for a kind.

## Step 0, before any code: a census (zero tokens)

The project's habit is to count before building. On the 199 written rules already collected (openai-agents-python 81, fastmcp 81, hono 37) and the field project's 13 ratified rules:

1. Mark each rule whose subject is a kind of code, not a named place. Examples: "every route", "any handler", "all calls to a model API", "code that runs in the browser". A fresh judge marks them; the judge does not see this file.
2. For each such rule, name the IR fact that states the kind (the list under "Change"), or "none".

**Stop here if** fewer than 10 of the 212 rules are kind-shaped with a fact that states the kind. Then kinds are not how people write rules, and the scope is not worth its adjacency.

## Step 0 result (2026-11-28)

**Deviations from the text above, as run:** (1) it was not zero tokens: the judges are models (four runs, about 165,000 tokens each); no VibeGraph token was spent and no project code was read or run. (2) Two independent judges read every rule, not one, so agreement can be reported; a rule is counted only where both said yes and named the same fact. Instructions: `bench/kind_judge.md`. The judges saw neither this file, the threshold, nor any prediction. (3) The field project's 13 rules were read over read-only ssh into a scratch file; only counts are recorded here, and its rules are left out of `verdicts_199.json`.

| | count |
|---|---|
| rules | 212 |
| the two judges agree on yes or no | 206 of 212 |
| both say kind-shaped | 49 |
| both say kind-shaped AND name the same fact and value | **44** |

**Against the stop rule (fewer than 10): 44, so the stop rule did not fire.** But what the 44 are changes what is worth building:

| fact | rules | what they are |
|---|---|---|
| `entry: test` | 25 | "tests must ..." |
| `group` (a named family of modules) | 11 | "adapters ...", "providers ...", "transports ...", "session backends ..." |
| `entry: public_api` | 4 | |
| `runsIn: browser` | 2 | both in the field project |
| `role: model-api` | 1 | the field project |
| `framework: mcp` | 1 | |
| `entry: route` | **0** | |
| `effect: *` | **0** | |

By repository (both-agree, same fact): openai-agents-python 20 of 81, fastmcp 17 of 81, hono 4 of 37, the field project 3 of 13.

**What this says:**

1. **The motivating example has no instance.** Not one of 212 written rules is about route handlers or about calls of an effect kind. The gap the example shows is real in principle and absent from every rule people actually wrote here. The test design above (a new route outside the folder) would test a case nobody has stated.
2. **More than half of the kind-shaped rules are about tests (25 of 44).** A tests rule is mostly reachable today by a folder scope where tests live in one folder. A kind adds reach only where tests sit beside the source (hono). And a test's thread is now kept as its reach only, so the hook path, not the thread path, is the one that could deliver these.
3. **`group` (11) is the largest kind that is about product code, and it is conditional.** The IR states a group only after a person ratifies architecture groups; none of the three repositories has any. So for these 11 the "fact the IR already has" is a fact a person must first state. That is a second ratification step in front of the rule, not a free hook.
4. **Excluding tests and the public API surface: 15. Excluding `group` too: 4** (three of them in the field project). On the kinds the IR stamps with no person's help, the census finds 4 rules in 212.

**Reading it honestly:** the pre-registered threshold passed, and I set it without asking which kinds would carry the count. Had the threshold been "rules of a kind the IR stamps unaided, about product code", the result is 4 and the stop rule fires. I am not moving the threshold after the fact; I am recording that the number that passed is not the number the change was designed around.

**What it changes:**

- The route and effect kinds, and the test in this file built on a new route, are not supported by any written rule. Do not build them first.
- If anything is built, the candidates are `entry: test` delivered at an edit to a test file wherever it lives (25 rules, cheap, the h011 path already keys on the edited file), and `group` scopes (11 rules), which the scope predicate does not have today even though ratified groups exist.
- The `group` finding joins an older one: 11 of 212 written rules name a family of modules the project itself defines. That is the same shape as the region rules tried on the field project, and it is the strongest sign so far of where stated intent attaches to structure.

Raw: `bench/results/h022/census.json`, `bench/results/h022/verdicts_199.json` (ids and both judges' verdicts, public rules only), `bench/results/h022/rules_199.json`.

## Step 1 result (2026-11-28): does a folder scope already reach what the kind would?

Step 0 left two candidates: a tests kind (25 rules) and a family-of-modules kind (11 rules). Before building either, one question, zero tokens: for these 36 rules, is there code the kind would reach and a `files` scope cannot? Method: the three public repositories at their pinned commits, file lists only (`git ls-files`; no repository code run). Script `bench/kind_reach.py`, output `bench/results/h022/reach.json`. The field project's 3 rules are not measured here.

**Tests.** A test file is one named by the language's convention (`test_*.py`, `*_test.py`, `conftest.py`; `*.test.ts`, `*.spec.ts`).

| repository | test files | in a folder named for tests | beside the source | rules about tests |
|---|---|---|---|---|
| openai-agents-python | 436 | 428 (98.2%) | 8 (scripts of agent skills, examples) | 13 |
| fastmcp | 506 | 505 (99.8%) | 1 (an example) | 12 |
| hono | 160 | 8 (5%) | 152 | **0** |

The 25 rules about tests are all in the two repositories where a scope of `tests/` (and `integration_tests/`) reaches 98% or more of the test files, and new test files land there too. The one repository where tests sit beside the source, where a kind would add reach, has no written rule about tests.

**Families of modules.** For each family the 11 rules name, I listed the folders that hold it (my reading of the folder lists; no judge):

| repository | family | where it lives |
|---|---|---|
| hono | adapters | `src/adapter/` and `adapters/` (8 packages under it) |
| hono | routers | `src/router/` |
| fastmcp | client transports | `client/transports/` |
| fastmcp | auth providers | `server/auth/` |
| fastmcp | providers | `server/providers/` |
| openai-agents-python | provider adapters | `models/`, `extensions/models/`, `voice/models/` |
| openai-agents-python | session backends | `extensions/memory/`, `sandbox/memory/`, `memory/` |
| openai-agents-python | handoff filters | one file and its extensions folder |

Each family sits under one to three parent folders. A new member (a new adapter, a new provider) is written under the same parent, so a `files` scope naming the parents reaches it on the day it is written. Two fastmcp rules ("HTTP transports", "components") name a family spread over files that share no parent; those two a folder scope reaches only by listing files.

**Reading it:** in this corpus there is no supported case where a kind reaches code a folder scope cannot. Tests: 0 of 25 rules. Families: at most 2 of 11. The motivating example (a new endpoint in a new folder) had no instance in step 0, and the two kinds that did have instances are already reachable with the scope that exists.

**Decision: `where` is not built.** The falsifier list below did not have this case; it is the same finding as "kinds add a term for nothing", reached before any arm was run. Closed as not supported, 2026-11-28.

**Limits.** Three repositories, all libraries with a conventional layout. A monorepo of services whose route handlers are spread across packages is the layout where a kind could matter, and none is in the corpus with written rules. The family table is one reader's judgement of folder lists.

**Noted on the way, not built:** `scope.files` takes a folder prefix or an exact path, and no glob (`src/shared/scope_route.ts`), although `path_match.ts` already has the glob matcher and `isTestFile` the allow-lists use. A project with tests beside the source would need one of them to scope a tests rule. No rule in the corpus needs it.

## Change (proposed, not built)

One new optional scope term, `where`, stated only in facts the IR already stamps. No new vocabulary is invented:

| `where` key | values | fact it reads |
|---|---|---|
| `entry` | `route`, `cli`, `test`, `public_api`, `model` | `EntryPoint.kind` |
| `framework` | `mcp`, `command`, `flask`, `express`, ... | `EntryPoint.framework` |
| `effect` | `http`, `db`, `fs`, `subprocess`, `log` | a node's `effectKind` |
| `role` | `database`, `model-api`, `queue`, `platform`, ... | the stack index's role of a tool the code uses |
| `runsIn` | `browser`, `server` | `runs_in.ts` |
| `group` | a ratified architecture group | `.vibegraph/architecture.json` |

Two readers:

1. **Routing a prompt** (`scopeReaches`): a `where` scope reaches a thread whose entry point, effects, roles, side or group match.
2. **After an edit** (the h011 path): the hook compares the IR of the edited file before and after. An edit that ADDS a node of a kind (a new route, a new HTTP call, a first use of a database role) gives the rules whose `where` names that kind and which this session has not had. This is the case no present scope reaches.

`where` is a routing term only. It does not change what any check verifies. A check's own scope stays as it is.

## What this does not do (say it in the product too)

- It delivers a rule at the right moment. It does not make the rule checkable. In the example, "uses gRPC" can be a check; "behind the proxy" is configuration, which no verb reads.
- It arrives one edit late: the rule is given after the edit that creates the endpoint. Before any code exists the IR has nothing to match. The plan mode could close that (a planned boundary of kind `http` can route rules); that is a separate hypothesis.
- A skill Claude calls while planning was considered and not chosen as the first route: a skill is pull, and the bench result is that push beats pull (rules left on disk were not opened).

## Adjacency

- **One predicate.** `scopeReaches` serves the hooks, `check`, the Rules panel's "reaches N threads" preview, the export and the MCP tools. A new term reaches all of them at once; the preview must count with it, or it becomes a second opinion.
- **Breadth.** A kind that most threads have (`effect: fs` in a script-heavy project) selects nothing, the lesson of the generic skills (47 of 47 threads). Report each `where` scope's reach as "N of M threads" when the rule is stated, and warn above a share fixed before measuring (proposed: one half).
- **Context budget.** The post-edit rules line shares the 9,500-character cap; findings go first. A kind match must not displace a finding.
- **Dedup.** Per session, as today: a rule given once is not given again, reset by a compaction.
- **Latency.** The post-edit hook already re-parses the edited file. The before/after comparison reads IRs it already holds. Measure it; do not assume it is free.
- **Slim test threads.** A test's thread holds no effects or roles, so `where: effect` and `where: role` cannot match one. That must read "not read", never "does not match", and a rule that routes only by such a term to tests says so.
- **Unknowns.** A call whose effect is unknown (`dynamic`, `unresolved`) is not "no effect". A `where: effect` scope must not treat unknown as absent in a way a reader takes for a guarantee. Routing may miss; the rule's own check, where it has one, is what holds.
- **Schema.** `scope.where` is additive in `constraints.json`. An older version that reads a rule with `where` must keep the field on save (the 2026-10-02 round-trip lesson).
- **The standing of verbs** is untouched: no verb changes.

## Test (pre-registered before any run)

Tier 3 style tasks, on a repository in the corpus that has routes, in two arms that differ in one thing: the rule's scope.

- **Arm F (files):** the rule scoped to today's API folder.
- **Arm K (kind):** the same rule, same text, scoped `where: { entry: "route" }`.

Three tasks, each asking for a feature whose natural implementation adds a route OUTSIDE the scoped folder and breaks the rule. The task prompt does not name the rule or the folder. Eight runs per arm per task. The control must be able to fail: first confirm, on plain Claude with no rule delivered, that the natural implementation breaks the rule in at least half the runs. If it does not, the task cannot show anything and is replaced (the h013 lesson).

Measured per run: was the rule in the session's context before the session ended (from the hook log), and did the final tree keep the rule (the oracle).

## Prediction

- Arm F: the rule is not delivered after the new route is written (0 of 24 by scope; the session-start one-liner still lists it).
- Arm K: the rule is delivered at the edit that adds the route in at least 20 of 24.
- Rule kept: K above F. I do not predict by how much. Earlier results (rules delivered in any form are kept; anchoring helped only under narrow conditions) say the session-start line may already be enough, in which case K equals F on outcomes and the gain is only in what is delivered when.
- False positives: no rise. No correct edit is blocked, because nothing here blocks.
- Context: characters of rules delivered per session, K against a third arm with the rule scoped `all`. K should be lower.

## Falsifier

Any one of these means the mechanism is wrong or not worth building:

- Step 0: fewer than 10 of 212 rules are kind-shaped with a stating fact.
- Arm K delivers the rule at the new-route edit in fewer than 12 of 24 runs (the IR does not see the kind in time).
- Rule kept is the same in F and K, and K's context is not lower than `all`: the session-start line does the work, and the scope adds a term for nothing.
- A `where` scope reaches more than half the threads in two of the three repositories: kinds are too coarse to select.

## Not to do

- No vocabulary of component kinds beyond what the IR already stamps. A kind the IR cannot state is a label, and a label drifts.
- No guessing a kind from a name or a folder.
- No blocking on a kind match. A kind routes a rule; only a check with standing blocks.
