# The node commands: `vibegraph`

`vibegraph` (also installed as `vgk`) writes what VibeGraph derives
from your code, and what you and your team have stated about it, into
`.vibegraph/knowledge/` — plain files a Claude Code session reads before it
edits. It also verifies your stated rules against the code. These commands
need no browser, no server, and — apart from three clearly marked ones — no
model calls. The same package also runs the **visualisation**:
`vibegraph view <project>` (see [`view`](#view--the-visualisation)).

What it is worth, as measured: a Claude session that can read a project's
**stated rules** keeps them, and one that cannot breaks them. A `CLAUDE.md`
that states the rules does that as well as these files do, and the exported
map was not shown to make a frontier model's answers more right. The README's "What
was measured" section has the numbers and their sample sizes.

Install it (Node 20+ and Python 3.10+ on your PATH):

```bash
npm install -g @bjamina/vibegraph
```

More in [SETUP.md §2](SETUP.md#2-install--one-npm-package).

---

## Reference

For task analysis, milestone dependencies, parallel worker recommendations and Git-based verification, see [the read-only work commands](WORK.md).

### Every command

`vibegraph <command> [<project>]` — the project defaults to the
current directory. **Tokens** means the command asks a model (your `claude`
CLI) and says so; everything else is deterministic.

**Set up**

| Command | What it does | What it writes | Tokens |
|---|---|---|---|
| `init [--print]` | Points Claude Code at the knowledge folder | a marked block in `CLAUDE.md`; a line in `.gitignore` | — |
| `init --readme` | Adds the empty `vibegraph` markers that `readme sync` writes between | the root `CLAUDE.md`, else `AGENTS.md` | — |
| `readme sync [--check] [--force] [--cap]` | Writes what is derived from the code and the stated rules into the project's context file, and one file per group folder | between the markers; nested `CLAUDE.md`/`AGENTS.md` | — |
| `init --hooks [--windows]` / `--remove-hooks` | Installs (removes) the four Claude Code hooks; `--windows` writes them as `wsl.exe` commands for a Windows-side Claude | `.claude/settings.local.json` (per user, never committed) | — |
| `hook install [--target posix\|wsl] [--remove]` | The same hooks without the `CLAUDE.md` block; `--target wsl` = `--windows` | `.claude/settings.local.json` | — |
| `hook run <event> --file <path>` / `--command "<sh>"` / `--prompt "<text>"` | Fires a hook by hand: builds the payload Claude Code would send; the hook's exit codes (0, or 2 blocked) | nothing (a session record under `~/.cache`) | — |
| `doctor` | Are the hooks installed, runnable from this side, and have they fired since installed? exit 0 / 1 | nothing | — |
| `init --skill [--user]` / `--skills plan,…` / `--remove-skill` | Installs (removes) `/vibegraph`, `/vibegraph-setup` and the eight task skills | `.claude/skills/`, or `~/.claude/skills/` with `--user` | — |
| `setup [--json]` / `setup skip software <name> --why "…"` / `skip direction` | The setup in order (software specs, architecture groups, the Brief, rules, hooks; then, not counted, a plan for what you build next): where the project stands and the exact next commands, who may run each and which spend tokens | `.vibegraph/setup.json` (only `skip`) | — |
| `setup grant github <owner>` / `setup revoke github <owner>` | A person lets VibeGraph read that owner's GitHub repositories (a private one's docs, for a spec) with their GitHub login (`gh`, `GITHUB_TOKEN`), for this project; refused from Claude Code | `~/.cache/vibegraph-knowledge` (never the project) | — |
| `view [<path>] [--port n] [--open]` | Starts the visualisation until Ctrl-C | `.vibegraph/` state, as you use the app | only the app's Claude features |
| `view [<path>] --ensure [--json]` / `--stop` | The viewer already serving this project, else one started in the background / stop that one | a record and log under `~/.cache/vibegraph-knowledge` | — |
| `show <place> [--ensure] [--open]` / `show --list threads\|sheets\|lenses` | Takes every open viewer tab to a thread, a panel, `map:<lens>`, `box:<id>`, `rule:<id>`, the Brief or a file (with none open, `--open` opens the browser on the `#go=` link) | nothing | — |
| `init --mod [--windows]` / `--remove-mod` | Installs (removes) the VibeGraph pane for Claude Code: `/vibegraph-control` beside the chat, where only you can press Agree / Reject | `.claude/skills/vibegraph-control/` (ignored by git) | — |

**Know the code**

| Command | What it does | What it writes | Tokens |
|---|---|---|---|
| `export` | Derives everything and writes it for Claude | `.vibegraph/knowledge/` (see the files table below) | — |
| `export --task "<text>"` | …plus the task mapped onto the threads that own it, dependencies first | `plan.md`, `plan.json` | — |
| `export --architecture` / `--with-ir` / `--archify` | …plus the map as data and a picture / the raw IR / Archify's schema | see the files table | — |
| `brief <entry> [--max n] [--contract]` | One thread: its contract, then the verbatim source of its primary functions, then secondary within a budget (`--contract`: the contract alone) | nothing | — |
| `affected <file>… [--uncommitted]` | The tests that reach the changed files, how to run each one, and the threads the change touches | nothing | — |
| `coverage <file>…` | Per file: parsed fully?, what reaches and tests it, unreached functions and why, env vars read, changed since the export | nothing | — |
| `dataflow [--json]` | Untrusted input → shell / SQL text / eval, with the path; exit 1 on an unguarded flow | nothing | — |
| `architecture` | Writes the system map | `.vibegraph/architecture-map/` | — |
| `architecture --candidates [--json]` | EXPERIMENTAL (it missed its accuracy bar, see [below](#architecture--the-system-map-and-the-groups-the-code-cannot-show)): a preview of candidate components, each a guess at one responsibility, with the file and line of each piece of evidence; nobody has approved them | nothing | — |
| `architecture --svg <lens> [--json]` | One lens of the map as a self-contained SVG (what the Claude Code pane draws), with a Markdown list of its boxes and edges | nothing | — |

**State and check what the code cannot show**

| Command | What it does | What it writes | Tokens |
|---|---|---|---|
| `check [--uncommitted \| --git <range>]` | Every stated rule's check: PASS / VIOLATED (names the call) / UNVERIFIABLE; exit 0 / 1 / 2, and 3 when nothing was checkable (not a pass) | nothing | — |
| `constraints list \| add \| remove \| ratify` | The stated rules, their reasons, scopes and checks; `add --cite file:line` records the prose sentence a rule was read from (refused unless it is there) | `.vibegraph/constraints.json` | — |
| `constraints harvest [--min N] [--all]` | Rule-shaped sentences in the project's own prose (CLAUDE.md, READMEs, docs, module headers, docstrings) that name code the IR knows, ranked — a place to read, never a rule | nothing | — |
| `constraints draft [--dry-run] [--reply <file>] [--prompt]` | Rules proposed from the architecture: one model call is shown the processes, tools by role, funnels, hops, silent-fail settings, unguarded flows, the harvest and the census; each rule must cite them, its scope uses the project's spellings, its check is run first. Same as the Rules panel's "Propose rules from the architecture" | `.vibegraph/constraints.json` (agent-stated, for a person) | **yes** — one call |
| `constraint show \| edit \| propose \| accept \| reject <id>` | A rule's history; change it in place (a person), or propose a change with `--why` (an agent, or anything run inside Claude Code) for a person to accept | `.vibegraph/constraints.json` | — |
| `seed(s) list \| add \| remove` | Entry points discovery cannot see (most programs are found from `package.json` and `listen` / `argv` / top-level `await`) | `.vibegraph/manual_seeds.json` | — |
| `skills list \| ratify \| reaffirm \| auto-reaffirm` | Per-thread skills: approve, re-stamp a still-correct stale one | `.vibegraph/thread-skills/` | — |
| `skills draft <entry>… \| --missing` | Drafts per-thread guidance through the grounding gates (reads the thread's lessons) | `.vibegraph/thread-skills/` | **yes** |
| `promise [list] [--for <file>]` / `ask <file \| entry id>` / `gaps` / `rulings <id>` / `add …` / `pick` / `match …` / `close …` / `report`; `intent` / `confirm` / `drop` are a person's | What people must end up with, where a rule about connections cannot say it; `ask` raises questions from what the code reads, writes and calls, and names where it cannot see further; `pick` lists one line each so a session can choose the few a bug breaks, and `match` prints those alone with the written decisions near them. Never blocks, never checked automatically | `.vibegraph/promises.json`, `.vibegraph/promise-ledger.jsonl` (reads a hand-written `direction-truth/directions.json`) | — |
| `direction [<skill>]` / `enable \| disable <skill>` / `set <skill\|dN> --up-front on\|off --when-broken on\|off` | The generic coding skills and the project's agreed rules: where they apply, one skill in full, what Claude is told about each | `.vibegraph/skills.json`, `.vibegraph/direction.json` | — |
| `lessons list` | Rules sessions broke and put right, with the fix | nothing | — |
| `plan init "<objective>"` / `show` / `check` | A hypothetical plan: start it, read it, measure the code against it (realised / drifted / not built) | `.vibegraph/plan.json` (init) | — |
| `plan edit '<op>'` / `agree` / `drop` / `close` / `reopen` | Change the plan by small operations, each one a changelog line (a `rename` op carries every reference; a thread's `entryPoint`, a tool's `via`); `--as agent` records a proposal | `.vibegraph/plan.json` | — |
| `plan promote <rule>` | Copy a planned rule into the stated rules, where it is checked and may block | `.vibegraph/constraints.json`, `plan.json` | — |
| `plan review [--agree \| --reject <s:id,…>]` | Every pending proposal on one page — a diff against what was agreed, its evidence; decide several at once (`--agree all`, or a whole section: `--agree processes:*`; what the other flag names stays its own: `--agree all --reject stack:yjs`) | `.vibegraph/plan.json` | — |
| `plan affected [--uncommitted]` / `plan layers [--apply]` | Plan items a change touches (and names now gone) / each module's layer rule from today's imports | nothing / `plan.json` | — |
| `docs add \| list \| check \| stamp \| remove` | Generated documents and since when each is stale (git, or content once stamped) | `.vibegraph/docs.json` | — |
| `topology add \| run \| check \| show` | The DECLARED topology — stores, zones, principals, grants, decision structures — from the project's own generator | `.vibegraph/topology/` | — |
| `topology who-writes \| can-write \| touches \| explain \| live \| trace` | Ask it; diff it against a read-only live inventory; replay a run log against it | nothing (`live`/`trace --save` keep a copy) | — |
| `plan draft --from <url\|file>…` | Draft plan items from documents and the ratified software specs; a quote not in them drops the item; all proposed | `.vibegraph/plan.json` | **yes** |
| `plan observe` | The direction the code already takes — processes, who each runs as, stores and zones — as proposed plan items; starts a plan when there is none (a person's step) | `.vibegraph/plan.json` | — |
| `plan draft --direction` | The objective, 3–7 principles and box names, drafted from the project's own prose (README, CLAUDE.md, HANDOVER.md, docs/, commits), each quoted | `.vibegraph/plan.json` | **yes** |
| `plan scope [show] [--stale] [--json]` | The plan scope: what the work builds (in), what it does not (out), what done means, what it assumes; each line agreed or waiting. A roadmap is drafted only once it is agreed | (reads) `.vibegraph/plan-scope.json` | no |
| `plan scope draft [--guidance "<text>"] [--dry-run \| --reply <file>]` | Draft scope lines from what VibeGraph holds (the plan, ratified specs, stated rules and groups, the map, the docs, the description), each citing what it was shown; all proposed | `.vibegraph/plan-scope.json` | **yes** |
| `plan scope agree\|drop <line\|all>` | A person agrees or drops lines (refused when Claude Code runs it) | `.vibegraph/plan-scope.json` | no |
| `plan scope add <kind> "<text>"` / `edit <line> "<text>"` | A line of your own, agreed as written; from Claude Code (or `--as agent`) a proposal | `.vibegraph/plan-scope.json` | no |
| `sources [list] [--json]` | The documents VibeGraph reads by itself (README, CLAUDE.md, HANDOVER.md, docs/) and whether drafts may quote each: trusted, not trusted, changed since you answered, not asked yet. Drafts leave out every one not trusted | (reads) `.vibegraph/document-trust.json` | no |
| `sources trust\|distrust <file…\|--all>` · `trust --tracked` | Your answer for documents, bound to their content (an edit asks again); `--tracked` trusts every one git tracks in one step; refused when Claude Code runs it | `.vibegraph/document-trust.json` | no |
| `software add <tool> --from <url\|file>…` | Draft a spec for a tool from its own documents, behind the citation gate; saved as a draft | `.vibegraph/software/` | **yes** |
| `software list` / `show <tool> [--usage]` / `ratify <tool>` / `remove <tool>` | The specs; one with every quote and where the code calls it; accept one (quotes re-checked) | `.vibegraph/software/` | — |
| `software edit <tool>` / `rule add\|update\|remove <tool>` / `unknown add\|remove <tool>` | Change a spec: every quote re-checked, your items marked STATED; your edit keeps it ratified, a model's sends it back to draft | `.vibegraph/software/` | — |
| `software plan <tool> [--param name=value] [--rules s1,s4]` | Put a ratified spec's tool and rules into the plan, proposed, with the project's names filled in — core rules first, as many as the plan's cap leaves room for; the rest are named, `--rules` chooses | `.vibegraph/plan.json` | — |
| `architecture --propose \| --modify "<text>"` | Deployment / trust groups and a start-here path, every item citing what it saw; stored pending. Stops before spending when the project shows no trusted document, no data zone and fewer than three deployment facts, naming the zero-token command that would supply each (`--anyway` is yours) | `.vibegraph/architecture.json` | **yes** |
| `architecture --ratify \| --reject` | Makes the pending proposal stated / drops it (ratifying stores the drift baseline) | `.vibegraph/architecture.json` | — |
| `brief codebase [--estimate \| --dry-run \| --stale \| --reply <file>]` | The Brief: the system's function / method / key features, group changes, names, scopes and a start-here path — every line cited and vocabulary-checked; stored PROPOSED (`--estimate` first says the cost) | `.vibegraph/brief.json` | **yes** |
| `brief codebase show` / `ratify \| reject [spec\|groups\|names\|scopes\|path]` | The pending and ratified Brief (STALE lines marked) / a person decides a section | `.vibegraph/brief.json`, `.vibegraph/architecture.json` | — |
| `architecture --drift` | What changed since the groups were ratified; exit 0 none · 1 minor · 2 substantial | nothing | — |
| `architecture --update` | Extend the ratified groups for what changed (they stay fixed); stored pending | `.vibegraph/architecture.json` | **yes** |
| `scope <box> [--note "…"] [--dry-run]` | Describes one box the code says little about, in the operation vocabulary, every claim citing a line it was shown; stored PROPOSED | `.vibegraph/architecture.json` (`scopes`) | **yes** |
| `scope ratify \| reject <box>` · `scope list` | A person's decision: only a ratified scope reaches In → Process → Out and `architecture.md` | `.vibegraph/architecture.json` | — |
| `databases [list] \| propose [--dry-run]` | Which database each SQL table lives in, where the code picks the database at run time: proposed from the selectors the code shows (a pool's variables each a candidate) | `.vibegraph/databases.json` | — |
| `databases add \| edit <id> [--env A,B] [--names x,y] [--schemas s] [--tables t]` · `agree \| reject <id…\|--all>` · `remove <id>` | Say what a database holds (yours lands agreed, a model's proposed); agree, reject and remove are your steps (also the inbox). Every lens then says "in <id> (agreed binding)"; a binding never overrides what the code sends | `.vibegraph/databases.json` | — |
| `import-roots [list] \| gaps \| propose [--dry-run]` | Python import roots: those the code's `sys.path` edits and its configuration (pytest `pythonpath`, `.pth`, `PYTHONPATH=` in launch lines) add, the unresolved imports grouped by the one folder that would answer them, and the edits it could not compute. `propose` writes a root for each folder that alone answers | `.vibegraph/import-roots.json` | no |
| `import-roots add <dir> --cite <file:line> [--files a,b]` · `add --outside <path> --modules a,b --cite …` · `agree \| reject <id…\|--all>` · `remove <id>` | Say a root (yours lands agreed, a model's proposed); source outside the repository is named, never read. Agree, reject and remove are your steps (also the inbox); cited lines are hashed, so an edit makes an entry stale | `.vibegraph/import-roots.json` | no |
| `io-effects [list] \| gaps \| propose [--dry-run]` | The file reads and writes the I/O catalogue covers (pandas, pyarrow, polars, numpy, joblib, …), the I/O-shaped calls it does not, and the project functions that read or write their own path argument | `.vibegraph/io-effects.json` | no |
| `io-effects add <call> --op read\|write [--path N] --cite <file:line>` · `agree \| reject <id…\|--all>` · `remove <id>` | Say a project reader or writer; once agreed its calls are data zones and contract lines (never the run floor, which reads only the parser's stamps) | `.vibegraph/io-effects.json` | no |
| `schedule [list] \| snapshot [--from <dir>] [--dry-run]` · `agree \| reject <id…\|--all>` · `remove <id>` | What runs on a schedule: pm2 `cron_restart`, a k8s CronJob, a workflow's `on.schedule`, a systemd timer, a Celery beat literal, and this machine's cron (`crontab -l`, `/etc/cron.d`) or a saved one (`--from <dir>` holding `crontab.txt` and `cron.d/`), values left out; a job that runs nothing of the project and works nowhere in it is left out and counted. An agreed entry is a process on the map | `.vibegraph/schedule.json` | no |
| `connection [list] \| add <from-box> <to-box> (--protection tls\|mtls\|none \| --check <check>) "<the fact>" --doc <file> --quote "<its words>"` · `agree \| reject <id…\|--all>` · `remove <id>` | What one line of the map carries that the code cannot show (the page's origin is HTTPS, a client authenticates), quoted from a project document. Yours lands agreed, a model's waits. An agreed fact fills a protection or check the code leaves unknown, and is said beside one it contradicts; a fact whose quote left its document is not applied | `.vibegraph/connections.json` | — |
| `trace enable \| disable \| forbid \| status` · `trace run -- <command>…` | Recorded runs, opted in by you: which zone each operation of a project process reaches, observed, never a value, a key or a name. Node through `NODE_OPTIONS`; Python, under `trace run`, through a `sitecustomize` that maps every file it opens onto the static file families and lists the families no zone holds | `.vibegraph/trace.json`, `.vibegraph/traces/` (git-ignored) | no |
| `brokers [--unread] [--json]` | Each command broker: every client of its platform with where the files importing it run, the names the code hands it, the helpers that build the command with each branch and the variable deciding it, the sites still unread, and the readings about them | nothing | — |
| `claim propose --verb hands --subject <broker box> --object <name\|none> (--helper <file:function> \| --site <file:line>) [--when "…"] [--ships] --cite <file:line>…` | What a broker is handed where the code does not show it, citing the lines that say so; stored PROPOSED. `claim agree \| reject <id>` (or the inbox) is a person's step, and an edit to a cited line makes it stale | `.vibegraph/claims.json` | — |
| `classify [--dry-run \| --apply]` | The role of tools no table knows; `--apply` stores each as a model-stated policy | `.vibegraph/constraints.json` | **yes** |
| `--version` / `--help` | The version / every command and option | nothing | — |
| `<any command> --root <dir>` | Run it as if from `<dir>`: its default root, the paths and the thread ids it is given are read from there. A hook adds it to every command it prints when the session's shell is in another folder than the project, so the ids it prints are ones `brief` accepts. `brief` also reads an id spelled from another folder when it names exactly one thread, and says so | nothing | no |

### Every file VibeGraph makes

All of it lives under `.vibegraph/` in **your** project (plus the `init`
block in `CLAUDE.md`, and the hooks and skills under `.claude/`). **Derived** =
read from the code, regenerated at will; **stated** = a person's decision
(commit it); **proposed / drafted** = a model's, until a person ratifies it;
**observed** = what a consented run saw; **planned** = hypothetical, what we
intend to build — it will change, and it is never mixed into the rest.

**For Claude — `.vibegraph/knowledge/`** (`export`; regenerate, don't commit)

| File | Kind | What it holds | Use |
|---|---|---|---|
| `README.md` | derived | the index and reading order; what was skipped or could not be parsed | Claude reads it first |
| `architecture.md` | derived + stated | the whole system on one page: start-here story, where each process runs, what each calls and hops to (protocol and why), payloads, trust crossings | orient before a task that crosses processes |
| `constraints.md` | stated | the rules and their reasons, with who stated each | the requirements the code cannot show |
| `threads/INDEX.md`, `threads/<entry>.md` | derived + stated | one **contract** per thread: data in/out, what leaves the project and through which tool, round trips in loops, tests, configuration, untrusted input, neighbouring threads, the rules routed to it | what to keep true when editing that path |
| `flows.md` | derived | end-to-end chains, page → component → call → script, with a reverse index | everything a change touches downstream |
| `security.md` | derived | untrusted input reaching a shell, SQL text or eval, each with its path, and what the pass cannot see | a security review; before exposing an entry point |
| `data-map.md` | derived | when the project keeps records as JSON, YAML, TOML, CSV or front matter: each collection and registry, its fields, its schema and the drift from it, the references between collections, the vocabularies, and which functions read and write each field; shapes and counts only | before changing a record's shape, a link between records or who writes a field |
| `design.md` | planned | when a plan exists: the hypothetical design, objective first, every item's status and its verdict against the code | keep work on the objective; see what is not built yet |
| `software/<tool>.md` | stated | each ratified software spec: operations, states, permissions, rules, every item beside its quote, and where this code calls it (drafts withheld, named) | build with the tool's own rules in mind |
| `reachability.md` | derived | the functions no entry point reaches, each with why | before calling anything dead |
| `configuration.md` | derived | the environment variables the code reads, on which threads, which nothing that reaches a host sets (ranked by what an unset value does), and which one deploy target sets and another does not | before deploying |
| `system_spec.md` | derived + stated | the tools the project is built on, by role; the modules that wrap them; policies about them | use the existing tools and wrappers |
| `skills/<entry>.md` | drafted, ratified | per-thread guidance a person approved (drafts and stale ones withheld, named) | how to work on that thread, and why |
| `investigations/` | stated | the investigation boards, as hand-off documents | pick up a bug where a person left it |
| `observations.json` | observed | what consented trace runs saw at each call site | resolve calls static analysis could not |
| `sources.json` | derived | a hash of every source file as the export read it | `coverage` says what changed since |
| `plan.md`, `plan.json` | derived | with `--task`: the task as packets on the threads that own it | order the work; an empty one says why and what to do next |
| `architecture.vibegraph.json`, `architecture.html` | derived + stated | with `--architecture`: the map as data (every lens) and as a picture | tools / people |
| `ir/`, `envelope.json`, `stack.json`, `crossings.json`, `security.json`, `quality/` | derived | with `--with-ir`: the raw IR and indexes | tools, audits, your own scripts |

**The system map — `.vibegraph/architecture-map/`** (`architecture`)

| File | What it holds | Use |
|---|---|---|
| `architecture.md` | the map as prose (as above) | read it, or hand it to an agent |
| `architecture.vibegraph.json` | every box, edge and group with its source, each lens (Bird's-eye, Overview, Tools, Flows, Payloads, Trust) as the ids it selects, the hierarchy, subsystems, thread graph — schema `schemas/system_map.schema.json` | query it from scripts or agents |
| `architecture.html` | the map, self-contained, every lens a toggle | open in any browser; share it |
| `architecture.json` | the raw architecture model | tools |
| `architecture.archify.json` | with `--archify`: the model in Archify's schema | Archify |

**State you own — `.vibegraph/`** (commit the first three to share them with your team)

| File | Kind | What it holds | Written by |
|---|---|---|---|
| `constraints.json` | stated | the rules, their reasons, scopes and checks; stack policies | `constraints`, `classify --apply`, the app |
| `architecture.json` | stated / proposed | deployment and trust groups, names, the start-here path; a pending proposal | `architecture`, the app |
| `manual_seeds.json` | stated | entry points you named | `seeds`, by hand |
| `thread-skills/` | drafted → ratified | per-thread skills with their freshness stamp | `skills`, the app, MCP |
| `skills.json` | stated | which generic skills are on, and what the hooks send | `direction`, the app |
| `plan.json` | planned | the hypothetical plan: objective, processes, stack, boundaries, primary threads, rules, questions, changelog (replaces `system-plan.json`, which is read and converted) | `plan`, the Plan panel, MCP (proposals) |
| `software/<tool>.json`, `software/sources/` | drafted → ratified | software specs, and the document text their quotes are checked against | `software`, the Plan panel (ratify) |
| `investigations/` | stated | investigation boards: pins, the question, notes | the app |
| `observations.json` | observed | trace-run results per call site | the app's Trace / Observe |
| `models.json` | stated | which model — or local Ollama — runs which kind of work | the app's Models panel |
| `hooked-run.json`, `work-run.json`, `work-snapshots/` | runtime | an Agent Manager run's state, and the snapshot a reject restores | the app |
| `.gitignore` | — | keeps the copies of code and runtime data above out of git | VibeGraph |

**Outside the project** — `~/.cache/vibegraph-knowledge/`: the Python parser,
the envelope cache the hooks read through (only changed files are re-parsed),
per-session hook state, and **lessons** (a blocked violation that was fixed,
with the fix). Clearing the cache clears them; the hooks write nothing into
your project.

---

## Quick start

```bash
cd /path/to/your/project
vibegraph init --hooks --skill   # the hooks + the skills, a CLAUDE.md block, a .gitignore line
vibegraph export                 # parse, derive, write .vibegraph/knowledge/
```

Open a **new** Claude Code session in the project as usual. From its first
prompt, the hooks hand Claude the contracts and rules of the code the prompt
names and re-check the rules after every edit; `CLAUDE.md` points it at
`.vibegraph/knowledge/README.md` for everything else. (Plain `init`, without
`--hooks`, only writes that pointer.)

Then add what only your team knows:

```bash
vibegraph constraints add --kind invariant --all \
  --text "Every outbound HTTP call goes through lib/http_client.py: it routes via the egress proxy and attaches the service token."
vibegraph export        # re-export whenever the rules or the code change
```

## Every command in detail

Every command takes the project root as a positional argument (it can come
last; the default is the current directory). Exit code 0 is success, 1 means
something was found or refused (the output says what), 2 is bad usage, 3 means
a model could not be run.

### `view` — the visualisation

```bash
vibegraph view [<path>] [--port <n>] [--open]
```

Starts the web app on a project (or one file) and serves it at
<http://127.0.0.1:4200> (or the next free port — it prints the one it bound) until `Ctrl-C`. The same app `./runVis.sh` builds
from a clone, shipped prebuilt in this package. The first run installs
`libcst` and `black` 24+ into `~/.cache/vibegraph-knowledge`; `python3` must be
on your PATH. `--open` opens your browser once it is ready; `--port` (or
`PORT`) moves it. The server binds `127.0.0.1` only. What you can do in it:
[VISUALISATION.md](VISUALISATION.md). Zero tokens until you use a Claude
feature in the app.

### `init` — point Claude at the knowledge

```bash
vibegraph init [<root>] [--print]
```

Writes one marked block into the project's `CLAUDE.md` (replaced on re-run,
never duplicated) and adds `.vibegraph/knowledge/` to `.gitignore`.
`--print` shows the block without writing. Zero tokens.

**`--hooks`** also installs four [Claude Code hooks](https://docs.claude.com/en/docs/claude-code/hooks)
in `.claude/settings.local.json` — the per-user settings file, never
committed, because the commands name this machine's node, CLI and Python by
absolute path. They run `vibegraph hook <event>`, spend no tokens and
never write to your code:

| When | What the hook does |
|---|---|
| a session starts | an orientation: the project's languages and entry points, every stated rule in one line with its checks, the ratified skills, where the knowledge folder is. After a **compaction** (or `/clear`) it also resets what counts as already delivered — that context is gone — so contracts and rules are sent again when a prompt names their code. |
| you send a prompt | routes the prompt to the threads it names (files, symbols, node ids — the same matcher the app's chat uses) and adds each one's contract, the stated rules routed to it and its ratified skill, once per session. A prompt that names no code is matched on the code's own words (function names, file paths, docstrings) and the result is labelled a keyword guess; with no match at all it gets the project-wide rules once. |
| Claude edits a file | re-checks every stated rule against the edited tree. A **new** violation of a rule whose check may reject stops Claude with the rule, its reason and the offending call, so it fixes it on the spot. New unverifiable or advisory findings, and the tests that reach the file, are added as notes. An edit that leaves the file unparseable is stopped too. |
| Claude finishes a turn | the same check once more; a new violation keeps the turn going (at most twice, then it is reported to you instead). |

![What Claude receives with a prompt that names telemetry/alerts.py: the thread, its two routed rules with their reasons, and its contract](../screenshots/13-hook-context.png)

"New" means not already there at the session's first prompt: a violation
your tree already had is reported by `check`, never blocked on. And an edit is
blocked only for what **it** introduced: a violation an earlier edit left
behind is one summary line, not a second block (the end of the turn still
holds the turn to it). Offenders are listed once each, at most five per check,
with the reason once; when the rule itself looks scoped too tightly, the block
names `constraint propose <id> --check … --why …` — a proposal a person
accepts, never a change Claude makes to the rule. Each run reads
the project through the envelope cache (below), so it costs about a second
when little changed. Everything a hook hands Claude stays under Claude Code's
10,000-character inline limit (over it, Claude Code saves the text to a file
Claude must then read); what does not fit is named and sent on a later
prompt. When a blocked violation clears, the hook records a **lesson** (the
rule, where it broke, the file's diff when it cleared) under
`~/.cache/vibegraph-knowledge`; `lessons list` shows them, and `skills draft`
hands a thread's lessons to the drafting prompt — a lesson reaches a future
session only through a skill a person ratifies. `--remove-hooks` takes out exactly these four entries
and leaves any other hook alone.

Claude Code reads hook settings when a session starts, so the hooks work
from the **next** session (you can review them with `/hooks`). Run from
`npx`, the hooks call `npx --yes @bjamina/vibegraph@<that version>`
(npx's own cache is not a stable path); from a global or project install,
they call that install directly.

**The hooks on their own, and checking they work.**

```bash
vibegraph hook install [--target posix|wsl] [--remove] [<root>]
vibegraph hook run <event> [<root>] --file <path> | --command "<sh>" | --prompt "<text>" [--session <id>]
vibegraph doctor [<root>]
```

`hook install` writes the same four hooks as `init --hooks` without touching
`CLAUDE.md`; `--target wsl` is `--windows` (a Claude Code running on Windows
against a `\\wsl.localhost\…` project — run it from the WSL shell). `hook run`
fires one hook by hand: it builds the JSON Claude Code would pipe in (`--file`
for an Edit/Write, `--command` for a Bash edit, `--prompt` for a prompt), runs
the same code, and keeps its exit codes — 0, or 2 with the block on stderr — so
an agent or a script never hand-rolls the payload. `doctor` says whether the
hooks are installed, whether their command can run from this side (a Linux
path cannot run from Windows), and whether they have **fired since they were
installed**: every real hook run leaves a one-line record under
`~/.cache/vibegraph-knowledge` (a `hook run` does not count — it is a test).
A hook stops itself at three quarters of the time limit it is installed with
(`VG_HOOK_BUDGET_MS` sets another), because Claude Code ends one at its limit
with nothing said. It then says that nothing was checked, exits 0, and keeps the
work it finished, so the next command continues from there. That time covers
reading the project; the work after it is not stopped once started. After an
edit the stated rules are checked first. When the time is spent by then, the
untrusted-input check is not started, and the hook says that it was not run and
that this is not a pass (`dataflow` runs it with no limit; `hook log` does not
record that it was left out). The first such analysis of a session, at its start
or first prompt, has no time check. `check` and `export` have no such limit.
Exit 0, or 1 with the reason. Hooks installed mid-session apply from the next
one; a Windows-side Claude against a WSL project needs `--target wsl`.

**`--skill`** installs the Claude Code skill `/vibegraph` into
`.claude/skills/vibegraph/SKILL.md` (with `--user`, into `~/.claude/skills/`,
for every project on the machine, and nothing else is written). It tells a
plain Claude chat how to set VibeGraph up (`init --hooks`, `export`), how to
state rules with their reasons and checks, to run `check --uncommitted`
before finishing, and what to do when a hook blocks (fix the code; never
remove the hooks or edit `.vibegraph/`; ask when the rule looks wrong).
With the skill installed machine-wide you can simply ask Claude to "set up
VibeGraph here". `--remove-skill` takes it out.

It also installs these **task skills**, each a short list of which knowledge
file and which command to open for one kind of work — the hooks already
deliver the contracts and rules of the threads a prompt names; these cover
what a hook cannot guess:

| Skill | Opens |
|---|---|
| `/vibegraph-plan` | `export --task` → `plan.md`, `brief`, `constraints.md`, `system_spec.md`, `architecture.md`, `affected` |
| `/vibegraph-debug` | `threads/INDEX.md`, `flows.md`, `brief`, "Where static knowledge ends", `affected`, `coverage` |
| `/vibegraph-security` | `dataflow` / `security.md`, "Leaves the project through", `architecture.md` trust groups, `configuration.md`, `check` — and says what it cannot see |
| `/vibegraph-review` | `check --uncommitted`, `affected`, `brief`, `system_spec.md`, `dataflow` |
| `/vibegraph-rules` | `constraints harvest` (rule-shaped sentences in CLAUDE.md, READMEs, docs and module headers that name code the IR knows), then `constraints add … --cite file:line` for the operators' real rules — agent-stated, for a person to ratify |
| `/vibegraph-data` | `data-map` and `stores`: collections, schemas, references, vocabularies and each field's writers, judged against the project's own docs; data checks proposed agent-stated, the stores left for a person |
| `/vibegraph-cross-check` | `findings`, `data-zones`, `architecture --drift`, `constraints harvest` and `host`, read against each other: stores browser code writes, a stated path through a stopped process, gates found by behaviour, groups a pending proposal hides; its `joins.md` says which lens took over each join, and its script stages new ones |
| `/vibegraph-brokers` | `brokers --unread`: the helpers that build a broker's command and the sites whose name is not shown; Claude reads each with the project's docs and proposes `claim propose --verb hands …` readings, citing the lines that say which branch runs where it is deployed, for a person to agree |
| `/vibegraph-gaps` | `import-roots gaps`, `io-effects gaps`, `schedule snapshot --dry-run`: what the code alone does not show (roots added at run time, a project's own file helpers, what cron runs); Claude reads each line they point at and proposes `import-roots add` / `io-effects add` / `schedule snapshot` entries citing them, for a person to agree |
| `/vibegraph-promise` | `promise pick`, `promise match`, `promise ask`, `promise gaps`: names the promise to a person that a bug broke before the code is read, records whether one already named it, and asks about the four ways to fail someone before a feature is built ([the page](PROMISES.html)) |

Claude Code keeps only a skill's name and description in context until a
task matches it (about 100 tokens each). `--skills plan,security` installs
just those (the setup skill always comes along); `test:task-skills` fails if
a skill names a file the export no longer writes or a command the CLI no
longer answers.

**The envelope cache.** `check`, `affected`, `coverage` and the hooks keep
the last parse under `~/.cache/vibegraph-knowledge/envelopes/`, outside the
project. Nothing changed → it is read back; files changed → only those are
re-parsed and only the threads that walk them re-extracted; a new file, a
tsconfig / Cargo.toml / package.json / manual-seeds change, a different Python or a new
VibeGraph version → a full rebuild. The result is the same as a full parse
(`test:envelope-cache` compares them after every kind of edit). On a
1,128-file project `check` went from 17 s to 3 s with nothing changed and
about 8 s after an edit. `--no-cache` or `VG_NO_CACHE=1` turns it off.

### `readme sync`: the derived part of a context file

```bash
vibegraph init --readme          # once: an empty marker pair in CLAUDE.md (else AGENTS.md)
vibegraph readme sync            # write between the markers
vibegraph readme sync --check    # write nothing; exit 1 and say what changed when stale
```

A context file has two parts. A person writes the intent: the objective, the
boundaries, why each rule exists. `readme sync` writes the rest between the
markers, from the code and `.vibegraph/constraints.json`, with no model and
no tokens. The same tree gives the same bytes, and a second run changes
nothing.

- **The top-level file** gets the stated rules, each with the files
  that define the names in its words (never a line number: those go stale
  first), and the calls to those names that could not be resolved statically. It also gets the objective, the architecture groups, the
  boundaries with their payload keys, and data that one file alone writes. A
  rule an agent stated and no person reviewed is counted, not listed.
- **One nested file per architecture group** goes in the folder the group's
  code sits in, named like the top-level file. It holds the group's entry
  points with their purposes, its boundaries, and per file the calls on its
  threads not resolved statically. A group with no folder of its own (all its
  code at the root) gets no nested file and is counted. Claude Code loads a
  nested `CLAUDE.md` when a file below it is read or written. Codex reads no
  file below the folder it starts in, so rules are never placed only in a
  nested file (`bench/results/vg-readme-nested-loading.md`). When a group
  goes away, sync deletes its nested file if the file holds only the block,
  and otherwise empties the block and leaves the rest.
- **Nothing outside the markers changes.** With no markers, sync writes
  nothing and exits 3. A nested file that exists without markers is left as it
  is.
- **A hand edit inside a block is refused** (exit 2). Sync prints the
  difference and overwrites only with `--force`.
- **A cap of 32,768 bytes a file** applies, Codex's default read limit. Whole
  rules and sections are added in order. The first one that would pass the cap,
  and everything after it, is left out and named in the block (exit 4). Nothing
  is cut part-way. `--cap=<bytes>` sets another limit; `--cap=none` lifts it
  for a project whose agents read a file whole, such as Claude Code. `--check`
  needs the `--cap` the file was written with.
- **`--check`** exits 0 when current, 1 when stale, and prints, by section, the
  lines that would be added and removed. An edit that moves nothing the block
  says does not make it stale: a definition may move within its own file.

Whether a file written this way keeps rules as well as one a maintainer wrote
is **not yet measured**. The comparison is pre-registered as
`bench/hypotheses/h030-generated-context-file.md` and has not run.

### `export` — write the knowledge folder

```bash
vibegraph export [<root>] [--task "<text>"] [--with-ir] [--architecture] [--archify] [--out <dir>]
```

Parses the project and writes `.vibegraph/knowledge/`. Zero tokens. By
default it writes **prose** — what a reader actually opens:

| File | Contents |
|---|---|
| `README.md` | the index and reading order; what was skipped, what could not be parsed |
| `constraints.md` | the stated rules, with their reasons and provenance |
| `architecture.md` | the whole system on one page: the start-here story, the system in a dozen arrows, where each process runs, what each calls and hops to (with the protocol and why), what crosses each edge, trust crossings, subsystems, which threads drive which, what the map leaves out |
| `threads/INDEX.md`, `threads/<entry>.md` | one **contract** per thread: data in and out, every external call with its literal text and the tool it leaves through, round trips inside loops, neighbouring threads, the rules routed to it |
| `flows.md` | end-to-end chains from a page to the script it runs, and a reverse index |
| `system_spec.md` | the tools the project is built on, the modules that wrap them, the policies stated about them |
| `skills/<entry>.md` | ratified, fresh thread skills (drafts and stale ones are withheld and named) |
| `security.md` | untrusted input reaching a shell, SQL text or eval, each with its path — see [`dataflow`](#dataflow--untrusted-input-to-a-dangerous-sink) |
| `reachability.md` | the functions no entry point reaches, each with why |
| `configuration.md` | the environment variables read, where, which no deploy sets (worst unset effect first), and per-target gaps |
| `investigations/` | investigation boards from the app, as hand-off documents |
| `observations.json` | what consented trace runs saw, when there are any |

Options:

- `--task "<text>"` also writes `plan.md` / `plan.json`: the task mapped onto
  the threads that own it, dependencies first, with each packet's files and
  what a review would check. Matching is lexical — **name the code** (files,
  backticked symbols); a task that names none says so.
- `--architecture` also writes `architecture.vibegraph.json` (the map as data:
  every record with its provenance, each lens as the ids it selects, the
  hierarchy, subsystems, thread graph; schema in
  `schemas/system_map.schema.json`) and `architecture.html` (the map for
  people, self-contained, every lens a toggle).
- `--archify` also writes `architecture.archify.json` in
  [Archify](https://github.com/tt-a1i/archify)'s schema.
- `--with-ir` also writes the raw forms: per-file IR, the envelope, stack,
  crossings, the quality profile.
- `--out <dir>` writes elsewhere (the directory must be empty or a previous
  export).

### `check` — verify the stated rules against the code

```bash
vibegraph check [<root>] [--uncommitted | --git <range>] [--json]
```

Runs the machine-checkable half of every stated rule. Each clause reads
**PASS** (with what it could not follow), **VIOLATED** (naming the file and
the call), or **UNVERIFIABLE** — which is never counted as a pass. Exit 0 all
passed · 1 something violated · 2 nothing violated but something
unverifiable. `--uncommitted` treats your working-tree changes as the delta
(what a pre-commit hook has); `--git <range>` uses a commit range. Zero
tokens. A good pre-commit or CI step.

![check on the fleet example: three clauses pass, each saying what it could not follow; four rules are prose only](../screenshots/14-check.png)

### `affected` — the tests a change reaches, and how to run them

```bash
vibegraph affected [<root>] <file>… [--uncommitted] [--json]
```

Lists the discovered tests whose threads reach the changed files (a changed
test file counts as reaching itself), the threads the change touches, and the
changed files no discovered test reaches. Nothing is run. Exit 0 always (a
report, not a gate); 2 for bad arguments or no files named.

Each test also carries the command that runs it, made from the project's own
files and the runners' documented defaults, first rule that applies:

| Rule | Command | When |
|---|---|---|
| a package script | `npm run <script>` (or `pnpm` / `yarn` / `bun`, from `packageManager` or the lockfile) | a `package.json` script names the test file by path or shell glob, and is a test script (its name says test, or it runs a test runner); the script naming the fewest test files wins |
| vitest | `npx --no vitest run <file>` | the package's vitest config (or its defaults) takes the file |
| jest | `npx --no jest --runTestsByPath <file>` | the package's jest config (or its defaults) takes the file |
| node | `node --test <file>` | a `.js` / `.mjs` / `.cjs` file that imports `node:test` |
| pytest | `python3 -m pytest <file>::[Class::]test` | the project uses pytest: a config (`pytest.ini`, `[tool.pytest…]`, `[tool:pytest]`, `[pytest]`), a `conftest.py`, a dependency, or an import |
| unittest | `python3 -m unittest <module>.<Class>.<test>` | a `unittest.TestCase` method, in a project with no sign of pytest |
| cargo | `cargo test [--test <target>] <name>` | from the crate's folder; the name is cargo's filter, so a test whose path contains it runs too |

`cwd` is the folder to run it from, relative to the root: the package's folder,
the pytest config's, or the crate's. When no rule applies, `run` is null and
`runReason` says why, for example: a runner config built at run time, a
module-level `def test_*` in a project that does not use pytest, a TypeScript
file run by `node --test` with no script naming the flags it needs, or a gtest
test (its binary comes from a build VibeGraph does not read). Go has no
frontend, so `affected` lists no Go tests.

With `--json`, each entry of `tests` keeps `entryPointId`, `file` and `via`
and gains:

```json
"run": { "argv": ["npm", "run", "test:cli-init"], "cwd": ".", "from": "package.json script \"test:cli-init\"" }
```

or `"run": null, "runReason": "…"`. A top-level `commands` list holds each
distinct command once, `{argv, cwd, from, tests}`, so a script that covers
several reached tests appears once. Run `argv` directly (no shell) from
`cwd`: that is everything a caller needs.

### `dataflow` — untrusted input to a dangerous sink

```bash
vibegraph dataflow [<root>] [--json]
```

Follows untrusted input by name into places where it becomes code: a
shell string (`os.system`, `subprocess(..., shell=True)`, `execSync`,
`eval`/`sh -c` and a variable command word in bash), SQL query **text**
(a value passed as a separate parameter is parameterised and is not a
finding), `eval`/`exec`/`new Function`, and — as *review* — a list-form
subprocess argument. Sources: request data (`request.args`/`.json`/`.form`,
`req.body`/`.query`/`.params`, `searchParams`), route and MCP-tool handler
parameters, `sys.argv`/`process.argv`, `input()`, stdin, and a script's
`$1`…`$@`. The value is followed through assignments (destructuring
included), loops, module-level values read inside functions, and into the
parameters of the functions it is passed to, across files. `int()`,
`shlex.quote`, `escape…`, `sanitize…` clean it.

Each finding is **UNGUARDED** (nothing on the way) or **review** (an `if`
mentions the value — read it; a condition is not proof it validates), with
the source, the functions it passed through and the sink call. Exit 1 when
anything is unguarded. The same findings are `security.md` in the export, a
line in each thread contract, and — when an edit introduces a new one — an
advisory note from the post-edit hook (it never blocks). Zero tokens.

What it cannot see, and says on every report: statement order is not
modelled; a value stored in an object or container and read back, dynamic
dispatch, and a value that goes into a database or file and comes back out
(second-order input) are not followed. **No findings is not a clean bill.**
It does no secret scanning and knows no CVEs — run `npm audit` /
`pip-audit` / `cargo audit` for dependencies.

![dataflow on the test fixture: eight unguarded flows across Python, TypeScript and bash](../screenshots/15-dataflow.png)

### `plan` — a hypothetical project, kept apart from the real one

```bash
vibegraph plan init "<objective>" [--root <dir>]
vibegraph plan show | check [--json]
vibegraph plan edit '<op>' | --file ops.json [--as agent]
vibegraph plan agree|drop <section> <id>
vibegraph plan promote <rule id>
vibegraph plan close | reopen
vibegraph plan close open <qN> [--note "…"]   # a question is answered
vibegraph plan drop open <qN> [--note "…"]    # a question is not needed
vibegraph plan reopen open <qN>
vibegraph plan edit '{"op":"supersede","section":"stores","id":"query-db","why":"…"}'
vibegraph plan edit '{"op":"decide","said":"…","from":"open:q11","effects":[…]}'
```

**Decisions.** `plan.decisions` is the ledger: what was decided, where it
came from and the plan edits it implies. A person's `decide` applies its
effects at once; an agent's (`--as agent`, MCP) waits proposed until a person
agrees it (`agree-decision` / `reject-decision`, or the inbox). `supersede`
drops an item from every map with the reason, and keeps it on the record.

A closed or dropped question is kept under `resolved` in `plan.json` with its
revision, who, when and the note — `plan show` lists it, and the Plan panel's
"Closed and dropped" group offers Reopen. Only open questions count against
the cap of ten.

Designs a project or feature before it exists, in `.vibegraph/plan.json`.
The plan holds:

- the **objective**, one line;
- **processes** (`at`: where the code will live);
- **stack** (tools with the same roles the real stack uses);
- **boundaries** (`from` → `to`, a protocol, `carries`: key names only);
- **threads**, with PRIMARY steps only (`b1:insert` names the boundary a step
  crosses);
- **policies** (text + why, and optionally a check in the constraint
  grammar);
- **open** questions.

Zero tokens.

It is treated differently from the real knowledge:

- **Small by force.** At most 12 processes, 16 boundaries, 12 tools, 7
  threads of at most 8 steps, 10 rules and 10 questions, each a line. A plan
  that outgrows the caps is refused with the reason, never trimmed. Every
  process and thread says which part of the objective it `serves`.
- **Changed by small operations.** Each operation is one changelog line and
  bumps the revision; a batch applies whole or not at all.
  - `{"op":"add","section":…,"item":{…}}`
  - `{"op":"update","section":…,"id":…,"fields":{…}}`
  - `{"op":"drop",…}`, `{"op":"agree",…}`
  - `{"op":"rename","section":…,"from":…,"to":…}` — every reference follows
    (boundary ends, a thread's process, `b1:step` names, `about`)
  - `{"op":"set-objective","text":…}`, `close`, `reopen`

  When the code exists, a thread's `entryPoint` (an entry id, or a file with
  one entry point) says which real thread it is; it is matched on that before
  its id or label. A stack tool's `via` names the client libraries it is
  reached through (`{"id":"docstore","via":["@acme/docstore-client"]}`), so code
  using them realises it and its boundaries.
- **Claude proposes; a person agrees.** Whoever runs this command is a
  person.
  - `--as agent` (what the MCP tool `vibegraph_plan_edit` does) adds items as
    **proposed**, puts an agreed item it edits back to proposed, and cannot
    agree, close or promote.
  - **The objective is a person's.** An agent cannot start a plan, and an
    agent's `set-objective` is recorded as an open question, `Proposed
    objective: …`. A person adopts it with `set-objective` (the Plan panel's
    **Adopt** does that and drops the question).
  - **In autonomous mode the plan is the agent's.** It may start the plan,
    set its objective, agree, close and reopen, settle questions and
    `plan promote` a rule (the rule lands agent-stated and agent-ratified).
    Every such change is marked as the agent's; a rule in force stays yours
    to change or remove.
- **Planned rules are advice.** `plan check` runs their checks through the
  same checkers as `check`, but they block nothing. `plan promote` copies one
  into `.vibegraph/constraints.json` as a human-stated rule, with its reason
  in the text. From then on `check` and the hooks enforce it; removing that
  constraint later puts the planned rule back to agreed. A plan over its caps
  is refused with the proposed items to drop and the pairs that overlap.

`plan check` measures the code against the plan. Every live item gets a
verdict, with the reason:

- **realised**: the code has it.
- **drifted**: the code has something different. For example, "planned as
  db; the code reads it as cache", "not found on its thread: publish", or
  "sqlite3 is used, but not from forecaster's files".
- **not-built**: nothing in the code yet. An unmatched thread lists the
  nearest entry points (a word-match guess, said as one); a drifted thread says
  why each step is missing (reached only through a dynamic call, defined but
  not reached, or not defined anywhere parsed).
- **orphaned**: a boundary whose end is a dropped process.
- **unanchored**: a process with no `at` and no directory of its name.
- **unverified**: a process-to-process hop whose two ends both exist.
- **pass / violated / unverifiable / prose**: a planned rule's check, as
  advice.

Matching is by name and path, and every report says what it cannot see: the
order of steps, payload keys, the hop between two processes. It exits 0,
because a plan never fails a run.

It also lists **possibly off the objective**: any process or thread whose
`serves` shares no meaningful word with the objective. Trailing "s", "ed" and
"ing" are ignored, and common words don't count. It's a word-match guess and
says so ("latency" can serve "within a minute" and share nothing), so it's a
prompt to look, never a verdict.

Where the plan shows up:

- **Hooked Claude Code sessions** receive the compact plan once per session,
  then only what changed. Every other prompt gets one line, about 60 tokens:
  `Plan objective (rev 7; 3 items proposed, 1 open question): … — keep this
  work on it.` Nothing is sent while the plan is closed. A prompt about a
  planned thread the code does not have yet gets that thread's plan (what it
  serves, where its code will live, its steps and the boundaries they cross)
  instead of a keyword guess at existing code.
- **The export** writes it as `design.md`.
- **The app** has a Plan panel, and **Plan** / **Overlay** views on the
  architecture map.
- **The greenfield flow's architecture** is the plan's agreed processes. An
  old `.vibegraph/system-plan.json` is read, and converted on the next save.

The plan's architecture sections — stores and their zones, principals and who
may write, flows through a store, modules vs deployables, layering and
authority rules, assumptions with evidence — and the commands around them
(`plan layers`, `plan affected`, the `to-store` and `rename-symbol` ops) are
described, with one example each, in [PLAN-ARCHITECTURE.md](PLAN-ARCHITECTURE.md).

### `software` — a spec for the tool you build on, from its own documents

```bash
vibegraph software add <tool> --from <url|file> [--from …] [--hint "…"] [--model m] [--dry-run | --reply <file>]
vibegraph software list | show <tool> [--usage] [--json] | ratify <tool> | remove <tool>
vibegraph software plan <tool> [--param name=value …] [--rules s1,s4]
vibegraph plan draft --from <url|file> … [--dry-run | --reply <file>]
```

`software add` reads the documents you name. It fetches a URL (HTML becomes
text) or reads a file, and keeps the text under
`.vibegraph/software/sources/`. It then asks a model, in **one call that
spends tokens**, for `.vibegraph/software/<tool>.json`:

- **definition:** what the tool is;
- **identity:** the packages and API names that mean it in code;
- **operations:** each one's name, what it does (read / write / call /
  subscribe / admin) and what it acts on;
- **states**, **permissions**, and **rules** (text + why), where a rule may
  carry a check.

Every item carries `cite`, a verbatim quote from the documents.

The **citation gate** decides what the draft may keep:

- A quote that is not in the documents, after normalising whitespace, case
  and punctuation, **drops** its item.
- An item with no quote is kept and labelled **INFERRED**.
- The report lists both, and so does `show`.

`--dry-run` prints the prompt and spends nothing. `--reply` uses a saved
model reply.

A spec is a **draft** until `software ratify`, which re-checks every quote
against the saved text (a hand-edited quote is refused). A draft is used
nowhere. A ratified spec is used in these places:

- **The stack index:** the spec's packages get the spec's role (provenance
  `software:<tool>`) wherever no table knows them.
- **The hooks:** once per session, when a prompt's threads reach the tool or
  the open plan names it, with the calls this code makes into it (`This
  code calls it: get_blob (read blob) at app.py:15`).
- **The plan:** `software plan <tool>` adds the tool to the planned stack
  and its rules as planned rules. Each is proposed, quotes its source, and
  records `source: "<tool> s1"`. A check's `{placeholders}` are the project's
  own names, filled from `--param`. A rule still missing one says which
  names it needs, and carries no check until it has them.
- **A direction from nothing:** `plan observe` (zero tokens) starts a plan
  from what the code does — every process, who it runs as, the stores and
  zones it touches — each item proposed and grounded in its fact, the
  objective said to be unstated. `plan draft --direction` (**spends tokens**)
  then reads the project's own prose and proposes the objective (adopted from
  the inbox, without its citation), 3–7 principles (planned rules, with a
  checkable half where the grammar has one — `plan promote` makes them
  checked) and names for the observed boxes; every line passes the quote gate.
- **Plan drafting:** `plan draft --from <docs>` (**spends tokens**) sends
  the objective, the plan so far, every ratified spec and the documents to a
  model. Its items pass the same gate (quotes may come from the documents or
  a spec's sources) and land proposed.
- **The export:** `software/<tool>.md`, with drafts withheld and named.
- **MCP:** `vibegraph_software`.

**Checks on a tool's API.** A check's target may name an external call:

- `lib.fn` matches exactly that call.
- `*.fn` matches that method on any receiver.
- A bare name still means a function of the project's own, exactly as
  before, so no existing rule changes.

For example, `{"rule":"calls-through","target":"*.get_blob","through":"wait_ready"}`
names each function that reads a blob without waiting.

What it cannot do: the gate proves an item quotes the documents, not that the
model understood them. Ratify only after reading `show`.

**What a spec holds, and how much of it a session gets.** A spec is a
reference for someone else's tool, so it may hold up to 30 rules. Each rule
is one line, and its *why* may run to 400 characters. Up to 8 rules are
marked **core**. A hooked session is sent only the core rules (or the first 8
when none are marked) and is told how many more are in the full spec. The
spec also holds:

- **states**, each either a *sequence* (DRAFT → READY) or a *choice* (map |
  array | text | blob);
- **unknowns**: questions the documents don't answer, such as a schema
  version or whether `$ref` works. Sessions are sent them as "the docs do NOT
  say — do not assume".

The citation gate also drops a rule's **check** when its target isn't one of
the tool's own operations. A check that proves less than its rule claims
gives a false pass, which is worse than no check.

**Editing a spec.** Don't edit the JSON by hand; these re-check it:

```bash
vibegraph software edit blobstore                    # the whole spec in $EDITOR
vibegraph software rule add blobstore --text "…" --why "…" [--core] [--check '<json>'] [--cite "exact quote"]
vibegraph software rule update blobstore --id s6 --why "…"      # --core / --not-core / --check null / --cite null
vibegraph software rule remove blobstore --id s15
vibegraph software unknown add blobstore --question "Is $ref supported?" --matters "splitting schemas"
```

Every edit is validated and **every quote is re-checked against the saved
documents**. If anything fails, nothing is written, and `edit` keeps your
copy for another try.

- **Marked as yours.** Items you add or change are marked `by: human` and
  read as **STATED by a person**, never as the drafting model's INFERRED.
- **Status.** Your edit keeps a ratified spec ratified. An edit made from
  Claude Code (below) sends it back to draft.
- **A record.** Each edit is one line under "Edits since drafting".
- **The plan follows.** Run `software plan blobstore` again after an edit: a
  planned rule whose source rule changed is updated and goes back to
  **proposed**, because you agreed to the old words. A check you filled in
  with `--param` earlier is kept.

**Steps that are yours** (when Claude Code runs a command, it sets
`CLAUDECODE=1`, and these are refused with where to do them instead):

- `plan init`, `plan agree`, `plan close`, `plan reopen`, `plan promote`, and closing, dropping or reopening an open question;
- `software ratify`, `software remove`;
- `constraints ratify`, `constraints remove`;
- `skills ratify`, `skills reaffirm`, `skills auto-reaffirm`;
- `architecture --ratify`, `architecture --reject`;
- `init --remove-hooks`, `init --remove-skill`.

Everything else Claude runs is recorded as **Claude's**:

- plan edits are proposals, and a new objective becomes an open question;
- `constraints add` is agent-stated;
- a spec edit sends the spec back to draft.

This is a strong speed bump, not a lock: Claude could strip the variable on
purpose. A command you type in Claude Code's own `!` shell carries the mark
too, so do your own steps in a normal terminal or the Plan panel.

### `constraints` — the rules the code cannot show

```bash
vibegraph constraints list [<root>] [--json]
vibegraph constraints add [<root>] --kind <kind> --text "<rule and its reason>" <scope> [--note "…"] [--check '<json>'] [--policy '<json>']
vibegraph constraints add [<root>] --json '<whole constraint>'
vibegraph constraints add … --cite <file>:<line> [--quote "<the sentence>"]   # read from the prose: refused unless the sentence is there
vibegraph constraints harvest [<root>] [--min <score>] [--all] [--json]       # rule-shaped sentences that name code the IR knows
vibegraph constraints remove <id> [<root>]
vibegraph constraints ratify <id> [<root>]
vibegraph constraint show <id> [--json]
vibegraph constraint edit <id> <changes> [--why "…"]
vibegraph constraint propose <id> <changes> --why "<reason>"
vibegraph constraint accept|reject <id> <pN>
```

- **kind**: `payload-schema`, `proxy`, `backend-call`, `perf-lever`,
  `invariant`, `objective`, `stack-policy`.
- **scope** — which threads the rule is routed to: `--all`,
  `--threads <entry ids>`, `--files <paths>`, or `--tools <tool names>`
  (comma-separated).
- **`--check`** makes the rule verifiable, e.g.
  `'{"rule":"import-only","tool":"requests","files":["lib/http_client.py"]}'`
  or `'{"rule":"callers-only","target":"charge","files":["api/checkout.py"]}'`
  (only `api/checkout.py` may call `charge`), or
  `'{"rule":"calls-through","target":"notify","through":"should_notify"}'`
  (every function that calls `notify` also calls `should_notify`), or
  `rule:payload-keys`
  (every call passes those keys and never those — read from the literal
  arguments at each call site; a key hidden by a spread or a variable payload
  makes that call *unverifiable*, never violated). Targets are function names
  or callees as written. The `files` of `import-only` and `callers-only` take
  an exact path, a folder (`"src/db/"`) or a glob (`"packages/*/src/**"`), and
  `"allowTests": true` adds every test file — so a rule does not go stale when
  a file is added beside the allowed one, or a test needs the import.
  `'{"rule":"layer","files":["packages/decisions/"],"mayImport":["zod"]}'`
  (those files may import only what `mayImport` names — folders, globs, package
  names, `@acme/*` a scope — and the standard library; every other import is
  named with its file and line; advice in the hooks until calibrated).
  Access and authority: `single-writer` (only these functions or files write a
  zone / family through the store's write functions), `always-with` (every path
  through a function also calls another — an audit event on every decision),
  `id-scheme` (a family's ids come only from its producer functions); see
  [PLAN-ARCHITECTURE.md](PLAN-ARCHITECTURE.md).
  Over the declared topology ([TOPOLOGY.md](TOPOLOGY.md)): `single-writer` with
  `zone` + `writer` (no `writes`), `writer-subset`, `no-write`.
  Rules: `callers-only`, `import-only`, `calls-through`, `payload-keys`, `layer`,
  `single-writer`, `always-with`, `id-scheme`, `guards`,
  `not-in-loop`, `handles-failure`, `annotated`, `co-changes`.
- **`--policy`** (for `stack-policy`) states a decision about a tool:
  `'{"tool":"requests","rule":"replace-with","with":"lib.http_client"}'`
  — rules `require`, `prefer`, `forbid`, `replace-with`, `describe`.

`add` records the rule as **human-stated** (you ran the command). A rule that
restates an existing one is refused as a duplicate; a malformed check is
refused rather than stored looking enforced. `ratify` turns a rule a model
stated (e.g. by `classify --apply`) into a human-stated one. Zero tokens.

A rule changes **without being deleted** (deleting it loses its history and
whatever a plan promoted into it). `<changes>` are `--text`, `--check
'<clause>'` (replaces every clause), `--checks '<array>'`, `--note` or a scope
flag; each change is validated as the whole rule. `edit` is a person's change,
applied and recorded field by field (who, when, before → after). `propose`
stores a change with its `--why` and applies nothing — that is what an agent
does, and what `edit` becomes when Claude Code runs it; the rule stands as it
was until a person runs `accept` (or `reject`). `show` prints the history and
the open proposals.

Write the **why** into the text. "Region changes page the on-call once per
device per hour — a flapping sensor once paged forty times in a minute" is
what lets the next reader handle a case the rule did not foresee.

### `docs` — generated documents and when they went stale

```bash
vibegraph docs add <path> --generator "<cmd>" --inputs <paths,folders/,globs>
vibegraph docs list | check | stamp <path> | remove <path>
```

Registers documents a command derives (`.vibegraph/docs.json`). `check` says
which are stale since which commit, read from git, and exits 1 if any are.
After regenerating, `stamp` records the content of the document and of its
inputs: a regeneration that came out byte-identical gives git nothing to
record, and from the stamp on staleness is read by content. The session-start
hook lists stale documents. See
[PLAN-ARCHITECTURE.md](PLAN-ARCHITECTURE.md#generated-documents-that-go-stale-visibly).

### `topology` — the architecture a shared platform declares as data

```bash
vibegraph topology add <id> --generator "<cmd>" --inputs <globs>   # run once, validated, stored
vibegraph topology run | check | show | remove <id>
vibegraph topology who-writes <zone> | can-write <principal> | touches <family> | explain <tree>:<node>
vibegraph topology live --command "<read-only cmd>" | live --from <file.json> | trace <events.jsonl> [--save <name>]
```

For projects whose partitions, grants and decision rules are data and whose
resource names are computed: the project's generator prints them as JSON
(`schemas/topology.schema.json`); the app draws them (Resources and Decisions
lenses); the rules `single-writer` / `writer-subset` / `no-write` check them.
Every module, with an example: [TOPOLOGY.md](TOPOLOGY.md).

### `seeds` — entry points discovery cannot see

```bash
vibegraph seeds list [<root>]
vibegraph seeds add <file>[:<function|Class>] [<root>] [--note "<why>"]
vibegraph seeds remove <file>[:<function|Class>] [<root>]
```

`seed` is the same command. Most programs need no seed: a file a
`package.json` `bin` or script runs (through node, tsx, ts-node, bun, deno or
vite-node, `dist/` mapped back to the source), and a JS/TS file that awaits at
the top level, calls `.listen()` or reads `process.argv`, are entry points
already. Seeds are for code that is really an entry point but is not found as
one: a helper a scheduler calls, a script a cron line outside the repo runs. A bare `<file>`
names the file's top level. The seed is resolved against the parsed project
before it is written, and refused if it would not become a thread. Each seed
becomes a thread — and a contract — on the next export. Zero tokens.

### `skills` — per-thread guidance

```bash
vibegraph skills list [<root>]
vibegraph skills draft <entry id>... | --missing [<root>] [--dry-run] [--reply <file>] [--model <id>]
vibegraph skills ratify <entry id> [<root>]
vibegraph skills reaffirm <entry id> [<root>]
vibegraph skills auto-reaffirm <entry id> on|off [<root>]
```

A thread skill is a short document for one thread — purpose, architecture,
steps (citing IR node ids), gotchas, and the rules routed to it *with their
reasons*.

- `list` — every thread and its skill: none, draft, ratified and fresh, or
  stale.
- `draft` — **spends tokens**: one model call per skill (plus one retry if it
  cites a node id that does not exist). The draft must cite at least one real
  node and none invented, and have its four sections, or it is not written.
  It is always a **draft**; the export withholds drafts. `--missing` drafts
  every thread without one. `--dry-run` prints the prompt only.
- `ratify` — you have read it; the next export copies it.
- `reaffirm` — the code or its rules changed, but the skill is still right:
  re-stamp it. `auto-reaffirm on` keeps a ratified skill exported across
  changes, with a caveat attached.

### `architecture` — the system map, and the groups the code cannot show

```bash
vibegraph architecture [<root>] [--out <dir>] [--archify]
vibegraph architecture [<root>] --propose            # spends tokens
vibegraph architecture [<root>] --modify "<what should change>"   # spends tokens
vibegraph architecture [<root>] --seed-plan [--force] # zero tokens: groups read off the plan
vibegraph architecture [<root>] --regroup [--force]   # zero tokens: groups re-formed from facts
vibegraph architecture [<root>] --candidates [--json] # experimental, zero tokens, writes nothing: candidate components
vibegraph architecture [<root>] --drift              # zero tokens: what changed since ratifying
vibegraph architecture [<root>] --update             # spends tokens: extend the ratified groups
vibegraph architecture [<root>] --ratify | --reject
```

A group carries `match` rules beside the boxes it names (`{"kind":"cluster",
"rootPrefix":"services/"}`, `{"family":["mcp"]}`, `{"tool":["@acme/"]}`; fields
`kind`, `rootPrefix`, `pathPrefix`, `family`, `framework`, `role`, `tool`, all
of a rule must hold, any rule admits a box; `exclude` keeps a box out), so
code added later joins it on the next run with no model. A box a group names
stays there; otherwise the most specific rule wins. `planned` anchors a group
to a plan item (`plan:processes:billing`) whose code may not exist yet.
Ratifying stores a baseline. `--drift` compares the map with it — clusters no
group holds, new deployment units, new planned processes, emptied groups —
and exits 0 (none), 1 (minor: counted) or 2 (substantial: run `--update`),
so a hook or CI job can ask. `--update` shows the model the ratified groups
as fixed and what changed; it may only extend them or add groups, and the
result is pending like any proposal.

`--regroup` re-forms the groups from facts, for zero tokens: processes the
code runs as the same identity (and port) form a group, the rest group by
package, and each label is built from what every member shares — "runs as
$GATEWAY_USER · port 8080" — and REBUILT from the members on every derive
(`labelFrom: "facts"`), so it cannot outlive its code. Ratifying it REPLACES
the groups it was formed against. Over ratified groups it needs drift (or
`--force`); the inbox offers it whenever the groups drifted.

`--seed-plan` proposes the same kind of groups without a model, read off
`.vibegraph/plan.json`: one `process` group per planned process, with a rule
on its `at` folder and entry files (realised ones also name their real box;
one not built yet waits for its code), and two `trust` zones — the project,
and the services the plan names (tools with a db / cache / queue / model-api /
http-client / cloud / platform role, processes of kind db / cache /
external_http). A planned process with no `at` and no code is listed as not
seeded, with the reason. It is stored pending like a model's draft and
decided with `--ratify` / `--reject`; the GUI's **Seed groups** button (on the
Plan / Overlay switch) does the same.

`--candidates` previews candidate components: each a guess at one
responsibility, however it is deployed. A box on the map says where code runs,
so one box can hold billing and reporting. This looks for them apart, down to
the symbol when one file holds both. For each candidate it prints the members,
the reasons it is one candidate, and the file and line of each piece of
evidence. The `why:` lines are checked against the finished candidate. They do
not give a reason for each join. Then comes what lies outside the tree: shared
services, starts, workflows through several candidates and cycles. It names
each file, function and class left unassigned with the reason, each file the
parser read only in part with what it dropped, and every code file no frontend
reads, of the kinds of code VibeGraph can name. Functions and classes in tests
and generated code are accounted for by file. It also lists each package (the
nearest folder with a manifest) and the packages each candidate is in, which
join and split nothing.

A boundary between two candidates is always listed when some evidence crosses
it. Of the pairs that only meet in something shared or in a start, it lists up
to 5,000 and counts the rest, each pair once. Under each boundary is everything
that crosses it (calls, imports, store uses, starts of another program, HTTP
calls, tool calls), with file and line. Two candidates can also meet in a
shared service, a shared store or a start. The boundary refers to each of those
by the name its own section begins with, and prints one file and line for each
side and how many lines that side has. Every symbol and every other line is in
that section. A boundary's `why:` line is a summary: it counts what crosses and
names at most four of the things both meet in. It gives no cause for the two
being apart.

Calls, imports and writing the same table can join code. Starting a process or
calling over HTTP is listed and joins nothing. Between files, reading a table
joins nothing. Inside one file, a function that only reads tables, and writes
none, is kept with the code there that writes what it reads, or with others
that read it, when that points to one part of the file. Each read of a table is
printed with the label `[not used to join: reading a store is no claim to it]`,
which is about use between files.

The result is derived and nobody has approved it. It changes no group, map or
export. `--json` prints the same as data.

The preview is **experimental**, because it missed the accuracy bar set before
it was scored. On four small test projects it was not built for, it kept 45 of
49 joins right, where the existing groups keep 59 of 112. It found only 45 of
70 links, where the existing groups find 59. Those projects had been opened
before the parser was corrected to link a Python call to a function further
down its file, and the original run scored 46 of 47 and 46 of 70. So two units
in one candidate usually belong together, but one responsibility is often split
into several candidates. Both outputs say this: the text on its first line, `--json` in
`experimental`.

Without a flag: writes `architecture.md`, `architecture.vibegraph.json`,
`architecture.html` and `architecture.json` into
`.vibegraph/architecture-map/`. Zero tokens.

`--propose` asks a model for deployment and trust **groups** (hosts,
networks, trust zones), names, and a start-here path. It sees the derived
map, your deployment files read line by line (docker-compose, Dockerfile,
Kubernetes, Terraform, pm2, Procfile, systemd, `.env.example` — never `.env`)
and doc lines. Every item must cite something it was shown; a citation it
was not shown is dropped, and an uncited item is kept but marked *INFERRED*.
The proposal is stored **pending**; `--ratify` makes it stated (whoever runs
the command is the human), `--reject` drops it, `--modify` re-drafts with your
words.

Once a proposal is ratified the groups are settled: `--propose` (and the
app's button, and MCP) refuse to spend tokens on another one, and say when it
was ratified. To draft again anyway, add `--force`; or edit
`.vibegraph/architecture.json` by hand.

### `scope` — what a box does, where the code is silent

```bash
vibegraph scope <box id> [--note "what to look at"] [--dry-run] [--reply <file>]
vibegraph scope ratify <box id>      # or: scope reject <box id>
vibegraph scope list
```

**Spends tokens.** The In → Process → Out of a box is read from the code at no
cost (`architecture.md`, "What each box does"). Where that leaves a box bare —
an SDK the project only calls, a platform client — `scope` shows a model the
box's call sites (numbered lines), its edges and any ratified software spec,
and asks it to describe the box using only the operation vocabulary
(`src/shared/operations.json`, plus `.vibegraph/operations.json`). Every word
and every in / out entry must cite a line it was shown: a word outside the
vocabulary or a box that does not exist is refused, an unshown citation or the
box's own id is dropped, and an uncited claim is kept as **INFERRED** (drawn
faded). The result waits **proposed**; `scope ratify` (a person's step —
refused from Claude Code) makes it part of the box's In → Process → Out, the
GUI inspector and `architecture.md`. `--dry-run` prints the prompt. The GUI's
inspector has the same flow: **Scope with Claude**, then Ratify or Reject.

A scope records a hash of exactly what it was shown (the code lines, edges and
spec lines it could cite). When any of those change, it reads **STALE**
everywhere it appears — the inspector, `architecture.md`, `scope list` (which
then exits 1) — and keeps applying with that caveat until you re-scope it.
Over MCP, `vibegraph_node_io` returns any box's In → Process → Out (zero
tokens, the same answer as the inspector, with its scope and whether it is
stale), and `vibegraph_scope_node` drafts a scope (spends tokens); ratifying
stays yours.

### `inbox` — every decision waiting for you

```bash
vibegraph inbox                     # the list; exit 1 while any waits
vibegraph inbox agree <id>…          # or: inbox reject <id>…
vibegraph inbox agree --kind plan    # every item of one kind
```

One list of the steps that are a person's: plan proposals and a proposed
objective, changes to stated rules and rules an agent stated, a pending
architecture groups proposal, proposed scopes, skill and software-spec drafts,
and open questions at the cap. Each is decided through its own store's
operation (`plan agree`, `constraint accept`, `scope ratify`…). Deciding is
refused when Claude Code runs it; with the hooks installed, the end of every
Claude turn says how many wait. The viewer's **Inbox** button shows the same
list, and so does the Claude Code pane (`init --mod`, then
`/vibegraph-control`).

Each item in `inbox --json` carries a `stamp`; `inbox agree <id> --expect
<stamp>` refuses an item that changed since it was listed, and `--json` on a
decision prints the results. Every decision records who made it and the door
it came through (`via`: `terminal`, `viewer` or `pane`). The pane's own door
is `--via pane` with `VG_DECISION_VIA=pane` in the command's environment:
either half alone is refused, and Claude's mark refuses both.

The inbox also carries the plan's **decisions** waiting for a person and the
**drift sensors'** findings — a planned item a question says is not needed, an
open question that is already ANSWERED, a process or a per-run identity the
code has and the plan does not, a process the plan placed somewhere else, a
decision recorded in a commit or a handover note. Each comes with its evidence
and the plan edits agreeing would make; rejecting one is remembered. Sensing
writes nothing. `--quick` skips parsing the project (and the sensors that read
the map).

### `classify` — tools no table knows

```bash
vibegraph classify [<root>] [--apply] [--dry-run] [--model <id>]
```

**Spends tokens.** For every third-party tool whose role VibeGraph's tables do
not know, it builds a dossier from how the code uses it and asks a model for
its role (database, queue, model API, platform…). `--apply` stores each answer
as an **agent-stated** policy, labelled *NOT human-reviewed* wherever it shows;
`constraints ratify <id>` makes one yours. A role you state yourself always
wins.

## A workflow for a team

```bash
# once
vibegraph init
vibegraph architecture --propose        # review what it cites…
vibegraph architecture --ratify         # …then make it stated
vibegraph constraints add …             # the rules everyone knows and the code does not say
vibegraph seeds add scripts/nightly.sh  # anything run from outside the repo

# per area of work
vibegraph skills draft <entry id>       # read it
vibegraph skills ratify <entry id>

# every time the code or the rules move (or in a hook)
vibegraph export
vibegraph check --uncommitted           # before committing
```

Commit `.vibegraph/constraints.json`, `.vibegraph/architecture.json` and
`.vibegraph/manual_seeds.json` so the whole team — and every Claude session —
shares them. Leave `.vibegraph/knowledge/` uncommitted: it is regenerated.

## What costs tokens

Only `classify`, `architecture --propose` / `--modify`, `brief codebase`, `scope`, and `skills draft`.
Each says so in `--help`, uses your `claude` CLI (or `VG_CLAUDE_BIN`), runs
with no MCP servers and no write tools, and stores what it produced as a
model's work until you ratify it. Everything else is deterministic.

## Settings

`VG_PYTHON` (the interpreter), `VIBEGRAPH_PYDEPS` (a directory already holding
`libcst`), `VIBEGRAPH_KNOWLEDGE_HOME` (where `libcst` is installed when
missing, default `~/.cache/vibegraph-knowledge`), `VG_CLAUDE_BIN` / `VG_CLAUDE_ARGS` (which
Claude, and extra arguments) — or, without editing the environment,
`vibegraph config set claude.bin "<path>"`. `doctor` says which
Claude is found and how. See [SETUP.md §6](SETUP.md#6-settings).
