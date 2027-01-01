# bench/arch: does the architecture map group the right things?

This measures the groupings VibeGraph has today, so a new one can be compared with them. It runs offline, calls no model, and analyses throwaway copies of small projects whose correct answers are written down in [`answers.v1.json`](answers.v1.json).

The current results are in [`bench/results/arch/1a-baseline.md`](../results/arch/1a-baseline.md).

| Command | What it does |
|---|---|
| `npm run bench:arch` | builds the report and the timings and saves both (one to two minutes) |
| `npm run bench:arch -- --no-timing` | the report alone (a few seconds) |
| `npm run bench:arch -- --out DIR` | saves somewhere else |
| `npm run bench:arch:check` | rebuilds the report, compares it with the saved one, writes nothing in the repository. Exit 1 means it differs, with the lines, or that none is saved. Exit 2 is an error |
| `npm run test:arch-bench` | tests the scorer, the controls and the answer key |
| `npm run bench:arch:1b` | the candidate components (1B): report and timings, a few minutes. Takes `--no-timing` and `--out DIR` too. See [Candidate components](#candidate-components-1b) |
| `npm run bench:arch:1b:check` | rebuilds the 1B report and compares it, as above |
| `npm run bench:arch:1b:compare` | writes the comparison of the original 1B run with the current one. With `-- --check` it rebuilds and compares, and writes nothing. See [The corrected baseline](#the-corrected-baseline) |
| `npm run test:arch-candidates` | tests the candidate view, the preview, the choice rule, the freeze and the comparison |

A fresh checkout needs `npm ci` and the Python packages in `requirements.txt`.

## What is measured

**Units.** Two kinds, scored apart.

- *Entry points*: every one discovery finds, except tests. Its group is the box that lists it.
- *Files*: every source file the walk sees, whether or not a frontend can parse it. Its groups are the groups of every thread that reaches it, so a shared file can have several and an unused one has none.

A file is in one of three states: *not parsed* (no frontend reads it, or the parse failed), *parsed but unassigned*, or *placed*.

**Axes.** One pair of units can have a different answer on each.

| Axis | The question |
|---|---|
| logical | Do they belong to one responsibility? |
| runtime | Do they run in one process? |
| deployment | Are they packaged together? |
| trust | Do they act as one identity? |

**Labels.** A pair is *must-link*, *must-separate* or *ambiguous*, and carries the reason. An ambiguous pair moves no rate. The report lists how each one was placed.

**Scores.** Two units are predicted together when they share any group.

- Precision: correct links divided by all predicted links on must-link and must-separate pairs.
- Recall: correct links divided by all must-link pairs.
- Abstention: a pair with a unit in no group. It is counted on its own. On a must-link pair it is also a miss.
- Coverage ("Placed"): placed units divided by all eligible units, labelled or not.
- Unsupported placement: a unit the key says has no single owner, placed in exactly one group, or a placed id that is no eligible unit.
- A rate with nothing to divide by is `null` in the JSON and `unavailable` on the page. It is never 0 or 1.

Cases are added up before a rate is taken.

## What each method claims

A method is scored only where the code says it means something. Each claim and its reason is in [`methods.mjs`](methods.mjs).

| Method | Claims | Read from |
|---|---|---|
| Family and package clusters | runtime, deployment | the cluster for runtime, its package root for deployment |
| Groups re-formed from facts | trust, deployment | groups formed on an identity for trust, groups formed on a package root for deployment |

`regroupFromFacts` puts each cluster in one group: by identity when the code shows exactly one, by package root otherwise. So a group says one thing or the other. A cluster with a known identity gets no deployment answer, and that is why the method abstains so often there.

Neither method claims the logical axis. The report also gives the logical score their boxes would get if someone read them as components, in a section marked *diagnostic, not a claim*.

## The cases

| Case | Set | Why it is here |
|---|---|---|
| `reporting_app` | headline | one process with billing and reporting, a shared logger, two workflows over one table, an unused library, a folder of unrelated handlers and one file no frontend parses |
| `reporting_app_heldout` | held out | the same program and labels, with folders and files renamed and the order changed. Reported apart |
| `views_demo`, `processes_demo`, `library_only` | headline | existing fixtures with several processes, one package or no manifest. Labelled only on axes their code supports |
| `fleet_telemetry` | pending | the example project, with labels nobody has reviewed. Reported apart, in no total |

The fixtures never say what the answer is. The key names units by logical keys, and the held-out case supplies its own path for each key.

> [!QUERY] Q1 · open

| Question | Are the `fleet_telemetry` labels in `answers.v1.json` right? Read each pair's rationale, correct or delete the wrong ones, then set the case's `status` to `authored` and its `set` to `headline`. Without an answer they stay out of every headline total. |
|---|---|
| Your response | |

**Controls.** Two groupings nobody would ship go through the same scorer: every unit in one group, and every unit alone. Against a bar of 0.9 the first must fail precision with full recall, and the second must fail recall with no precision to give. If they do not, the scorer is broken. The bar is no target for a method.

**Input order.** Each case is rebuilt five times with its parsed files, entry points and threads shuffled by a fixed seed. Assignments, groups, boxes and lines must all match the unshuffled run. The parse itself is not shuffled. The held-out case covers source order.

## Where things stop

The report follows `reporting_app` and `processes_demo` from folder to exported map. In order:

1. **Walk.** `walkSources` (`src/server/source_walk.ts`) sees every file. Code no frontend reads stops here and is only counted in the coverage ledger, which names at most three files of each kind. In `reporting_app` that is `Receipt.vue`.
2. **Parse, link, discover, extract.** `buildPolyglotEnvelope` (`scripts/regen_polyglot.mjs`) gives each entry point a thread. A file no thread reaches keeps its parsed form and goes no further. That is the unused barcode library. A test is an entry point and stops at the next step.
3. **Cluster.** `buildArchModel` (`src/server/arch_model.ts`) puts each entry point in a box by framework family and package root. `familyOf` leaves out tests and launchers such as a Dockerfile. From here a file is only a number on a box: the cluster keeps `files: 9`, not the nine names.
4. **Edges.** The same function draws a call only when a rule names its tool and the tool's role is a boundary, such as a database or an HTTP client. Calls to the language itself, to Express and to the logger's `console.log` are left out on purpose. Calls no rule can name are counted in `unplaced.unattributedBoundaries`. A crossing with no matching entry point is counted in `unplaced.unmatchedHops`. A process start such as `fork` shows as a crossing and not as a tool call.
5. **Fact groups.** `regroupFromFacts` (`src/server/arch_regroup.ts`) places every cluster, so nothing is lost. It is a proposal until a person ratifies it. The benchmark ratifies it in memory.
6. **Hierarchy.** `stampHierarchy` (`src/shared/arch_hierarchy.ts`) gives each box one innermost group.
7. **Export.** `buildSystemMap` (`src/server/system_map.ts`) carries every box, edge and entry point. A file appears by name only when an entry point, an edge or a piece of evidence mentions it. `tax.ts` and `log.ts` are on a thread and still appear nowhere in the exported map.

Two features that meet in one table are not a crossing. Billing writes `invoices`, reporting reads it, and the map shows one box that calls PostgreSQL and both reads and writes its tables.

## Timing

Times are saved apart, in `1a-timing.json`, with the exact command, revision, machine and definitions.

- *Cold*: a fresh Node process per trial, from start to exit, with no VibeGraph cache.
- *Warm*: stack, crossings, model and regroup rebuilt in one process on an envelope already parsed.

Trials run one after another. Close other work first.

## Candidate components (1B)

The logical axis has two new methods. Both read the same evidence and differ in one step, the partition.

| Method | How it divides | Where |
|---|---|---|
| simple | piece by piece, from private helpers to shared ones | `src/server/arch_candidates_partition.ts`, what `vibegraph architecture --candidates` prints |
| Leiden | a seeded community search over the whole graph | `leiden.mjs`, here only |

They are compared with the existing clusters read as components, which nothing in the product claims, and with the two controls. The results are in [`1b-partition.md`](../results/arch/1b-partition.md), with cost apart in `1b-timing.json`.

**Sets, never added together.**

- *Core*: the 1A cases with logical labels, and the renamed copy apart from them.
- *Development*: `dev.v1.json`, three projects written for 1B. The method was written with core and development in view, so a score on them is no test of it.
- *Held out*: `holdout.v1.json`, written by someone who was not told the method. It was opened once, after the freeze, with `--open-holdout`. It is open now, so every run scores it.
- *Pending*: labels nobody has reviewed.

**Protocol.** [`1b-protocol.json`](1b-protocol.json) holds the success bar, the choice rule and every parameter with its reason. `freeze1b.mjs` adds the content hashes of the method and of the held-out set, once. After that `--open-holdout` refuses when a frozen file changed, unless `laterChanges` declares it with a reason and an effect.

**How the two methods decide.**

- *Weights*: the simple method has none, only shares of a count. In Leiden a line weighs 1 divided by the number of users of what is used.
- *Seed*: Leiden's is 1. The simple method uses no random number.
- *Stop conditions*: the simple method makes one pass. Leiden stops when a round changes nothing, or after 20 rounds. A workflow walk stops at 500 units and says so.
- *Cycles*: units that depend on each other in a circle move as one, with one exception. A cycle that at least three parts and more than half of the project belong to is listed and is not joined as one, though single lines in it can still join code.
- *Size*: no component has a size limit. A boundary that some evidence crosses is always listed. Of the pairs of components that only meet in something shared, or in a start, the output lists 5,000 and counts the rest, each pair once.
- *Why the members of a component are together*: the simple method records a reason for a join made through one shared or private piece of code or one store. It records none for a join inside a file, for a circle, or for users joined because they share most of what they use. So the output does not give a reason for each join. It gives at least one reason for each component, checked against the finished component: a recorded one that still holds, or else one read from the component's own facts. Leiden records no reason for a join, and a component in which it put several pieces of code together says so.
- *Why a boundary is there*: each listed boundary says what lies between its two sides. It lists every piece of evidence that crosses it, with file and line. For each shared service, shared store or start that both sides meet in, it holds a reference to that record and one file and line for each side. The record holds the symbols and the other lines. The one-line reason is a summary: it counts what crosses, names at most four of the things both sides meet in, and counts the lines inside each side. It gives no cause for the two being apart.
- *Why something is shared, a start or unassigned*: a shared service or store says how many pieces of code use or write it and in how many components they ended. A start says how many files with entry points of their own it imports or calls, or how many pieces of code it alone uses. Unassigned code says what the evidence ties it to. These are counted when everything is placed.

### The corrected baseline

The parser used to link a Python call only to a function written above it. That was corrected on 2026-12-29, after the held-out set was opened. So there are two 1B results.

| Files | What they are |
|---|---|
| [`1b-original/`](../results/arch/1b-original/1b-partition.md) | the run that 1B is judged on, kept byte for byte. A test pins the three files by hash |
| [`1b-partition.md`](../results/arch/1b-partition.md) | the same method, projects and labels on the current code. `bench:arch:1b:check` compares with this one |
| [`1b-corrected.md`](../results/arch/1b-corrected.md) | what differs, pair by pair |

The corrected figures are a baseline for later work. They are not evidence on unseen projects. Of the four held-out projects only `vet_clinic` changed. Over all four, the simple method finds 45 of 70 links where the original run found 46, and 45 of its 49 joins are right where it was 46 of 47. The timings were not measured again, so `1b-timing.json` is the original file.

### What the held-out set can still show

**The held-out set has been used.** A changed method needs a new held-out set before it can claim anything. A better score on this one would only show that the change fits projects already seen.

**How far to trust the held-out labels.**

- Both labellers were Claude sessions, not two people. Their agreement is weaker evidence than agreement between two engineers.
- They agreed on 188 of 208 pairs. On the other 20, one of them said ambiguous. They never gave opposite answers.
- A pair they differed on became ambiguous. That turned 3 firm labels of the first labeller into ambiguous ones. The other 17 were ambiguous already.
- `holdout-second-labels.v1.json` keeps both labels for every pair. The held-out hash does not cover that file. It covers `holdout.v1.json`, which holds the merged labels, and the projects.

**Known limits of the simple method, seen on the held-out set.** They are recorded and not fixed, because a fix made now would be fitted to this set.

- Between files, reading a table joins nothing. Inside one file, a function that only reads tables, and writes none, is kept with the code there that writes what it reads, or with others that read it. That needs one answer in the file: either the functions there that write one of the tables it reads, and no other table, are all one part, or there are no such functions and it reads one table alone. A function that reads one table and writes another is not joined by the read, inside a file either. The label "[not used to join: reading a store is no claim to it]" is printed on each read of a table, and is about use between files.
- When three or more standing parts use the code that keeps a table, its other users are left alone, unless those others are more than half of its users. They are joined too when one standing part has more than half of the users and the code that keeps the table is not yet joined to anything. A part *stands* once it keeps a store of its own or several users were joined.
- Two standing parts are not merged because of something both of them use.
- In `hostkeep`, a shell project, the stores that are files on disk were not seen.
- A program that starts another, or calls it over HTTP: the start or the HTTP call itself never joins them. They are joined only by other evidence, such as writing one table.
- In Python, a call to a function defined further down the same file had no link in the original run, so it was no evidence. The parser links it now.

**Stability.** Each case is disturbed four ways: shuffled facts, a folder renamed, an unrelated file added, one call added between two components. The measure is the pairs of units whose relation changed, together or not, among the units both runs hold.

**Component ids** come from the names of the entry points a component holds, or of its symbols when it holds none. Folders are left out, so a folder rename keeps them, with two exceptions. Two components with the same names and the same stores are told apart by their paths, so their ids can change. And a new folder name that marks its files as tests changes what is divided. In a component that holds entry points, renaming, adding or removing one usually gives a new id. The ids of files and entry points hold their paths, so those do change with a folder.

**Peak memory** is the resident set of a fresh process that reads one project's facts and builds the view once. The floor is the same process building nothing.

## Adding to it

- **A method**: append one object to `METHODS` in `methods.mjs` with its claims and a `place` function. It is then scored, shuffled and reported with the others.
- **A case or a label**: edit `answers.v1.json`. An unknown unit, axis or label, or a missing rationale, is refused.
- **More of `reporting_app`**: change the held-out copy with it, and add each new file to both path maps.

| File | What it holds |
|---|---|
| `answers.v1.json`, `answers.mjs` | the labels, and their validation |
| `pipeline.mjs` | the copy, the shipping functions, eligible units, shuffles |
| `methods.mjs` | what each method claims and where it puts a unit |
| `score.mjs` | the scorer, with no knowledge of any method |
| `trace.mjs` | the folder to map trace |
| `report.mjs`, `render.mjs` | the JSON report and its page |
| `timing.mjs`, `cold.mjs` | the timings |
| `run.mjs` | the command |
| `dev.v1.json` | the development labels for 1B |
| `methods1b.mjs`, `leiden.mjs` | the 1B methods, the choice rule, and the community method |
| `report1b.mjs`, `render1b.mjs`, `stability.mjs` | the 1B report, its page and the disturbances |
| `timing1b.mjs`, `peak1b.mjs` | time and peak memory |
| `1b-protocol.json`, `protocol1b.mjs`, `freeze1b.mjs` | what was fixed first, and its hashes |
| `run1b.mjs` | the 1B command |
| `compare1b.mjs` | the original run beside the current one |
