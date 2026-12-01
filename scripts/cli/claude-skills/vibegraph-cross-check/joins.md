# The joins and the lenses that took them over

Each join asked one question that needs two facts from two different places. Each names its root class (why no single lens could ask it) and where it now lives. The script ([scripts/cross_check.mjs](scripts/cross_check.mjs)) is a staging area: a new join lands there first, and is promoted into a lens once it has fired on two projects.

## Root classes

| | Root class | The fix |
|---|---|---|
| **R1** | Lenses did not share facts: each derived its own identity, placement and store names. | One identity per process (process_identity.ts, the map's rule), one per store (store_identity.ts), and joins over them (store_placement.ts). |
| **R2** | Rules were scoped by path or name, not by a derived fact. | `import-only` and `writers-only` take `runsIn`; an agreed sentence about where code runs is harvested with that check. |
| **R3** | Recognition was by name list or by language. | A gate by what the handler does with its answer (gate_behaviour.ts); SQL by its text, whatever the client is called; shell and Python cache writes (script_zones.ts). |
| **R4** | Stated state was not re-checked against what was observed. | Every stated path entry against the deploy that runs it and the last host observation; the observation in the proposal's evidence; drift by membership. |
| **R5** | Silence was reported as absence. | Every store line seen, declared or unseen with the reason; test files are fixtures. |

## The joins, retired

| Join | The question | Now answered by | False leads to rule out |
|---|---|---|---|
| **J1** | Does browser code write a store the server reads? | `data-zones` / `findings`: a `browser-write` finding with the database each side reaches: same, different, or unknown | per-user data meant to live client-side; a deploy that points two variables at one database |
| **J2** | Does the stated path run through a stopped process, or name an entry that is gone? | `host` / `findings` / `architecture --drift`: `stated-path-stale`, every entry, through the deploy that runs its file; drift's `pathGone` | a process stopped for maintenance; an observation from another host |
| **J3** | Does a route counted unguarded refuse callers by behaviour? | `exposure`: a gate recognised by what it does, in the handler, a helper in its file, or one call into its definition | a rate limiter that answers 401; a check after the work |
| **J4** | Which stores have no writer, or only test fixtures? | `data-zones`: SQL read by its text through any client; fixtures listed apart; each line seen, declared or unseen | SQL assembled at run time |
| **J5** | Do shell or Python files write into a cache or data root? | `data-zones`: redirects, `mv`, `cp`, `tee` and `open(…, "w")`; a run-time file name is a possible writer | a log or temporary file under the same root |
| **J6** | Is drift being read while a proposal hides the groups, and are groups pinned to box ids? | `architecture --drift`: hidden apart from empty; groups held by id only noted; a split box keeps its group | none known |
| **J7** | Do agreed prose rules about browser code hold? | `constraints harvest`: an agreed direction or stated rule about where code runs gets its `import-only` + `runsIn` check; `check` names the line once it is stated | a rule whose forbidden package is named outside its forbidding clause |

## Adding a join

1. **Generic only.** A join reads VibeGraph's outputs and language-level patterns, never one project's names. Project knowledge enters as rules a person ratified.
2. **It names its root class** and the lens that would retire it. A join with no root class is a one-off check: a rule in that project.
3. **It prints a lead, never a verdict**, and says what to confirm before acting on it.
