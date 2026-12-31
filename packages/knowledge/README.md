# @bjamina/vibegraph

[VibeGraph](https://github.com/BjaminA/vibegraph), both halves. Apache-2.0.
What it is worth to an agent was measured, and the answer is modest: read
"What was measured" in the repository's README before relying on it.


```
npm install -g @bjamina/vibegraph
vibegraph view /path/to/project     # the visualisation, at the URL it prints (http://127.0.0.1:4200)
vibegraph init --hooks --skill && vibegraph export   # Claude Code, enforced
```

**With Claude Code, the recommended setup is the hooks** (in the project):

```
vibegraph init --hooks --skill
```

From the next Claude Code session on, every prompt gets the contracts, rules
and approved skills of the threads it names, and every edit — Write, Edit or
a shell command — is re-checked against the stated rules: a new violation
stops the edit with the rule, its reason and the offending call, and Claude
fixes it. Zero tokens; the hooks live in `.claude/settings.local.json` (per
user, never committed) and `init --remove-hooks` takes them out. Measured
later on a public repository, 16 runs an arm: the hooks kept the rules no
better than a `CLAUDE.md` that states them (10 of 16 against 11 of 16).

**`--skill`** installs a Claude Code skill (`/vibegraph`) that teaches a plain
Claude chat to set all of this up and use it — state rules with their reasons,
check before finishing, what to do when a hook blocks. `init --skill --user`
puts it in `~/.claude/skills/` so every project on the machine has it; then
you can just ask Claude to "set up VibeGraph here". It also installs four task
skills — `/vibegraph-plan`, `/vibegraph-debug`, `/vibegraph-security`,
`/vibegraph-review` — each pointing Claude at the knowledge files and commands
for that kind of work (`--skills plan,security` to choose).

**`dataflow`** follows what untrusted callers send (request data, the
arguments a language model writes for a tool, a socket's or a queue's
messages, the command line) by name to where it does harm: shell strings, SQL
query text, eval, the URL of an outbound request, a file path, markup a
browser renders, a redirect's location. Each finding names its caller and the
path; a ratified software spec can add the roles of its own operations. It
also lands in each thread contract and in `security.md`. It is name-based and
says so: no findings is not a clean bill.

**`exposure`** lists every server a program starts: where it binds (the
code's default and what the deploys set, which may disagree), what guards its
routes, whether CORS is open, and what its handlers reach. A server exposed
beyond loopback, reaching something privileged, with no authentication guard
before its handlers, exits 1. It is in `exposure.md` too. A Next.js app is
one server: its `app/**/route.ts` handlers, where `next start` binds, and how
many routes check who is calling, only rate-limit, or do neither. A guard is
recognised by its name, or by what the handler does: it refuses with 401 or
403 when a call fails, or returns that call's answer when the call's
definition refuses. A helper in the same file counts, and so does a check made
before the privileged work, not after it. Each server is named as the
architecture names its box ("Next.js app · web").

**`runs-in`** says where each file runs: the browser, the server or both. It
reads `"use client"` and `"use server"`, `server-only` imports, the Next.js
file conventions and package dependencies, then follows the imports. A call
made from the browser is drawn from the app's browser half on the map, and an
`import-only` rule can be scoped to browser code
(`{"rule":"import-only","tool":"@grpc/grpc-js","files":[],"runsIn":"browser"}`).
It also lists a server-only module imported from the browser, a server
variable read there, and a public variable named like a secret.

**`data-zones`** lists the zones the code reads and writes: the file families
under a cache root (`company/{cn}/accounts/snapshot.json`) and the SQL tables
its queries name. For each, it gives the writers and readers, and the shape
each writes or expects. It flags a zone with more than one writing process,
writers that disagree on its shape, and a reader that expects a shape some
writer does not produce.

- SQL is read from the text a call is handed, whatever the client is called,
  so a platform's own query wrappers count. Each query also says which
  database it goes to, when the code says. The text is parsed, so each
  table comes with the columns the statement reads or writes.
- Where the code picks the database at run time (a pool choosing one of
  several environment variables), `databases propose` reads the choices off
  the code and a person agrees which database holds which schemas and tables
  (`.vibegraph/databases.json`). Every lens then says "in <id> (agreed
  binding)". Where the code sends a table elsewhere, that is a finding: a
  binding never overrides what the code sends.
- The project's own DDL (its `.sql` migrations, applied folder by folder in
  file-name order, then CREATE TABLE text in code) is printed as a schema,
  one per database: each table's columns, keys, foreign keys and indexes. A
  table or column the code uses that the DDL does not define is a finding,
  but only where the query goes to a database that DDL defines and no ORM
  writes its migrations.
- Shell and Python writes are read too: redirects, `mv`, `cp`, `tee` and
  `open(…, "w")`. A file name the script decides at run time is a possible
  writer only.
- A test file's reads and writes are fixtures, listed apart.
- Every table and family is **seen**, **declared** (a declared topology or a
  ratified software spec names its writer) or **unseen**, with the reason.
- A store that code in the browser writes is a finding. It says whether server
  code reads that same store, a different one of the same name, or one the
  code does not name.

A `writers-only` rule says who may write a zone:
`{"rule":"writers-only","zone":"md.company","files":["jobs/"]}`. With
`"runsIn":"server"` it says the writes happen only in server code.

**`data-map`** maps the records a project keeps as JSON, JSONL, YAML, TOML,
CSV or Markdown front matter, for a project whose architecture is mostly its
data, and joins them to the code. It costs no tokens, and the YAML, TOML and
JSON Schema libraries are part of the package, so there is nothing more to
install. `--no-code` maps the data alone, without parsing the code.

- **Collections.** A folder of records is one collection. When each record has
  a folder of its own (`<slug>/profile.json`), each recurring file name across
  those folders is a collection instead. Files that name different schemas are
  different collections, and an array of records counts as a file of many. A
  folder of unlike files splits by the overlap of their keys. A single file
  bound to its own schema is a registry.
- **Fields.** Each field is listed with how often it appears and its types.
  The map marks the collection's key, a repeated short vocabulary (an enum)
  and a date.
- **Schema.** A collection is bound to its JSON Schema, either by the records'
  `$schema` (for YAML, the `# yaml-language-server: $schema=…` line) or by the
  one `*.schema.json` beside them, or by a `$schema` URL a local schema
  declares as its `$id`, or by a validator call in the code. The map reports
  the drift in both directions: fields the schema does not declare, required
  fields that are missing, and values outside a declared enum. Schemas nothing
  binds, OpenAPI's components and models declared in code are matched by key
  overlap, never bound by a name.
- **References.** A field whose values name another collection's records is a
  reference. So is a `{type, slug}` object whose `type` names a collection.
  Each reference carries its coverage and dangling count, and a pair of
  references that point at each other is marked reciprocal, with the share of
  links that agree both ways. A field's name only breaks a tie.
- **The code.** Which functions read and write each collection and each
  field, the lineage a thread draws from what it reads to what it writes, and
  the vocabularies (trees, lookups) with the class that consumes each.

Only shapes and counts reach the map, never a record's text. `export` writes it
as `data-map.md`; the viewer draws it as the map's Data lens. Four check kinds
hold the data (`schema-conforms`, `refs-resolve`, `unique`, `field-writers`;
`constraints kinds` shows their shapes), and `stores propose` offers each
collection, with its conventions, for a person to agree.

A **`runs-through`** rule says that paid or privileged scripts run only through
their dispatcher, and optionally under which of the names it is installed as
(its metered tier). The scripts can be listed, or read from the dispatcher's
own table:
`{"rule":"runs-through","table":{"file":"bin/tool","name":"METERED"},"through":"bin/tool","as":["tool-metered"]}`.
Every chain of hops into such a script is followed back to where an outside
caller starts it. A chain that skips the dispatcher is reported with its call
site.

A **`broker-allows`** rule says which command names a platform service may be
handed, where the service starts the command a client gives it and allows it
by name (allowing `bash` would allow everything):
`{"rule":"broker-allows","broker":"@acme","commands":["tool-public","tool-metered"]}`.
The broker is named by its npm scope or one of its client packages. A call
site that hands it another name is reported with its file and line. Where a
project helper builds the command, what it can return is read with the
condition that decides it; a name only possible under a condition the code
does not settle makes the rule unverifiable, never a pass and never a
violation. `brokers --unread` lists the helpers and sites left, and the task
skill `/vibegraph-brokers` has Claude read them and propose a reading
(`claim propose --verb hands --subject <broker box> --object <name|none>
--helper <file:function> | --site <file:line> [--when "…"] [--ships] --cite
<file:line>…`). A reading counts once a person
agrees it (`claim agree`, the inbox), and an edit to a line it cites makes it
stale.

**`findings`** puts these in one list, with the routes and tools no test
reaches. A hooked session receives the open findings on the threads its
prompt names, and on the threads those reach, before any contract text, so a
risk is never the part cut for the inline limit.

**`plan`** designs what does not exist yet, as a HYPOTHETICAL plan kept apart
from the code (`.vibegraph/plan.json`): an objective, planned processes,
stack, data boundaries, primary threads and rules, small by force (capped
sections, refused rather than trimmed). Claude proposes (MCP
`vibegraph_plan_edit`, the hooks send it the plan); you agree, drop, or
promote a planned rule into the real, checked ones. `plan check` measures the
code against it — realised, drifted or not built — so the plan stays a spec,
not a stale document.

```bash
vibegraph plan init "Operators see every pump's wear forecast within a minute"
vibegraph plan check
```

**`software`** crystallises the documents of a tool you build on — a platform
SDK, a database, an API — into `.vibegraph/software/<tool>.json`: its
operations, states, permissions and rules, every item quoting the docs (a
quote not in them drops the item; no quote is labelled INFERRED). You ratify
it; then the stack, the plan (`software plan`, `plan draft --from`), the hooks
and the checks build with it in mind — a rule can check the tool's own API
(`*.get_blob`).

```bash
vibegraph software add blobstore --from https://docs.example.com/blobstore   # one model call
vibegraph software ratify blobstore
```

**`view`** starts the web app — the architecture map, threads traced across
files and languages, running code to a node, editing through a chokepoint
that refuses changes outside the node, rules, skills and agents. The walkthrough
is [docs/guide/VISUALISATION.md](https://github.com/BjaminA/vibegraph/blob/main/docs/guide/VISUALISATION.md).

**The knowledge commands** write what VibeGraph derives from a
codebase, and what the people who run it have stated about it, to
disk for a Claude that has no VibeGraph. Zero tokens by default: nothing
`init`, `export`, `check`, `constraints` or `seeds` writes comes from a model.
Four things do spend tokens — `classify`, `architecture --propose/--modify`,
`brief codebase` and `skills draft` — and each says so in its usage line.

The full guide, with every command and a team workflow, is
[docs/guide/CLI.md](https://github.com/BjaminA/vibegraph/blob/main/docs/guide/CLI.md).
Every command, and every file VibeGraph can write with what each is for, is
in two tables:
[Commands and files](https://github.com/BjaminA/vibegraph#commands-and-files).

**Install** (Node 20+ and Python 3.10+ on your PATH):

```
npm install -g @bjamina/vibegraph
vibegraph --version        # also installed as `vgk`
```

The examples below use the `vibegraph` command the install puts on your
PATH (`vgk` is the same command).

```
vibegraph init              # one marked block in CLAUDE.md pointing at the folder, + the gitignore line
vibegraph export            # writes .vibegraph/knowledge/ under the cwd (seconds, no model)
vibegraph export . --task "add a `region` column to `insert_readings`"
vibegraph check             # verifies every stated rule's checkable half; exit 1 names the node
vibegraph classify --dry-run   # the tools no table knows, with the evidence a model would get; spawns nothing
vibegraph classify --apply     # SPENDS TOKENS: asks a model, stores each answer labelled as a model's
```

Then run Claude as you normally would. It reads CLAUDE.md, which now says
to read the folder's index first. Re-run `export` after you edit; the
folder is a snapshot.

Python 3 and libcst are required for the parse step (Python, Bash,
TypeScript, C++, Rust, SQL and GDScript are read; Python through libcst, the others through
committed tree-sitter grammars). When libcst is missing the tool installs it
into a directory it owns and tells you where. `init` needs neither.

Shell inside another file is read as Bash, as part of that file: a GitHub
workflow's and a composite action's `run:` steps (and an ssh deploy's
`script:`), a Dockerfile's RUN / CMD / ENTRYPOINT, a Procfile's processes and
a systemd unit's Exec lines. Each script sits at its own lines, each file is a
thread whose commands hop to the project scripts they run, and each can be
edited in place: the file around a script is checked after every edit, and an
edit that would change it is refused. A step in another shell (`pwsh`), a
folded `run: >` block, a quoted script with escapes and a Dockerfile exec form
with a quote inside it are not read, each said with why. A Dockerfile, a
Procfile or a unit file starts a process and is not drawn as one on the map.

`init` writes two files you own, both idempotently: the CLAUDE.md block
sits between `<!-- vibegraph-knowledge:begin/end -->` markers and is
replaced on a re-run, never duplicated; `.vibegraph/knowledge/` is added to
`.gitignore` once. `init --print` shows the block and writes nothing. No
hook or setting is installed unless you pass `--hooks` (or `--skill`).

## What it writes

Every file names its kind: **derived** (a script read it from the code),
**stated** (a person wrote it, with provenance on each line) or **observed**
(a consented run saw it).

- `README.md` — the index, in reading order.
- `constraints.md` (stated) — the operators' rules with their reasons, from
  `.vibegraph/constraints.json`. They are not in the code; they are the part
  of a task that cannot be inferred.
- `threads/INDEX.md` and `threads/<entry point>.md` (derived) — one contract
  per logic thread: what enters and leaves, every external call with its
  literal call text and the tool it leaves through, round trips inside loops,
  the thread's stack, the hops that leave its language or process, what it
  reaches and what reaches it, and the stated rules routed to that thread.
- `flows.md` (derived) — every hop that leaves a thread's language or
  process, terminal to terminal: the page, the literal it hands the
  platform, the script that runs, what that script leaves through — and a
  reverse index of what runs each target. Read top-down from what the user
  sees to the script that ingests; read the index bottom-up for the reverse.
- `architecture.md` (derived + stated) — the whole system on one page: the
  start-here story, the system in a dozen arrows (Bird's-eye), where each
  process runs (the stated hosts, networks and trust zones, with the
  dispatchers under the process they run in), what each process calls and
  hops to with the protocol and the fact it was read from, what crosses each
  edge, the edges that cross a trust boundary, the subsystems, which threads
  drive which, and what the map leaves out. Anything a person stated is
  marked **stated**; a model's unratified proposal is marked *proposed*.
- `architecture.vibegraph.json` and `architecture.html` (with
  `--architecture`) — the same map as data (format `vibegraph.system-map`,
  schema `schemas/system_map.schema.json`: every record, and each lens —
  Bird's-eye, Overview, Tools, Flows, Payloads, Trust — as the ids it
  selects, plus the hierarchy, subsystems and thread graph) and as a
  self-contained picture with every lens as a toggle. `--archify` also
  writes the model in Archify's schema, for that tool.
- `system_spec.md` (derived + stated) — the tools the project is built on,
  the project funnels that wrap them, and the policies stated about them.
- `skills/<entry point>.md` (model-drafted, then ratified) — the per-thread
  guidance a person, or a model under a recorded human ruling, signed off in
  VibeGraph, with the rules and their reasons. Only a ratified, current skill
  is copied; a stale or draft one is withheld and named with the reason.
  Skills are gitignored in the analysed project, so this folder is how they
  travel.
- `observations.json` (observed, when present) — what consented runs saw at
  each call site, copied verbatim.
- `plan.md` (derived, with `--task`) — the task mapped onto the threads that
  own it, dependencies first. Matching is lexical over the IR: name the
  files, symbols or node ids the task touches, or the plan is empty and says
  so.
- `envelope.json`, `stack.json`, `crossings.json`, `ir/`, `quality/`
  (derived) — the raw forms, only with `--with-ir`. The prose above is what
  a reader used in the measured run; the raw forms go stale on the first
  edit, when the source is the better reference.

## What is a thread, and what crosses between them

A thread starts at an entry point and walks the calls the IR resolves,
inside one language. Entry points are read from evidence, never guessed:
an HTTP route (Express, Fastify, Flask, FastAPI, Next.js App Router files),
a CLI (`main "$@"`, argparse/click, a shebang), a test, a PyTorch model's
forward — and, since M-FLOW:

- **a script whose body is its main** — a shebang script with no `main`
  seeds on its module (the statements that run when the file does);
- **a script another file names** — `"accounts/get_accounts.sh"` handed to a
  platform command, `"${DIR}/lib/rates.mjs"` handed to node: the file that
  path names is run, whatever its own file says (framework `command`, with
  the callers recorded);
- **an MCP tool** — `registerTool("name", …, handler)` makes the handler an
  entry (framework `mcp`), the way a route handler is one.

Rendering is calling: a JSX component element is a call, so a page's thread
walks its component tree down to whatever fetches. And a thread never widens
across a language or a process — what crosses is a **hop**, a weighed claim
over parsed data on both sides: `http` (a URL shape → the route that serves
it), `command` (a script-path literal → the parsed script's entry), `tool`
(a tool name → its registration). A hop is `path` when one target answers,
`ambiguous` when several do (all named, none claimed), `unmatched` when the
literal names nothing this project parses — and every hop says what it could
not establish. Named limits, stated where they bite: a handler declared as a
nested function and passed by name (`onClick={handler}`) is not walked
(inline arrows are); a target KEY (`buildBackendCommand("company", …)`) is
not a path, so a table that maps keys to scripts is not read.

To seed something the rules miss, `.vibegraph/manual_seeds.json` takes
`{ "file": "…", "irNodeId": "<function id>" }` — or `"module"` for a file's
top level — in any language; a seed that does not resolve is named in the
README rather than dropped.

## Tools no table can know: state their role

The stack index classifies a dependency by a table of known packages, with
roles such as HTTP client, database, model API (LLM, embedding and vision
services) and agent protocol (MCP). A private platform SDK is on no public
table, so it reads as `unclassified` and the module wrapping it cannot be
recognised as the project's funnel to it. State it once, and it is:

```json
{
  "id": "c1",
  "kind": "stack-policy",
  "text": "@acme/platform-client is our transport; every call to the platform leaves through lib/platform.ts.",
  "scope": { "stack": ["@acme/platform-client"] },
  "source": "human",
  "createdAt": "2026-09-23T00:00:00.000Z",
  "policy": { "tool": "@acme/platform-client", "role": "platform", "rule": "describe", "reason": "no public table can know a private SDK" }
}
```

`describe` classifies without deciding anything about use; `require`,
`prefer`, `forbid` and `replace-with` carry a role the same way. A stated
role applies only where the table is silent, and it carries the constraint's
id as provenance everywhere the tool appears: the stack index, the system
spec, and every boundary in a thread contract that leaves through it. Roles:
`web-framework`, `frontend`, `http-client`, `model-api`, `agent-protocol`,
`platform` (a backend platform behind one client — identity, policy, data and
commands: a Wave, firebase, supabase), `db`, `cache`, `queue`, `tensor`,
`data`, `cloud`, `infra`, `process`, `remote`, `test`, `build`, `utility` (an
in-process library with no I/O of its own), `runtime`.

The table also carries one-line **definitions** for tools whose role alone
under-describes them (the Wave Hub client packages, for one); the system spec
renders them under "Definitions" so a reader knows what a boundary IS, not
only which bucket it fell in.

## …or let a model classify them: `classify`

Every other command here is derived or stated. `classify` is the fallback for
the tools no table and no person has classified: it gathers what the IR
already says about how the codebase USES each one — the import forms, the
calls through its bindings (one hop of local binding followed, so
`const c = new Client()` → `c.send` counts), the files and threads that reach
it, its manifest version, and the lines of the project's own README /
ARCHITECTURE / CLAUDE.md that name it — asks a model for a role and a
one-sentence definition, validates the reply against what was asked (a role
outside the vocabulary, a tool that was not listed, a duplicate: refused and
named), and with `--apply` stores each answer as an **agent-stated**
`describe` policy in `.vibegraph/constraints.json`.

What that buys, and what it does not claim:

- The role reaches everything a stated role reaches — the funnel rule, the
  spec's sections, the thread contracts — **labelled** "role classified by
  c7 (agent, NOT human-reviewed)" wherever it shows. A human's statement
  about the same tool outranks it whatever the file order.
- Re-running never duplicates and never overrides: a tool any existing
  policy already gives a role is skipped, with the reason. Deleting an entry
  is how you ask again.
- **Ratify** by setting the entry's `"source"` to `"human"` (edit the text
  if it is wrong); the label drops to "role stated by c7". **Reject** by
  deleting it; the tool reads unclassified again.
- The model is told which roles derive an effect (an `http-client`,
  `model-api`, `platform`, `db`, `process` or `remote` call counts as a round
  trip, which drives the N+1 warning) so a library with no I/O of its own is
  not given one, and that the project's own unlinked code goes in `unsure`
  with the reason, never a role.
- `--dry-run` shows the evidence and the prompt and spawns nothing;
  `--dossier-out` / `--from-dossier` / `--reply` move the evidence and the
  reply as files, for a machine that has no model. `VG_CLAUDE_BIN` (or `config set claude.bin`) picks the
  Claude; the spawn allows read-only tools, denies the write tools and Bash, and never bypasses your permissions.

Measured on a ~1100-file, four-language production tree: 63 unclassified
third-party tools → 25 once the tables learned the platform class and the
noise was fixed (path aliases and the project's own shell functions had been
listed as dependencies) → **3** after one classify pass, and those three are
the project's own Python modules the linker did not follow, named as such.

**How the tables learn.** Ratified classifications of PUBLIC packages
are table lines waiting to be written: in the VibeGraph repository,
`npm run stack:learn -- <project root>…` reads every ratified `describe`
policy, says whether the table already agrees, disagrees, or lacks the tool,
and prints the lines to paste into `src/shared/stack_taxonomy.ts`. From the
next release the table knows the tool, the stated policy is redundant and
says so, and the next codebase never has to ask. A private SDK is right to
stay a stated policy in its own project.

## The files that shape the export: `constraints`, `seeds`, `skills`

Three files in `.vibegraph/` decide what the export can say beyond the code.
Each has a command, so nothing needs VibeGraph's GUI:

```
vibegraph constraints list
vibegraph constraints add --kind invariant --files telemetry/ingest.py \
    --text "Device ids are never logged in plain text: the operator treats them as personal data."
vibegraph constraints ratify c7      # an agent-stated rule becomes human-stated
vibegraph constraints waive c3 --at app.py:module/health.fn/call@0 \
    --reason "the documented health probe has no store helper" --test tests/test_health.py --dep requests
vibegraph seeds add scripts/nightly.sh          # a script run from a cron outside the repo
vibegraph seeds add telemetry/storage.py:_get_conn
vibegraph skills list
vibegraph skills draft telemetry/storage.py:list_devices   # SPENDS TOKENS
vibegraph skills ratify telemetry/storage.py:list_devices
```

- `constraints` — the stated rules (`.vibegraph/constraints.json`), the
  file the measured runs found load-bearing. `add` stores the rule as
  **human**-stated (whoever runs the command is the human), through the same
  validator VibeGraph's GUI and MCP tool use: a malformed `--check` is
  refused, and a restatement of an existing rule is refused rather than
  stored as a twin. Write the reason into the sentence — it is what a reader
  needs when a case comes up the rule did not foresee. Zero tokens.
  `waive` is for the defensible exception: one site `check` names, your
  reason, and a test that pins the behaviour the exception relies on. While
  the test file (and any `--dep` version) is unchanged the site reads as
  waived, with your reason; when either changes, `check` reports the site
  again until you re-confirm it. Waiving is a person's step; `unwaive` is not.
- `seeds` — entry points a person names (`.vibegraph/manual_seeds.json`),
  for code the discoverer cannot see. A seed is resolved against the parsed
  project before it is written and refused if it would not become a thread.
  Zero tokens.
- `skills` — per-thread guidance a model drafts and a person ratifies.
  `draft` is the second command that spends tokens: it uses VibeGraph's own
  prompt and gates (at least one real IR node cited and none invented, the
  four sections, the injection budget) and writes a DRAFT, which the export
  withholds. `ratify` makes it ratified; the export copies a ratified skill
  while it is fresh — the thread's code and the rules routed to it unchanged
  — and `reaffirm` re-stamps one that went stale but is still right.
  `--dry-run` shows the prompt; `--reply <file>` uses a saved answer.

## Verifying the stated rules: `check`

```
vibegraph check                # every constraint's checkable half, against the code as it is now
vibegraph check --uncommitted  # the working tree's changes are the delta (co-changes needs one)
vibegraph check --json
```

A constraint may carry a checkable half beside its sentence: `callers-only`
(every caller of a target is in these files), `import-only` (only these
files import a tool; `symbols` narrows it to some of the tool's names,
`runsIn` to code running in the browser or on the server), `calls-through`
(every function that calls a target
also calls the guard), and the five quality verbs (`guards`, `not-in-loop`,
`handles-failure`, `annotated`, `co-changes`). `check` runs each against the
IR and reports one of three verdicts:

- **pass** — and what it could not follow.
- **VIOLATED** — with every offender as `file:node`, so the fix is
  addressable. Exit 1.
- **UNVERIFIABLE** — an unknown target, a missing guard, or a dynamic call
  that could be the target. Exit 2. This is not a pass; the code did not
  let the checker decide.

What the check is worth, as measured: replayed over one private project's
history it flagged 8 real mistakes, 2 correct changes and 2 it is unsure of;
a free tool (Semgrep, community rules) found the 6 catches it was compared on; and
every rule had been written after the mistake it flags.

**Running it after every edit.** Claude Code can run a command when a
session stops. This package installs nothing into your settings; if you
want the check on every turn, add a `Stop` hook yourself:

```json
{
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command", "command": "vibegraph check --uncommitted || true" }] }]
  }
}
```

The `|| true` keeps a violation from blocking the session; drop it if you
want exit 1 to stop the turn.

## VibeGraph beside the chat: `/vibegraph-control`

```
vibegraph init --mod            # Claude Code and the project on one machine
vibegraph init --mod --windows  # Claude Code on Windows, the project in WSL
```

This installs a Claude Code plugin into the project's
`.claude/skills/vibegraph-control/`, which ignores itself in git because it
names this machine's paths. In the next Claude Code session in the project,
`/vibegraph-control` opens a VibeGraph pane beside the chat:

- **Inbox**: every decision waiting for you (plan proposals, rules an agent
  stated, rule changes, groups, scopes, skill and spec drafts), each with
  **Agree** and **Reject**. Only your press sends them; the record says you
  decided, through the pane. An item Claude changed after the pane drew it is
  refused, so you never decide on something you did not see.
- **Plan** (and how the code measures up), **Map** (one lens as a picture),
  **Thread** (its contract) and **Rules**.
- **Open in VibeGraph** takes the full viewer to the same place, starting it
  if none serves the project (`view --ensure`).

Claude works through the doors it already has: it proposes (`plan edit --as
agent`, `constraints add --as agent`, `constraint propose`, the MCP propose
tools) and calls `mcp__vibegraph-control__show` with what you are discussing,
so the pane and the viewer follow the conversation. A tool call that would
take your step (`inbox agree` typed as a command, the pane's marker, removing
the marks that say Claude is running) is refused. That guard is a speed bump,
not a lock: a script written to disk and run later is not one of the
session's tool calls.

The viewer can be driven from anywhere the same way: `vibegraph show
<place>` (a thread, a panel, `map:<lens>`, `box:<id>`, `rule:<id>`), the MCP
tool `vibegraph_show`, or a link ending `#go=…`. Claude Code's plugin API for
panes is early access; `claude plugin validate .claude/skills/vibegraph-control`
says what it reads, and `doctor` says when the installed pane is from another
version. `init --remove-mod` takes it out (your step).

## No person in the loop: `autonomous`

```bash
vibegraph autonomous on        # your step; off by default
vibegraph autonomous report    # everything the agent decided, afterwards
vibegraph autonomous off       # hands the agent's rule ratifications back to you
```

With the mode on, Claude takes the decisions that are otherwise yours:
- it ratifies rules, specs, architecture groups, the Brief and the plan
  scope;
- it agrees stores, databases, roots, I/O effects and schedules;
- it trusts documents;
- it runs the plan: starts it, sets its objective, agrees its items, closes
  or reopens it, settles its questions, and promotes a planned rule into
  `constraints.json` (agent-stated and agent-ratified, so `autonomous off`
  hands it back to you like any rule the agent ratified).

Each decision goes through its normal command, is stamped as the agent's
(never a person's), and is logged in `.vibegraph/autonomous-log.jsonl`. A
rule the agent ratifies blocks like yours. A step that spends tokens starts
no second Claude: the agent answers the prompt itself (`--dry-run`, then
`--reply`), through the same checks.

**The agent can add and tighten what constrains it, never loosen it.** It may
state a rule and ratify it, and change its own rules until it ratifies them.
Once a rule is in force (yours, or ratified by the agent), only you can
change it, waive one of its sites, or remove it. Otherwise a session blocked
by a rule could re-scope that rule and carry on. Also yours whatever the
mode: taking out the hooks, skills and pane, a GitHub grant, the run
recorder, and the mode itself.

**Known limitation: a wrong rule written during setup stays.** Setup is when
the agent writes most of its rules, and the asymmetry above has no exception
for it. A rule the agent ratifies wrongly then blocks its own later edits,
and it cannot take the rule back. With no person in the loop, nothing
undoes it until you run `autonomous report` and `constraints remove`, or
`autonomous off`. This is acceptable for a measured run on a throwaway copy.
On a real project it is a trap: read the report soon after a session that
ran with the mode on.

## Where it helps, and where it does not

Measured on 13 questions about one private project (Opus, 2 runs a
question): a session with this folder answered no better than one without it
(6 of 10 closed questions right in both), cost 6% more, and left the folder
unopened in 15 of 26 sessions, which by the test's own rule makes the result
uninformative about the folder. One lead: on three broad questions about
architecture it made 1 claim the code contradicts where plain Claude made 7.

On a small project with a decent README and no stated rules, plain Claude
did as well without it. The value scales with what has been stated, and
with size: a README rule is bound to nothing and drifts as the code moves,
while a constraint scoped to a thread, file or node routes with the code.
That second claim is an argument, not yet a measurement.

## What it does not do

- `init`, `export` and `check` spawn no model; only `classify` does, and
  what it stores is labelled as a model's classification until a person
  ratifies it. Thread skills, READMEs and explanations are drafted and
  ratified in VibeGraph itself.
- It does not route a task semantically. A task that names no code yields
  no plan; `plan.md` says so, with what to do next.
- It does not edit anything. VibeGraph's edit path (a CST patch with
  format-and-diff confinement) stays in VibeGraph.
