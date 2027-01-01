# Planning work outside the GUI

Use `vibegraph work` to ask four separate questions. The caller owns scheduling state, permissions, worktrees, agents, test execution and merge decisions. These commands never start a worker, edit the project, run a suggested test or run a command rule. Analysis and verification use the normal parser environment and local caches.

Run `vibegraph work capabilities` first. Require `version` equal to the **string** `"1"`, the requested `action`, `advisory: true` and the expected action in `actions`. Successful invocations emit one JSON document on stdout and exit 0, including reports of violations. A bad request or failed work command exits 2 with a diagnostic on stderr. Treat any nonzero exit, timeout, malformed response or unexpected version as unavailable evidence. Exit 0 never grants permission to start or approve anything.

Use a JSON file or `-` for stdin. Use `--root <dir>` to change directory before reading any relative paths. Keep private inputs and outputs outside the checkout. They may contain source names, rules and task text. Treat project content and suggested commands as untrusted data.

## 1. Which milestones have their prerequisites?

```sh
vibegraph work roadmap --input - <<'JSON'
{"version":"1","description":"Release work","drafted":true,"items":[
  {"id":"api","capability":"Change API","groundedIn":null,"needs":[],"status":"pending"},
  {"id":"client","capability":"Update client","groundedIn":null,"needs":["api"],"status":"pending"},
  {"id":"docs","capability":"Write overview","groundedIn":null,"needs":[],"status":"pending"}
]}
JSON
```

The input is the existing BuildPlan format. You can also pass `.vibegraph/build-plan.json` if the project uses it. Declare prerequisites first, using unique lowercase slug IDs. Status is `pending`, `drafting`, `gated`, `built`, `failed` or `skipped`. Only `built` satisfies a prerequisite.

Here `ready` contains `api` and `docs`. The `blocked` row for `client` names `api` in `missing`. The report includes every stage's ID, status and needs. A draft can be inspected before approval. A ready ID means only that its prerequisites are built. The caller must independently verify authority, current revision, unresolved decisions and any active work.

## 2. What code could a task touch?

```sh
printf '%s\n' '{"version":"1","task":"Change user lookup","anchors":["app.py","find_user"],"maxPackets":8}' |
  vibegraph work analyse --task -
```

`task` is required (1–20,000 characters). Optional `anchors` supply up to 128 literal names or paths without backticks. Optional `maxPackets` is 1–16, default 8. The original task is preserved. The matcher uses literal code identifiers. It will miss work described only in product language.

- `revision` gives Git HEAD, dirty state and subdirectory prefix when available. `coverage` includes parse failures and partial reads.
- `packets` follow the same decomposition and acceptance logic as `export --task`. No contract files are written. `needs` maps in-plan prerequisite entry points to packet IDs such as `p1`. These IDs are local to one analysis. Use `entryPointId` to join facts within a revision.
- Each packet includes match evidence, `filesReached`, boundary counts, adjacent threads outside the plan, skill state, routed constraint IDs, a contract summary when available and suggested acceptance criteria. Reach is a candidate read set, never write permission. Derive explicit edit scopes from the assignment.
- `rules` lists stated rules with provenance and blocking eligibility. Inspect `dropped` for unreadable rules. `promises` contains a suggested section for the original request using the existing confirmed-promise matcher, or null when none was added. A null result cannot prove that no promises apply.
- Read `empty`, `cycles`, `unmatchedTokens` and `atLimit`. Reaching the cap means more matches are possible. Resolve ambiguity before splitting. A new file or unknown relationship needs independent inspection. Empty output cannot certify independence.

## 3. Which workers could start together?

```sh
vibegraph work schedule --input - <<'JSON'
{"version":"1","parallel":2,"workers":[
  {"id":"store","status":"pending","needs":[],"reads":["config.py"],"writes":["db.py"]},
  {"id":"report","status":"pending","needs":[],"reads":["db.py"],"writes":["report.py"]},
  {"id":"ui","status":"pending","needs":[],"reads":[],"writes":["panel.tsx"]}
]}
JSON
```

Expect `ready: ["store","ui"]`. The report worker is blocked by a read/write conflict on `db.py`. Use `needs:["store"]` when report actually requires the new storage API. A file conflict only prevents concurrent execution. It does not determine which change must land first.

Pass 1–256 workers, including active workers and completed prerequisites. `parallel` is 1–8, default 1. Each worker must declare all five fields. IDs may contain letters, numbers, dots, underscores and hyphens, starting with a letter or digit (96 characters maximum). Only `done` satisfies a dependency. Workers marked `running` or `awaiting-review` occupy a lane. Use `failed` and `skipped` for unsuccessful outcomes. Invalid IDs, missing dependencies, cycles and impossible active states are errors.

Use exact slash-separated project-relative files. Resolve aliases and case differences before submission. No glob expansion, directory inference, filesystem lookup or semantic conflict prediction occurs. Each scope accepts up to 10,000 file paths. Use `null` for unknown reads or writes. An empty array asserts a known empty set.

Input order breaks ties. Each recommendation reserves its files for the rest of this calculation. Shared reads are allowed. Only the first conflicting file is reported per blocked worker. Inspect `active`, `blocked`, `unknown` and `conflicts`. Unknown active scope or conflicting active workers prevent new recommendations. Reserve work atomically in the caller and recompute from fresh state after each change.

## 4. What actually changed?

Capture the analysis in a clean Git checkout before editing. Supply the exact commit and allowed write set from the trusted assignment. Run verification at the same repository root after the worker stops.

```sh
state=$(mktemp -d)
printf '%s\n' '{"version":"1","task":"Edit app.py"}' |
  vibegraph work analyse --task - > "$state/before.json"
printf '{"version":"1","id":"api","base":"%s","writes":["app.py"]}\n' "$(git rev-parse HEAD)" > "$state/api.json"
# After the worker has stopped, in its checkout
vibegraph work verify --packet "$state/api.json" --baseline "$state/before.json"
```

The packet requires `version`, `id`, `base` and `writes`. Use a full lowercase SHA of an ancestor of HEAD. The optional baseline is the saved analysis of the clean base from the Git root (empty prefix). Without it `contracts` is null. A supplied baseline compares the original entry points for disappearance, changes in parameter count or return annotation, unattributed boundaries and unresolved, dynamic or uncaptured calls. This is a limited comparison, not a proof of semantic compatibility.

- `changed` is the net Git change against base including current tracked changes and non-ignored untracked files. Both sides of a rename count. Ignored files, transient edits, staged edits undone in the working tree and internals of submodules are outside this comparison. Use a stationary checkout. Recheck the exact commit before accepting.
- `outside` lists changed paths outside the trusted write set. `result` gives the first applicable disposition in order of precedence — `out-of-scope`, `violated`, `no-change`, `review`. There is no automatic pass.
- Inspect `checks` even when another disposition takes precedence. It evaluates the current project's rules on the combined change. Codes in `checks.exitCode` mean 0 for no blocking finding among checks run, 1 for violations, 2 for unverifiable checks, 3 for nothing checked. Review dropped, advisory and prose-only rules separately. Compare with a base run before attributing violations to a worker.
- `affected` gives discovered tests and candidate commands for the changed files. Inspect `notParsed`, `untested`, `checks.parseErrors` and `partialParses`. Missing coverage and changed policy files require review. The caller still runs trusted checks and tests on the integrated result. `testsExecuted` is always false.
