# Changelog

`vibegraph-knowledge` and the VibeGraph app. Newest first. Each entry says what
changed and, where an existing user would notice, how behaviour differs.

## 0.74.0 (2027-01-01): hooks that stop in time, and Python calls to a function further down

- **A hook stops itself before Claude Code ends it.** It takes at most 75% of
  the limit it is installed with to read the project (`VG_HOOK_BUDGET_MS` sets
  another). When that runs out it says that nothing was checked, blocks
  nothing, keeps what it finished, and checks the same edit at the next hook.
  Before, a hook on a large project was ended with nothing kept and nothing
  said. `check` and `export` have no limit. The work after the project is read
  is not stopped once it has started, so a hook can still run past its share.
- **Following untrusted input after an edit is faster, and is left out when
  there is no time for it.** The analysis alone took 24.7 s before and 9.7 s
  after on this repository (one run each, the second on a busier machine), with
  the same output. When the hook's time is spent by then, it says that this
  check was not run and that this is not a pass. The stated rules are checked
  first and still block. `hook log` does not record that it was left out, and a
  session's first analysis has no time check.
- **A new file no longer discards the cache.** Adding a Markdown or a source
  file made the next hook read the whole project again. On this repository
  (3,143 source files, one run each on one machine) that took 142 s for a
  Markdown file and 145 s for a Python file straight before this change, and
  takes 4 s and 8.5 s after it. An edit to
  `package.json`, a `tsconfig.json`, `Cargo.toml`, a workflow or the manual
  entry points still rebuilds everything.
- **A run that is killed leaves no working file in the temporary folder.** Files
  that older versions left are removed at a later run, once they have been idle
  for an hour. On Windows, where this was not tested, a later run removes the
  file of a run that was killed.
- **A Python call links to a function or class defined further down the same
  file**, where the name can mean only one thing when the call runs. The parser
  used to link only upwards. **Behaviour change:** a stated rule such as
  `callers-only` can now answer "violated" where it said it could not verify,
  and candidate components on Python code can differ. Threads already followed
  these calls and do not change.
- **The candidate components' scores, corrected.** The 0.72.0 entry gives the
  scores from before this parser change. On the same four small test projects,
  the preview now keeps 45 of 49 joins right and finds 45 of 70 links, where
  the existing groups find 59. Those projects had been opened before the parser
  was corrected, and the original run scored 46 of 47 and 46 of 70. The accuracy
  bar is still missed.

## 0.73.0 (2027-01-01): planning, scheduling and verifying work from the command line

- **`vibegraph work`** answers four questions as versioned JSON, for a script or
  an agent that runs its own workers. It never starts a worker, edits the
  project, or runs a test or a command rule, and it spends no tokens. Exit 0
  means the report was made, not that anything is approved.
  - **`work roadmap`**: which milestones have their prerequisites, and what the
    others are missing.
  - **`work analyse`**: a task as packets, with the files each could touch, the
    rules and promises that apply, and suggested acceptance criteria. Same
    planner as `export --task`, and no files are written.
  - **`work schedule`**: which workers could start together, from their needs and
    the files each says it reads and writes.
  - **`work verify`**: what a worker changed in Git against the files it was
    given, with the rule checks and the tests that reach the change.
  - **`work capabilities`**: the version and actions, to ask first.
- The guide is [WORK.md](docs/guide/WORK.md). Existing commands behave as before.

## 0.72.0 (2026-12-31): rules reworded in the panel, Godot projects are read, a preview of candidate components

### A rule reworded in the Rules panel

- **A rule can be reworded in the Rules panel.** A card offered only Ratify
  and Remove, so a rule whose point was right and wording was not had to be
  changed from the command line. Every rule now also has **Edit** (its text and
  its reason, applied at once and kept in its history) and **Ask Claude to
  rewrite** (say what should change; one model call proposes new words, shown
  before and after). A proposed rewording can be accepted, rejected, or sent
  back with **Ask Claude to revise**, whose next attempt replaces it
  (recorded as a revision, not a rejection). A rule with ten open proposals is
  refused before the model call, not after. Only the
  words change: the scope and the check stay as they are. Neither ratifies the
  rule.
- **All rules shows a rule's open proposals** above it; they were listed only
  under Awaiting you.

### GDScript is read (files, references, calls and signals)

- **A Godot project's `.gd`, `.tscn` and `project.godot` files are parsed**
  (tree-sitter-gdscript, vendored). Followed: `preload` / `load` of a `res://`
  path, `extends` by path and by `class_name`, autoloads, and the script a scene
  attaches. Read only: no editor, no run, no tracer.
- **Entry points:** the main scene, each autoload, each `test_*` function of a
  `test_*.gd` under a tests folder, and each scene there whose root has a script.
- **`affected` and the post-edit hook name the Godot tests a change needs**: the
  ones that call into the changed file, and, marked apart, the ones whose file
  only loads it. The command comes from a Python script of the project that
  takes `--only` and names the test's folder; with none, it says so.
- **Calls through a written type are followed**: a typed variable, parameter or
  member, `:=` from a function that declares what it returns, an element of
  `Array[T]`, `T.new().f()`, `x as T`. Where a deeper script overrides the
  function, the call has no single answer and is a gap.
- **`signal.connect(f)` links to `f`**, marked as run later. An `emit()` is not
  joined to the functions connected to it. An awaited call links like any other.
- **A call on a value with no written type is a gap, counted on `coverage.md`,
  never guessed.** It counts as the engine's when no script in the project
  defines a function of that name.
- An export of a Godot project takes longer, since its code is now read.

### A preview of candidate components

- **`architecture --candidates [--json]`** lists candidate components, each a
  guess at one responsibility, with the file and line of each piece of
  evidence. The map's own boxes say where code runs. A file can be divided
  between two candidates. Each candidate says why it is one, in words checked
  against the finished candidate. A boundary between two candidates lists what
  crosses it. Where both sides meet in a shared service, a shared store or a
  start, it refers to that record and gives one file and line for each side.
  Its one-line reason counts these things and gives no cause for the two being
  apart.
  Up to 5,000 pairs that only meet are listed, and the rest are counted. What
  could not be placed is listed with the reason, down to the function; tests
  and generated code are accounted for by file. It also names each file the
  parser read only in part, and the package a file is in, which joins and
  splits nothing. It spends no tokens and writes nothing. Nobody has approved
  a candidate, and no group, map or export reads one, so the other commands
  behave as before.
- **The preview is experimental, and says so on its first line and in
  `--json`.** It missed its accuracy bar. On four small test projects it was
  not built for, it kept 46 of 47 joins right (the existing groups: 59 of 112)
  but found only 46 of 70 links, where the existing groups find 59.
- **`npm run bench:arch:1b`** scores it against the existing boxes and a
  community method on labelled fixtures (`bench/results/arch/1b-partition.md`).

### An unread language is named, not counted as assets

- **`coverage` no longer says every code file was read when it was not.** A
  Godot game had 238 `.gd` files (65,617 lines) counted under "Documents, data
  and assets, not code", and its page said "Every code file the walk saw was
  read". GDScript, shaders, Erlang, Haskell, OCaml, F#, Clojure, Zig, Nim,
  Julia and Solidity are now listed as code no frontend reads, so the README,
  `coverage.md`, `architecture.md` and the setup step all say so. None of them
  is parsed: this is the honest count, not support.
- **The files that are not known as code are shown by extension.** A language
  with no row in the table can now be seen in the list, and the sentence for a
  project read in full claims only the kinds VibeGraph knows.
- **`plan.md` says what was not read.** An empty plan on a project whose
  language no frontend reads looked like a task that touches nothing.

### `readme sync` names files, not lines

- **A place in the written block is a name and its file.** It was `name` at
  `file:line`. Followed for a year in two projects, 22.5 % of the line places
  were stale after three months against 5.3 % of the names in their file
  (`bench/hypotheses/h035-places-go-stale.md`), and most of `readme sync
  --check`'s warnings were about places still right.
- **`--check` no longer calls a block stale because a definition moved within
  its own file.** It still does when the name leaves the file, or another file
  defines it.
- **A block written by an earlier version reads stale once.** Run `readme sync`.
- `context-file` and the prompt hooks' places keep their lines.

### An empty plan says why

- **`export --task`, `vibegraph_plan_work` and a refused work run give one cause
  and one next step when a plan has no packet**: the task names no code; it
  names code no thread runs through; it names a file VibeGraph did not read; or
  it names something the project does not have. `plan.json` carries it as
  `empty`.
- **Folders and tested rules' places that share a word with the task are
  listed as that**, never as a match, and make no packet.
- **Two names the matcher missed.** A file read under no source ending (a
  workflow, `bin/run-it`) is now matched by its name, and one stray backtick no
  longer hides every backticked name after it. Prompt hooks and chat routing use
  the same matcher, so they gain both.
- A task in ordinary words still makes no plan. That is on purpose
  (`bench/hypotheses/h034-empty-plans.md`).

## 0.71.1 (2026-12-21): Windows batch parse, honest autonomy status, C++ sibling includes, layer coverage

- **Python parses on Windows.** `parse_cst.py --batch` started its worker
  pool with `fork`, which Windows does not have, so every batch parse there
  crashed before reading a file. Without `fork` the batch now runs serially;
  the result is the same, only slower.
- **`autonomous status` and `setup` say whether the mode lifts anything for
  this command.** The mode was reported ON while the person's steps it would
  lift stayed a person's, because no Claude Code session could be found above
  the command (Windows, or a session started before the mode was turned on).
  Status now adds "this session may take the lifted steps" or "it lifts
  nothing for this command" with the reason; setup adds the same note, and
  labels a step Claude's only when the lift would really apply.
  **Behaviour change:** the who-decides wording (setup, inbox, plan) follows
  the lift, not just the mode. `classify` and `brief --reply` still answer
  themselves on the mode alone, as before.
- **A C++ quoted include of a header beside the file is linked.**
  `#include "Clock.h"` (no `./`) in `engine/Engine.cpp` now resolves to
  `engine/Clock.h` in the import graph, as the compiler finds it. A `layer`
  rule read it as an import from outside the layer.
- **A `layer` rule is unverifiable only for unread files inside the layer.**
  A partly read file elsewhere in the project cannot hide one of the layer's
  imports, but it made the rule unverifiable. **Behaviour change:** a layer
  rule that read "unverifiable" because of unrelated partly read files now
  passes or fails on its own files.

## 0.71.0 (2026-12-21): the plan is the agent's in autonomous mode, the app links sys.path imports, one styled tooltip

- **In autonomous mode the agent runs the plan.** With the mode on, the agent
  may start the plan (`plan init`, `plan observe`, or `set-objective` on no
  plan), set or change its objective, close and reopen it, close, drop or
  reopen its questions, adopt a proposed objective in the inbox, and
  `plan promote` a planned rule. Each change is marked as the agent's in the
  plan's changelog, and each lifted command is in `autonomous report`. A
  promoted rule lands agent-stated and agent-ratified: it blocks like your
  rules, and `autonomous off` hands its ratification back to you, as for any
  rule the agent ratified. **Not changed:** a rule in force is still yours
  to change, waive, restore or remove; so are taking out the hooks, skills or
  pane, a GitHub grant, the run recorder, and turning the mode on or off.
  **Behaviour change:** with the mode on, an agent's `set-objective` sets the
  objective instead of filing a "Proposed objective" question, and the
  setup guide labels `plan promote` and `inbox agree objective:…` as
  Claude's steps. With the mode off nothing changes.
- **A promise's confirm line follows the mode.** `promise add` said "A person
  confirms it" with the mode on too; it now says the agent may confirm it.

- **The app links an import that a `sys.path` edit or a launcher's
  `PYTHONPATH` answers.** The app's server gave the linker absolute file
  paths, and the `sys.path` reader took each file's folder from that path, so
  a root such as `Path(__file__).parent.parent` matched no module. Every such
  import was unlinked in the app's threads, map and code view, while the
  command line (relative paths) linked it. A launcher's `PYTHONPATH` went
  unread in the app for the same reason. **Behaviour change:** threads in the
  app now walk into these modules, as the exported knowledge already did.
- **The missing-packages chip counts packages, not the project's own
  scripts.** It now reads the linker's answer, so a script imported by plain
  name from its own folder, or through a `sys.path` edit, is never listed. On
  a field project the count went from 47 to 1. Its tooltip says who imports
  each package and whether a requirements, pyproject or Pipfile names it
  (from the importing file's folder up to the root). **Behaviour change:** the
  tooltip no longer prints a `pip install` command. An import name is not
  proof of a package name, and the old list would have installed unrelated
  packages from PyPI under the project's script names.
- **One tooltip for the toolbar.** Every toolbar button and chip shows a
  styled tooltip (heading, lines, `code`) instead of the browser's plain one.
  It shows on hover after a short wait, at once on keyboard focus, and it
  stays inside the window. Any element gets it by carrying `data-tip`
  (`src/webview/controls/tip.ts`); its look is `src/webview/styles/tooltip.css`.

## 0.70.3 (2026-12-21): dependencies updated for 13 reported vulnerabilities

`npm audit` reported 13 vulnerabilities in the packages VibeGraph is built
from (2 critical, 5 high, 5 moderate, 1 low). All are updated; the audit
reports none now. No VibeGraph code changed.

- Compiled into what ships: `ws` 8.22.0 to 8.23.4 (the app's WebSocket
  server), `@modelcontextprotocol/sdk` 1.29.0 to 1.32.3 and `zod` 4.4.3 to
  4.6.7 (the MCP server and the two model shims), `monaco-editor` 0.57.0 to
  0.58.0 with `dompurify` 3.5.2 (the code editor).
- Under the MCP SDK: `hono`, `@hono/node-server`, `body-parser`, `qs`,
  `proxy-addr`, `cross-spawn`, `fast-uri`, `ip-address`.
- `monaco-editor` pins `dompurify` at a version the audit still reports, so
  the root `package.json` overrides it to `^3.5.2`.

The server listens on 127.0.0.1 and refuses other hosts and origins, so
most of these needed something already on the machine to reach them. An
installed package lists one dependency (`web-tree-sitter`), so a user's own
`npm audit` never showed them: the fix arrives with this release.

## 0.70.2 (2026-12-21): Codex, run for real, and what 0.70.1 left open

0.70.1's Codex adapter was checked against Codex's source. This time a real
Codex (0.179.0) was run against a scripted model, on a project with a stated
rule. All four hooks fired; their text reached the model; a shell edit and a
patch that broke the rule were each stopped with the rule named, and the
model was told why; the patch that fixed it went through. What that run and
the list of open items changed:

- **Codex on Windows gets hooks.** Codex runs a hook there as
  `cmd.exe /C "<line>"`, which runs neither `NAME=value program` nor single
  quotes, so 0.70.1 wrote none. Two forms are written now: on Windows itself,
  one executable and its arguments with the pinned Python as `--pin
  NAME=value`; for a project inside WSL, the `wsl.exe` form in double quotes
  (`hook install --target wsl --host codex`), which a Codex in WSL runs too.
  Both were run through the real `cmd.exe`. A path holding a double quote, a
  percent sign, a dollar sign, a backtick, `!` or `^` is refused, not escaped.
  **Not run:** Codex itself on Windows.
- **On Windows itself, a hook's paths are left as they are.** They were
  rewritten as WSL paths (`C:\x` to `/mnt/c/x`) wherever the hook ran, which
  is right only inside WSL. This also affected Claude Code with a CLI
  installed on the Windows side.
- **A `codex exec` run is not a person's session.** Its session file says
  `"source":"exec"`; the hook reads that, so `setup` and `doctor` wait for a
  fire from a person's Codex before the hooks step is done, as they do for
  `claude -p`.
- **`setup` sees Codex's hooks.** It read only Claude Code's settings file, so
  a project with Codex hooks read "not installed". The step is named for the
  agents whose hooks are there.
- **Autonomous mode under Codex.** Whether a command runs inside an agent's
  session was read from Claude Code's variable alone, in the environment and
  in the process tree. Both read each agent's own now, so under Codex a token
  step in autonomous mode is the agent's to answer, and a Codex session
  cannot turn the mode on for itself by dropping its variable (seen live: the
  walk finds the `codex` process).
- **Skills in the agent's own words.** A skill installed for Codex says Codex
  and `AGENTS.md` where the source says Claude Code and `CLAUDE.md`, and is
  not reported as out of date for it. `init` names each agent's own way to
  call the setup skill.
- **A routed model can read the project.** The drafting commands allow
  `claude -p` Read, Glob and Grep. A model behind the OpenAI or Ollama route
  had no such tools and answered from the prompt alone. It gets the same
  three, read-only, confined to the project folder through symlinks, never a
  `.env` file, and only when the command allows them. **Behaviour change:** a
  routed draft may now open files, as a Claude draft always could. Nothing
  that writes or runs was added.
- **Codex and the MCP server.** `codex mcp add vibegraph --url
  http://localhost:4200/mcp` registers the app's server; Codex connected and
  offered its tools to the model. Documented beside Claude Code's line.

Still Claude Code only, and why: the `/vibegraph-control` pane (Claude
Code's plugin API; Codex has none), the app's chat and the Agent Manager's
hooked run (both drive `claude` itself), cost in dollars for a routed run
(the services report tokens, not a price). Setup's step labels still say
"Claude may:" for whichever agent runs them, and the inbox reminder still
says "outside Claude Code". No request has been sent to OpenAI's own API: no
key was used.

## 0.70.1 (2026-12-21): the Codex and OpenAI work, reviewed against Codex's source

A review of 0.68.0's Codex adapter and OpenAI route. The hook contract held
against Codex's source (release rust-v0.179.0): hooks are on by default, the
event names, reply fields and exit codes match, the reply schemas accept what
VibeGraph sends, and a compaction is signalled the way the hooks expect. Four
defects were found and fixed.

- **A project with `AGENTS.md` is set up for Claude Code again.** From 0.68.0,
  `init` run from a person's terminal in a project with `AGENTS.md` and no
  Claude file set up Codex only. `AGENTS.md` is read by other tools too, so it
  now adds Codex beside Claude Code. A `.codex/` folder, or running the command
  from Codex, still means Codex alone. **Behaviour change** from 0.68.0 to
  0.70.0: such a project gets both sets of files; `--host` chooses one.
- **The commands that draft with a model follow the project's route.**
  `brief`, `architecture --propose`, `plan draft`, `skills draft`, `classify`,
  `software add` and the other drafting commands read
  `.vibegraph/models.json`: with the thinking tier routed to OpenAI, Ollama or
  a command, they use it. Before, only the app read that file, so every
  drafting command needed Claude Code installed. With no Claude found, the
  message now says how to route the work. A routed draft is recorded by its
  route (`openai:<model>`).
- **A long prompt reaches a routed model.** A prompt past the size an argument
  can carry is sent on stdin, which the Ollama and OpenAI shims did not read:
  the spawn failed with "no prompt". Both read it now.
- **Codex on Windows: the hooks are not written, and the command says why.**
  There Codex runs a hook through `cmd.exe`, which cannot run the line
  VibeGraph writes; before, the file was written and every hook failed
  silently. Run Codex and the command inside WSL.
- Still not checked: a live Codex session, and a request to OpenAI's real API.
  A routed model has no file tools in the drafting commands (the shims offer
  MCP tools only), so it works from the prompt alone.

## 0.70.0 (2026-12-21): an architecture map you can read when it is busy

- **Lines no longer bunch.** The lines in each gap between columns are ordered
  to cross as little as possible and packed into tracks 12 px apart; a gap
  widens to hold them. The ports on a busy card spread along its side and the
  card grows to hold them. Of the layouts that keep most of the zoom, the one
  with the fewest crossings is drawn. On the largest of six outside projects
  measured, the Tools lens went from 340 bunched lines to 0 and from 1,958
  crossings to 576. The map is wider than before (fit zoom 0.51 to 0.43
  there), and one project's Payloads lens hides one more label.
- **Filters, at the bottom of the map.** Show or hide hops, writes, reads,
  calls and uncertain lines (hidden lines are left out of the routing, so the
  others spread out; cards stay where they are). Labels on every line, only on
  the focused card's lines, or none. Focus: hovering or selecting a card lights
  its lines and the cards at their other ends and fades the rest; it stands
  aside while a trace, a flow or a stage already dims the map. The settings are
  remembered in the browser.
- **The exported `architecture.html` and the SVG** draw cards at the height the
  map gives them, so a line never ends off its card.

## 0.69.0 (2026-12-19): promises, what people must end up with

- **`vibegraph promise`** records what people must end up with. `promise ask
  <file>` turns what the code reads, writes and calls into questions under four
  ways to fail someone (wrong, lost, stuck, exposed), each naming its call and
  line. `match`, `close` and `report` record, before each fix, whether a
  promise had already named the bug. Zero tokens; nothing is blocked and no
  promise is checked automatically. Only a person writes the intent and
  confirms or drops a promise.
- **`/vibegraph-promise`**, a task skill for fixing a bug or starting a feature,
  installed by `init --skill` with the others. It holds no project's details:
  those are in `.vibegraph/promises.json`. An earlier hand-written
  `direction-truth/directions.json` is read as it is and never changed.
- **`promise ask` recognises an order, a payment, a message or a paid model call
  by its name** when the object's type is not known, and marks it `[read by its
  name]`. It skips calls nobody is owed anything by (making a folder, finding a
  path). Where it cannot see further it says so: the line that runs something
  chosen while running, the project's own methods it could not follow, and the
  files to ask about next.
- **The skill tries to break a promise before it says one holds**: a failure, a
  retry, a stop halfway, a second run, another way in. Nothing checks that it did.
- **A bug is matched to a few promises, not shown all of them.** `promise pick`
  prints one line each; the session chooses at most three by meaning; `promise
  match` then prints those alone, as what the fix must make true by every route.
  In a small test (5 made-up bugs, 2 runs each) the whole list did no more than
  the same list without the promise that applied (4 of 10 full fixes each), and
  that promise alone did better (7 of 10, against 2 with none).
- **`promise rulings`, and the same lines in `add` and `match`**: decisions the
  project's documents record about the same thing, found by shared words, to be
  read. A written decision outranks a promise; the skill says so.
- **`promise gaps`** lists what people and timetables start that no promise names,
  and which ways to fail someone no promise covers. **`promise wide`** says how to
  write one that the next bug cannot step round.
- A page that explains it: `docs/guide/PROMISES.html`.
- **A promise reaches a session in its request.** `promise ticket "<request>"`
  (or `--file`) prints the request with the promises of the part it is about
  written into it; the Agent Manager's run sends its task the same way and
  says so on the timeline. The part is a GROUP (`group` on a promise, or the
  folder of the code it names), chosen by the request's words and the files it
  names, at most eight promises. Measured on made-up features in three outside
  projects, 16 runs an arm: nothing stated 0, the group written in by this
  command 6 (1 with the promise that applied removed), chosen by hand 10.
- **By hook, for a session nobody composes a request for:** the same group
  beside the prompt, a note at an edit to a file a group names, and one ask at
  the end of a turn that changed code. A `pre-edit` hook event (not installed
  by `init --hooks`) can hold back the first write, or with
  `VG_PROMISE_HOLD=first` the first step. Measured the same way these scored 1
  to 4 of 16, so the request is the delivery to use. `VG_PUSH_PROMISES=0`
  turns all of it off.
- `promise pick --feature` and `promise owes <id>` for the skill's feature step.

## 0.68.0 (2026-12-19): Codex as a second coding agent, and an OpenAI route per tier

- **A tier can be served by OpenAI.** In the Models panel, or in
  `.vibegraph/models.json` as `{"provider": "openai", "model": "<id>"}`, a tier
  (thinking, routine, workers) runs on OpenAI's API through
  `scripts/vg_openai_shim.mjs`, which speaks the `claude -p` contract every
  spawn already uses, with the VibeGraph MCP tools offered to the model. The
  route must name a model; with none the tier stays on Claude. `endpoint`
  points it at a server compatible with OpenAI's (Azure, OpenRouter, vLLM, LM
  Studio); `api` picks `responses` or `chat`, and with neither the shim uses
  `responses` for api.openai.com (its newest models call tools only there)
  and `chat` for any other server.
- **The key stays in the environment** (`OPENAI_API_KEY`, or `VG_OPENAI_KEY`):
  never an argument, never in `models.json`, never in an audit label.
  api.openai.com without one is refused before any request. Requests ask
  OpenAI not to store the conversation (`store: false`). No sampling field is
  sent unless `VG_OPENAI_TEMPERATURE` is set, because current reasoning
  models reject them.
- The Ollama shim and the OpenAI shim share one core (`scripts/shim/core.mjs`:
  the argv contract, the MCP tool bridge, the turn loop); each is that core
  plus its wire. The Ollama shim's behaviour is unchanged.
- **Not checked: a request to OpenAI's real API** (no key was used; the suite
  drives a fake server shaped from OpenAI's documentation). Not routed: the
  GUI chat and the Agent Manager's hooked run, which need Claude Code itself.
  A run on this route is recorded as unpriced.
- **VibeGraph runs beside OpenAI's Codex CLI as it does beside Claude Code.**
  The same four hooks (session start, prompt, after an edit, at the end of a
  turn) deliver the same context and block the same new rule break. `init` and
  `hook install` write Codex's own files: the "read this first" block in
  `AGENTS.md`, the hooks in `.codex/hooks.json`, the skills in
  `.agents/skills/` (called as `$vibegraph`).
- **No flag to remember.** `init` sets up the agent that runs the command and
  every agent the project has a file of (`.claude/`, `CLAUDE.md`, `.codex/`,
  `AGENTS.md`); Claude Code when there is none, as before. `--host
  claude|codex|all` chooses. An installed Codex hook says which agent it
  belongs to (`--host codex`), so nothing is guessed when it fires.
- **A person's step is refused under Codex.** Codex marks the commands it runs
  with `CODEX_THREAD_ID`, `CODEX_SESSION_ID` and `CODEX_CI`; with any of them
  set, `constraints ratify`, `plan agree` and the other person-only steps are
  refused by name, and what the session records is a model's. **Behaviour
  change:** before, a Codex session carried none of Claude Code's marks, so it
  could take those steps and its rules were filed as a person's.
- **What differs is in one file per agent** (`scripts/cli/hosts/`): its marks,
  its files, its hook events and matcher, how much hook text it keeps inline
  (Codex: 10,000 bytes, so 9,000 characters are sent), and its payload. Codex
  edits through one tool, `apply_patch`, which names its files inside the patch
  text: one added or updated file is checked as that file, a patch over several
  files, a delete or a move as a shell edit is. Adding an agent is one adapter
  and one line in the registry.
- **`doctor` reports each agent's hooks apart**, and a hook fired by one does
  not answer for the other's.
- Codex's formats were read from its documentation and source (release
  rust-v0.179.0), and the suite drives the CLI with Codex's payloads and
  marks. **Not checked: a live Codex session** (none is installed where this
  was built). Codex runs a project's hooks only in a trusted project and only
  after each hook is trusted with `/hooks`.
- Not covered for Codex: the `/vibegraph-control` pane and the autonomous mode
  (both read Claude Code's own session), the wsl.exe hook form for a
  Windows-side session, and telling a headless `codex exec` from a person's
  session. VibeGraph's own model calls (drafts, the chat, the Agent Manager)
  still run Claude.

## Unreleased: a command that stays on the machine is not an unknown connection

- **A local command leaves the protection count**, as loopback does. `git
  status`, `git log` and the other git commands that work on the repository on
  disk cross no network, and neither does any program asked only for
  `--version` or `--help`. A line whose every command is local has no
  protection mark, and says which command it read. **Behaviour change:** such a
  line showed "?" before.
- **"Every call is local" is checked against the text of every file the box
  reaches**, not only the call sites the parser attributed: a fetch through a
  runner (`run_all(["git", "fetch"])`) or a chained helper call
  (`git(root, "fetch").strip()`) keeps the "?" and is named. A command that
  cannot be read counts as one that may leave. Not read: a program whose name is
  built at run time, and a helper passed on as a value.
- **`gh` proves its own protection**: it speaks to its host over https only.
- **A URL is followed through up to three names**: shell variables
  (`"$API/v1"`), a constant held by a class (`self.BASE`) unless something sets
  it on the instance, and a setting's default (`${API:-https://…}`,
  `process.env.API || "https://…"`, `os.environ.get("API", "https://…")`). The
  evidence names the setting that can replace a default. A loopback default is
  not read: it says where a program runs in development.
- **A git setting's key is not a destination.** `git config
  "http.https://host/.extraheader"` drew a line to a host with the scheme
  `http.https`.
- **A call is read in the file it is written in.** Node ids repeat across files,
  and the map looked a call up by its id alone, so the first file holding that
  id answered for the rest: an https call could be counted as another script's
  loopback. The thread contract's externals now carry `file`. **Behaviour
  change:** some lines gain or lose call sites, and some split by host
  (`test:edge-commands`).

## 0.67.1 (2026-12-11): each command's help shows its own options

- **`init --help` lists `--hooks` and `--windows` again.** From 0.65.0 the
  `readme sync` entry sat inside `init`'s options in the help text, so
  `init --help` stopped at `--readme` and `readme --help` showed `--hooks`,
  `--windows`, `--remove-hooks`, `--mod` and `--remove-mod` as its own. Two
  more entries had the same fault: `config --help` showed `init`'s `--skill`,
  `--skills` and `--remove-skill`, and `explain --help` showed the description
  of `databases`. The text is moved, not reworded; no command changed
  (test:cli-help).

## 0.67.0 (2026-12-11): what a path holds, asked before a command runs

- **`stores holds <path…> [--json]`: what a path holds, asked before a command
  runs.** For each path it says the ratified store that covers it, the ratified
  stores and stated files under it when it is a folder, and whether it is the
  project root or a folder above it. It reads `.vibegraph/stores.json` and the
  folder, with no parse, so a guard can call it on every command. It exits 0
  whatever it finds: VibeGraph blocks nothing with it, the caller decides.
  Not counted, and said in the output: proposed stores, and the data zones the
  code derives. Built for an agent gate that checks a command before it runs (test:store-holds).

## 0.66.0 (2026-12-11): a module load is not a run, however it is spelled

- **A load is read by the call nearest the path**, in one place
  (`scripts/frontends/module_loads.mjs`) for the map, the discoverer and the
  thread contract. `import("./x.js").then(…)`, `(await import("./x.js")).run()`,
  `Promise.all([import(…)])`, `lazy(() => import(…))`,
  `app.use("/x", require("./x.js"))`, `importScripts`, `addModule` and Python's
  `spec_from_file_location` were read as commands unless the load stood alone.
  A load that lands on a program of its own now says "loads module" (`fileOp:
  "load"`); any other makes no hop, like a static import.
- **A call on a loaded module stays in the loader's thread.**
  `.then((m) => m.mount())`, `.then(({ mount }) => mount())`, `const m = await
  import(…); m.mount()`, `(await import(…)).mount()`, a `Promise.all` of imports
  and `require("./x").mount()` reach the function, as `const { mount } = await
  import(…)` already did (`scripts/frontends/jsts/load_bindings.mjs`). A built
  path, a name bound twice and a name an inner parameter hides are refused.
  **Behaviour change:** a page or a server now counts the calls its lazily
  loaded modules make as its own.
- **A load, or a variable called `node`, makes no file a program.** A page's
  `import("./panel.js").then(m => m.mount(el, node))` made the panel an entry
  "run as a command". Outside quotes an interpreter's name counts only before
  the script it runs. **Behaviour change:** such an entry, its thread and its
  place in a box are gone; the code is in the thread that loads it.
- **`vi.mock("./x.js")` and the like name a file**, they do not run it.
- **An arrow with no parentheses keeps its parameter** (`req => …` had none
  recorded). **Behaviour change:** checks that follow a handler's input may now
  report a flow they missed.

## 0.65.0 (2026-12-10): a box's panel says more, and a file that is read is not "run"

- **The panel shows the call under each row**, as the code spells it, with
  "1 of n call sites" when the line stands for several. It was only a hover
  tooltip.
- **A ratified scope's words show on the rows the code already draws.** They
  were dropped when the derived row existed. An uncited one is faded and a
  stale one says STALE, as elsewhere.
- **The panel opens with what the box's files say they are**: the first
  sentence of each entry file's header comment, as written, for a box of at
  most three files. Licence and lint lines are skipped. It rides the GUI's copy
  of the model only: no export, MCP answer or hook carries it.
- **A script handled as a file is not "run".** `readFileSync("ui/worker.js")`,
  `cp tools/job.py …` and a build's list of paths now read "reads file",
  "copies file" and "names file" (`fileOp` on the hop and the edge). A read
  inside something that executes it (`vm.runInContext(readFileSync(…))`,
  `executescript(open(…))`), or a list in a function that also starts a
  process, is still a run. The hop is kept, so `affected` still reaches the
  test that reads a changed script. **Behaviour change:** those lines drew
  `exec` or `command` before, and no longer feed the "what this command ran"
  claims, a command broker's legs or a stated payload rule.
- **`$HOME` and the other names the system sets bind no file store.** A
  constant called `HOME` in one file made every script that reads `$HOME` a
  user of that folder. **Behaviour change:** a store box that rested only on
  such a name disappears; a name or scope agreed for it then names no box. A
  scope on a box whose lines change reads STALE until it is scoped again.

## 0.64.0 (2026-12-10): the edge grammar after a field review

- **One tool line per destination.** A `uses` line into an HTTP client, a
  model API or a remote tool whose calls go to two or more named hosts is now
  one line and one box per host (`tool:fetch@api.openai.com`, labelled with
  the host, "through fetch"), each with its own protection and checks. Calls
  whose URL is not read, or whose host the code builds at run time
  (`https://${domain}`), stay on the tool's own line. **Behaviour change:** a
  map that drew one `fetch` line to three APIs now draws three lines; a stated
  group that names `tool:fetch` by id does not take the new boxes (a `match`
  rule on the tool does).
- **A URL is read where it is written.** A project function that takes the
  URL as a parameter (a funnel over `urlopen`) is read at each caller, one hop
  up, and says "(through urlopen)"; a `Request(url)` is read through its
  binding.
- **Same-origin calls are hops.** `fetch(ROOT + "api/x")`, `fetch(new URL(p,
  import.meta.url))` and an absolute `"/x"` from a page or a Web Worker are an
  http hop to the route that serves the path, including a Worker's `pathname`
  routes (`path === "/x"`, `startsWith`, `includes`). A path no route serves
  goes to the Worker that serves the page from its assets. Their protection is
  "not known: same origin", never guessed.
- **Loopback leaves the count.** A call to 127.0.0.1 / localhost crosses no
  network: a line that is only loopback has no protection mark and says "this
  machine only"; on a mixed line it is named and not counted. **Behaviour
  change:** such lines drew "no encryption" before.
- **A check holds only at every call site.** Otherwise it is PARTIAL: "n of m
  call sites", the sites without it named, a dashed badge. A partial check no
  longer silences the trust alarm. **Behaviour change:** checks that read
  whole before may now read partial.
- **More checks read.** A credential sent by `curl -H`, `--config` /
  `-K` with a `header =` line, `--oauth2-bearer` or `-u` (curl only), and
  `wget --header`. An input taken from a project function's result with an
  early return on its error is "allowlisted".
- **`http.server`, `socketserver` and `wsgiref` are servers**, not outbound
  HTTP tools.
- **Where the "!" alarm fires, said.** The legend and the Explain page say it
  marks only lines between two stated trust or zone groups; the Explain page
  counts the other unproven crossings of stated groups.
- **Stated connection facts.** `connection add <from> <to> --protection
  tls|mtls|none | --check …` with a quote from a project document
  (`.vibegraph/connections.json`; MCP `vibegraph_connection`). A person's fact
  lands agreed, a model's waits for `connection agree` or the inbox. An agreed
  fact fills a protection or check the code leaves unknown (kind STATED),
  replaces a partial derived check, and is said beside a derived value it
  contradicts ("STATED and DERIVED disagree"). A fact whose quote left its
  document is not applied.
- **Fixed: the Explain panel can be linked to.** `#go=explain`, `show explain`,
  MCP `vibegraph_show` and the Claude Code pane refused it since 0.62.0.
- **`vibegraph_architecture` takes `compact`** (boxes, groups and each line's
  channels in words) **and `plan`** (the open plan on the map).

## 0.63.0 (2026-12-09): every box scoped when the Brief runs

- **One Brief run now says what every box on the map is for.** A box whose
  code already shows what it does (an In → Process → Out from the code) gets
  a **purpose line**: one sentence under 140 characters, no operation words,
  cited. The gate refuses a purpose line that only repeats the box's name, and
  leaves out operation words given for it (the code says them). A **silent**
  box (the code says little) still gets a full scope. Before, one Brief call
  scoped at most 6 silent boxes and no other box. Now the same run scopes
  every silent box in batches of up to 15 (at most 8 batches), and the
  estimate counts the batches first. Missing purpose lines alone do not cost
  another call: the run says how many and `brief codebase --only scopes` asks
  again. `--only scopes` asks only about boxes with no scope yet, so new code
  is scoped without re-asking the rest. On a copy of a 27-box project: 6 of 27
  boxes scoped before, 27 of 27 now, for +846 characters on the main prompt
  and one more call.
- **A scope from the Brief now goes STALE.** Each scope carries a basis: the
  text of its call-site lines, its edges and their payloads, and its ratified
  spec. A Brief scope had no basis, so it could never go stale. `brief
  codebase --stale` (and the Brief sync) now re-asks the stale scopes too.
  **Behaviour change for every scope:** the basis is the call-site lines'
  text only, without line numbers or the lines around them. Code that moves,
  or a new line beside a call, no longer marks the scope STALE. The basis now
  names its scheme (`s2:`). A scope saved with the older basis is not judged,
  as a scope with no basis never was: it is not shown STALE, and scoping the
  box again gives it the new basis.
- **Where a purpose line reaches.** The prompt hook adds "What its parts are
  for" to a routed thread: the process first, at most 6 boxes a thread, each
  box once a session, a stale one marked. `architecture.md` puts the purpose
  first in a box's row, `vibegraph_node_io` returns it, and the inspector
  labels it `purpose`.
- **Fixed on the way.** Ratifying the Brief's scopes replaced a scope a person
  had written by hand when it had a summary but no operation words. A full
  scope is now any scope that is not purpose-only, everywhere. A batch's
  refusals cover only the section it asked for. Before, a scopes batch listed
  the spec's refusals a second time. In the GUI, a failed batch no longer
  fails a draft whose main call was saved.

## 0.62.0 (2026-12-09): the Explain page, the edge grammar and a describing vocabulary

- **The tests give the same result inside Claude Code as in a terminal.** A
  test that acts as a person now clears both marks Claude Code sets
  (`CLAUDECODE` and `CLAUDE_CODE_ENTRYPOINT`) through one helper,
  `test/helpers/person.mjs`; most cleared only the first, so a run from a
  Claude Code session or one of its hooks failed `test:setup` and
  `test:mod-install`. Tests only: the person-only guard is unchanged.
- **A system is described in a fixed vocabulary, so two systems compare.**
  Every word that describes on the Explain page, in the edge grammar and in
  the map legend now comes from one file,
  `src/shared/describe-vocabulary.json`. It holds 19 facets: where a line
  comes from, freshness, page section, the edge grammar's four channels
  (status, protection, interaction, checks), hop kind, place, part, built or
  planned, entry point, how often, where a schedule is written, how a model's
  reply is bound, stated-fact topic, who recorded it, plan item and plan
  verdict. The Brief's core words join as three more. Each term has words, a definition and,
  where useful, a broader term. Every Explain line carries its terms
  (`terms: ["kind:derived", "protection:tls", …]`), and each thing carries
  them once, so a count is a number of things. `vibegraph explain --terms`
  writes the page as term counts. `explain --compare <file>` sets this
  project beside another's saved `--terms` or `--json`, facet by facet. Terms
  that differ are compared again at their broader term ("hourly" and "several
  times a day" are both "more than once a day"). Profiles from two vocabulary
  versions are refused. The export writes `explain-terms.json`. A project
  cannot add a term. A word the code needs that the vocabulary lacks is an
  error, and `test:describe-vocab` pins every union the page reads (the TS
  types, `ARCH_CATEGORIES`, `GROUP_KINDS`, the map and project IR schemas) to
  the file. Schedules gain a `cadence` term read from the cron (`cadenceOf`).
  **Behaviour change:** some words on the page changed. A schedule names
  where it is written in words ("a GitHub Actions workflow", "a cron line a
  script installs (deploy/setup.sh)", not "workflow"). A place says its kind
  in words ("trust boundary", not "trust"). Entry kinds read "command" and
  "public function", not "cli" and "public_api". A plan item is singular
  ("process", where it used to say "processe"), and a verdict is in words
  ("not built"). A Brief line out of date now says "STALE:" like a fact.
- **A Cloudflare Worker's own outbound calls are on its thread again.** In
  `export default { async fetch(request, env) { … } }`, a bare `fetch(url)`
  in the same file is the global `fetch`. The JS/TS builder, the linker and
  the thread extractor all linked it to the Worker's own handler, so every
  outbound call the Worker made read as the handler calling itself and left
  the map. Found on FieldMap, where the Worker's OpenAI call was missing from
  its line. A member of `export default { … }` now binds no name in scope.
  **Behaviour change:** a Worker's line now counts its own HTTP calls, so its
  protection, credential and schema marks can change. On FieldMap the
  Worker's line went from 3 call sites to 6.

- **Model calls say when one use is called from two places.** The Explain
  page's model-call section names a schema or tool that a literal binds at
  more than one site (on FieldMap, `set_map_filters` from the Python tool and
  from the Worker). A name that is computed at run time is never matched.
- **The Explain page: how a project is set up, for a person** (PLAN-M-EXPLAIN
  E8). `vibegraph explain` writes one page in nine sections: what it is for,
  the system map, where each part runs, the subsystems, schedules, model
  calls, who decides what, live state, and what is planned. Each line says
  its kind (DERIVED, STATED, PLANNED, OBSERVED or PROPOSED) and where it comes
  from. A line whose source moved on says STALE, GONE or OLD in brackets. A
  section with nothing to say says why. No model writes any of it.
  `--subsystem <folder>` narrows the page to one top folder (a folder that
  holds most of the code is split one level down; `.github/` is not a
  subsystem). The output is `--md` (the default), `--html` (one
  self-contained page with the map drawn in it) or `--json`, written with
  `--out <file>`. The export writes `explain.md` every time, and
  `explain.html` with `--architecture`. In the app, the **Explain** toolbar
  button opens the same page in the panel sheet. Its navigation goes to each
  section, it has a subsystem picker, and "Open the map" goes to the System
  view. MCP `vibegraph_explain_project` returns the same page (with
  `subsystem` to narrow it) for a session that has not seen the code. The
  CLI, the export, the app and MCP use one builder, so they cannot disagree.
  The map image now draws planned boxes and groups dashed.

- **Stated facts, quoted from documents** (PLAN-M-EXPLAIN E7). Some facts the
  code cannot say: who the project is for (goal), who decides what
  (governance), and which repository deploys and where secrets live
  (topology). `vibegraph fact add "<fact>" --topic goal --doc <file> --quote
  "<the document's words>"` (or MCP `vibegraph_fact`) records one. The quote
  must be the document's own words, or the fact is refused. A person's fact
  is agreed when added. A model's fact waits for a person: `fact agree`, or
  the inbox, which shows the quote. A fact is STALE once its quoted words
  are no longer in the document. If the passage only moved, the fact stays
  current and its line follows. If the document is deleted, the fact is
  GONE. The facts live in `.vibegraph/facts.json`, the fourth kind in the
  stated registry. The export writes `facts.md`, grouped by topic.
- **Live state, observed, with dates** (PLAN-M-EXPLAIN E6). `vibegraph
  observe record "<fact>" --command "<cmd>" --result "<what came back>"`
  (and MCP `vibegraph_observe`) keeps what a check of a running system
  returned. The record holds the command, the result, the date and who made
  it (a person or a model session), in `.vibegraph/observed.json`, which is
  meant to be committed. Each observation has a lifetime (`--lifetime`, a week
  unless said). Past it, the observation reads OLD and is never treated as
  current. A command or result that looks like it holds a credential is
  refused. `observe list` shows each one with its age. `observe remove` is a
  person's step. The export writes `observed.md`. A planned line with a
  current observation about it (`--about <boundary id>`) is drawn OBSERVED
  (dotted): running, not in the code. A built line keeps its status.
  **Behaviour change:** the edge grammar's observed status now reads
  "observed running, not in the code" (it said "observed in a run only").
- **The plan is in the export, on the map** (PLAN-M-EXPLAIN E5). When a plan
  is open, `architecture.md` ends with "The plan on the map". It lists the
  planned items the code realised (with the real box that holds each), the
  planned items the code does not have yet, and every planned boundary with
  its plan-check verdict and its edge grammar. With `--architecture` the
  export also writes `architecture-plan.html`: the map with the plan on it,
  planned boxes and groups dashed. A planned boundary speaks the edge
  grammar: status PLANNED, protection and interaction read from its protocol,
  a check badge for each rule about it (read from the rule's words, said as
  such). A planned boundary across two stated trust zones with no planned
  check carries the red "!" in the GUI too. A closed plan writes nothing.
  **Behaviour change:** a planned edge's dash in the Plan and Overlay views
  is now the grammar's planned dash, and it gains the grammar's ends.
- **The map's lines say what they carry: the edge grammar** (PLAN-M-EXPLAIN
  E4). Every edge has four channels, each with a kind (DERIVED, STATED,
  PLANNED, OBSERVED) and its evidence, read from the IR only. Each channel
  is drawn its own way:
  - status is the dash: solid built, dashed planned, dotted observed;
  - protection is the line form: double for TLS, a lock for mutual TLS, a
    grey "?" when the code does not say;
  - interaction is the ends: filled head call, open head message, heads at
    both ends with a dot where it opens for a stream, a diamond for a
    command, a clock for a schedule;
  - checks are badges: a credential sent, the reply bound to a schema; at
    most two, then "+n".

  An edge is TLS only when every one of its call sites names an `https:`
  (or `wss:`…) URL, directly or through a constant. Two https sites beside six
  that name no URL read "?", never a single line. A line between two stated
  trust zones with no check and no proven encryption carries a red "!". The
  GUI map, `architecture.html` and the pane's SVG draw the same marks from one
  function (`src/shared/edge_marks.ts`). The legend lists only the marks in
  use, with a switch per channel. The inspector, and the HTML page's panel,
  list every mark with its evidence. A folded line (Overview, Bird's-eye)
  claims only what holds for every line in it.
  **Behaviour change:** where the grammar draws an edge, its dash comes from
  the status channel alone, so a weak edge is faint, no longer dashed. The
  old "solid = seen called · dashed = ambiguous" legend line shows only for a
  model with no channels. `architecture.vibegraph.json` edges gain
  `channels`.
- **GitHub Actions is a box of its own on the map** (E3). Workflows no longer
  sit in the scripts box. The box says how many run on a schedule. **Behaviour
  change:** a project with ratified groups sees the new box as unplaced drift
  until a person places it.
- **Schedules in words, with no person needed** (E1). A cron line in a
  committed workflow, or one a project script hands to `crontab`, is a DERIVED
  schedule with its file and line ("every 15 minutes, at :07, :22, :37 and :52
  (UTC)"). Agreed schedules stay STATED. A cron no rule reads (`L`, `W`, `#`,
  both day fields set) stays as written.
- **Model calls by their shape** (E2). A request body to a model host is
  found in Python and JS: how its reply is bound (a JSON schema, a forced
  tool, tools offered, JSON mode, nothing), the schema or tool name (through a
  constant one hop), the function that sends it and where the reply is read.
  The parser keeps a function's structured dict literal as `literal`
  (field-additive in the IR schema).

## 0.61.0 (2026-12-08): in autonomous mode, the plan has no review queue; readme sync

Autonomous mode stays off by default; `vibegraph autonomous on` in a terminal
outside Claude Code turns it on, as before.

- **In autonomous mode the plan has no review queue.** An agent's plan edits
  (MCP `vibegraph_plan_edit`, `plan edit` from Claude Code, `plan observe`,
  `plan draft`, `software plan`) land **agreed**, marked `agreedBy: "agent"`,
  instead of proposed; an agent's change to an agreed item stays agreed and
  keeps the version you agreed in `agreedAs`. The agent may also agree
  proposals already waiting (`plan agree`, `plan review --agree`, the inbox),
  and its decisions in the ledger are agreed as they are recorded. Nothing
  waits for you. You can still reject any of it: `plan review` lists what the
  agent agreed (never counted as waiting), `plan review --reject <section:id>`
  or the Plan panel's **Reject** brings back your version or drops a new item,
  and editing an item makes it yours. `autonomous report` counts them.
- **Still yours with the mode on:** the plan's objective (an agent's is still
  an open question), starting, closing or reopening the plan, closing or
  dropping its questions, and promoting a planned rule into constraints.json.
  With the mode off, everything above works as in 0.60.
- **Fixed:** a person's step Claude ran was checked against the autonomous
  mode of the folder the command ran from, not the project it named, so a
  project turned on lifted steps aimed at a project left off. The mode (and
  the log) are now read at the project the step acts on.
- **`readme sync`: the derived part of a context file, kept current by a
  script.** `init --readme` adds an empty marker pair to the root `CLAUDE.md`
  (else `AGENTS.md`). `readme sync` writes between the markers, with no model:
  the stated rules with the places their words name, the architecture groups,
  boundaries and single writers. It also writes one nested file per group
  folder with its entry points. `--check` exits 1 when stale. A hand edit
  inside a block is refused without `--force`. Each file is capped at 32,768
  bytes (Codex reads no further; `--cap=none` lifts it for an agent that reads
  a file whole), and what does not fit is named. Nothing changes for a project that
  does not run it. On one task, with Claude Code and `--cap=none`, files it
  wrote from the stated rules and the code were clean in 13 of 14 runs against
  5 of 16 for the maintainers' own file, in a batch added after the first
  (2 of 16) left the pre-registered comparison uninformative; files written
  from the code alone, without rules, were no better than no file
  (`bench/hypotheses/h030-generated-context-file.md`).

## 0.60.1 (2026-12-08): affected says how to run each test

- **`affected` says how to run each test it lists.** Each test in `--json`
  gains `run`: `{argv, cwd, from}`, the command that runs it from the project
  root with no shell, or null with `runReason`. A new top-level `commands`
  list holds each distinct command once, with the tests it runs. The text
  report shows the same under each test and as a list. Commands come from the
  project's own files: a `package.json` test script that names the file (with
  the package manager the project names), the package's vitest or jest config,
  `node --test` for a JS file that imports `node:test`, pytest down to the
  function when the project uses pytest (else unittest down to
  `Class.method`), and `cargo test` from the crate. A runner config built at
  run time, a module-level test function in a project with no pytest, a
  TypeScript file `node --test` cannot run plain and a gtest test give null and
  say why. On VibeGraph itself, a change to `scripts/cli/init.mjs` lists nine
  `npm run test:<name>` commands, never `npm test`. Existing fields and the
  exit codes are unchanged; nothing is run.

## 0.60.0 (2026-12-07): the plan feature, from field use

Fourteen points from planning a new project with 0.59.0. Each change has a test
in `test:plan-feedback`; the fixture is `test/fixtures/plan/greenfield_demo`.

- **A planned tool is "realised" only when its planned users use it.** A
  ratified spec's client package now counts only where a file of a planned
  process that uses the tool imports it, directly or through project modules.
  Before, any import anywhere in the project counted. **Behaviour change:** a
  planned tool whose role the code fills with a different tool now reads
  "not-built", and the detail names that tool ("for db the code has sqlite3").
  It is not "drifted". A role mismatch (the tool is used, in another role)
  still reads drifted. In a role whose tools are different products
  (platform, http-client, model-api and others), only a tool named like the
  planned one is offered ("wave4" and `@wavehub/wave-client-web`); the others
  are counted, not named. In db, cache, queue, web-framework, frontend, test
  and tensor, every tool in the role is still offered.
- **One database is one card.** When a draft makes a database or cache a
  *process*, it now becomes a *store* reached through the planned tool.
  Threads and tools stop naming it as a process, and a note says what moved.
  On the map, a tool sits on its store, or on a db/cache process named after
  it ("· via tool"), instead of floating. Every tool card says who uses it, or
  "used by no planned process". New optional `usedBy` on a stack item.
- **Labels on planned edges are routed at their full length.** Before, the
  plan's "N keys · N rules" was added after routing and could cover card
  titles. When the line has no room, the label moves along the line, or it is
  cut with an ellipsis. The full text is the edge's name and its hover title. A
  planned card's title wraps to three lines, and the card grows to fit.
  Re-checked on a real plan (2026-12-07): each gap between columns that a
  planned edge crosses is widened to fit its label (up to 400 px), so labels
  are not cut to their protocol. A label's background is opaque. A label whose
  only free spot lies on other edges' lines (edges that leave one card side by
  side) is drawn above those lines. The first view starts below the Brief card.
  The map of the code and the exported artifacts are unchanged.
- **Pivotal boxes.** A planned box shows "through N" (the threads that pass
  through it). It shows "pivotal" when most threads pass through it, or when it
  is a cut point that two or more threads cross. The legend explains both, and
  Flows lights a planned thread's path.
- **Steps placed on a box.** A thread step written `@process-id: text` (or a
  store id) is drawn on that box when Flows lights the thread.
- **`about` takes a list.** A rule or question can sit on several items. A
  drafted rule or question with no `about` is placed on the planned ids its
  text names. This is a name match, and the person can move it.
- **`at` and `host`.** `at` is where the code will live. `at: null` means "not
  decided yet", and `assumes` names the open question that decides it. New
  optional `host` says where the process runs. When an `at` reads like a place
  ("Cloudflare"), `plan check` says to move it to `host`. When it is a path
  with a note after it ("ui/ (the portal views)"), it says to keep the path
  in `at` and the note in the label. Existing verdicts do not change.
- **A batch is checked whole.** `plan edit` names every failing op, with its
  field, its length and the limit. `--dry-run` writes nothing. `plan --help`
  lists the limits.
- **Room before spending.** `plan draft --direction` says how many rules the
  plan has room for, and refuses before any model call when there is none. The
  direction census says how many planned rules wait for a person.
- **Grounding.** An item reworded after it was drafted reads "quote edited"
  (`quoteBeforeEdit`). A `software:` quote is now checked against the spec's
  saved pages.
- **Entry-point suggestions.** A thread placed on a process is matched only
  against entry points under that process's `at`. A thread with no process
  needs a word of its own id in the entry's name. A test is suggested only for
  a test thread, and a test thread is offered only tests that share a word of
  its id, wherever the tests are.
- **Person and agent steps.** With no plan, `plan draft --from <doc>` prints a
  ready `plan init "…"` from the document's first sentence, said as a guess.
  The `autonomous` help says the plan's own items stay the person's. `inbox`
  puts more than five plan proposals on one line that points at
  `plan review`; `inbox --kind plan` lists each one.
- **`plan export --md|--html [--out <file>]`** writes one page to share, at a
  path you can commit. `--check` says whether that file is out of date.
- **`view --status`** says whether a viewer serves the project and since when
  (exit 0 or 1). A viewer that `view --ensure` starts says how long it lives:
  on WSL, until the distribution stops.
- **`view --stop` finds the viewer by its process too** (2026-12-07). After an
  upgrade, `--stop` said "it was not running" while the old viewer still held
  its port, so the next `--ensure` started a second one on the next port. The
  record is one way to find the viewer. The other is the process that serves
  the project (`node …/server.js <project>`), read from `/proc` on Linux. A
  viewer that a terminal still owns (`view` or `runVis.sh`) is left to that
  terminal, as before. On a system with no `/proc`, the record alone is read.

## 0.59.1 (2026-12-07)

- **The package README states only what the bench supports.** Three claims
  are corrected: the check flagged 8 real mistakes, 2 correct changes and 2 it
  is unsure of (not 10 real mistakes); Semgrep found the 6 catches it was
  compared on (not "the same catches"); and the exported-folder result is
  uninformative by the test's own rule. The code is the same as 0.59.0.

## 0.59.0 (2026-12-01)

- **Open source, under the Apache License 2.0.** The package is
  `@bjamina/vibegraph` on the public npm registry: the same name it had while
  private. If you installed it then, delete the `@bjamina:registry=` line from
  `~/.npmrc` so npm asks the public registry. A project's hooks and skills are
  refreshed by `init --hooks --skill` as after any upgrade. The commands (`vibegraph`, `vgk`, `vibegraph-knowledge`) and every
  file under `.vibegraph/` are unchanged.
- **The README and VISION.md now say what the bench measured**, and the earlier
  head-to-head figures are gone: they came from one task on an example this
  project wrote. In short: an agent given the rules keeps them however they are
  given; the hooks tie with a `CLAUDE.md`; the check sees real mistakes and a
  free tool found the same ones where it was compared; rules could not be found
  or translated automatically; the exported map was not shown to improve a
  frontier model's answers. Sample sizes are
  beside each line.
- **The bench is in the repository** (`bench/`): every hypothesis with the
  falsifier written before its run, the dated log, the harness and the
  results, negatives included. `bench/THIRD_PARTY.md` lists the text it quotes
  from other projects and their licences.
- **One platform SDK family's built-in definitions are now generic one-liners.**
  Its role and wire labels are unchanged.

## 0.58.4 (2026-11-30)

- **A session is no longer held to findings it did not cause, when VibeGraph
  is upgraded or a rule changes during the session.** The hooks hold a
  session to every finding its baseline did not have, and the baseline was
  taken once, at the first prompt. So after an upgrade that reads more (0.58.3
  does), or after a person added a rule over code that already broke it, the
  Stop hook asked the session on every turn to fix code it had never touched.
  The baseline now records the tool version and each rule's check; when either
  moves, the findings that the move explains are recorded as already there,
  and the session is told once. Unchanged: a break the session made before the
  move is still held, a break it makes after is still blocked, and a session
  that starts on a tree with violations was already quiet about them. Not
  covered: the tree changed by someone else (a pull, another session) with no
  upgrade and no rule change still reads as this session's.

## 0.58.3 (2026-11-29)

**Known issue in every release up to 0.58.2, fixed here:** an `import-only`
rule could read `pass` while a JavaScript or TypeScript file
outside the allowed places loaded the package. The file was fully read; the
load was written in a form the reader did not take for an import. If a rule
of yours guards a package, run `check` again after upgrading: a `pass` may
become `violated`.

- **Every way a JavaScript file loads a package is now an import of it.** A
  field project found two rules passing while one file loaded both watched
  packages. The reader made an import only for `import …` and for
  `const … = require(…)` / `const … = await import(…)`. Now also:
  - names declared first and filled later: `({ a } = await import("pkg"))`,
    `x = require("pkg")`;
  - a require made by `createRequire`, under its own name
    (`const req = createRequire(…); req("pkg")`) or called where it is made
    (`createRequire(import.meta.url)("pkg")`);
  - a package loaded with no name bound: `require("pkg").start()`,
    `(await import("pkg")).default`, `import("pkg").then(…)`, a load handed to
    a call. One walk over the whole file finds these; the file is recorded as
    binding the whole module, so a rule with `symbols` never passes on it.
  The stack facts, the import graph and every import rule read the same
  nodes, so all of them see these loads. A relative `import("./x")` is
  unchanged. On this repository (1,906 files) four loads were invisible
  before, all real, `prettier` among them.
- **An `import-only` pass says one more thing it does not follow:** a load
  through a require function under another name (a renamed `createRequire`,
  or its result passed on before it is called). The old sentence named only a
  computed name, which read as if every literal name were followed.

## 0.58.2 (2026-11-28)

- **Two more forms of valid TypeScript the pinned grammar could not read are
  now read.** The same field project, on 0.58.1, still had thirteen rules
  unverifiable: four files that compile clean read "partly read". 0.58.1 made
  the dropped count honest, and that exposed them. The two forms: a call whose
  type arguments hold an import type, `await importOriginal<typeof
  import("node:crypto")>()` (the usual way a test mock keeps the real module),
  and two comparisons the grammar takes for type arguments, `a.x < 0, …, v >
  (b.y || 0)`. Both are repaired at the same length, under the same two floors
  as before: only a source that parses with errors, only when the result has
  fewer. The text the IR keeps is cut from the real source. **An existing user
  may see** rules that read unverifiable for such a file now read pass or
  violated. On that project's tracked TypeScript (1,287 files) the grammar
  alone stops on 8 files, and none is left partly read.

## 0.58.1 (2026-11-27)

**Known issue in every release up to 0.58.0, fixed here:** a TypeScript, C++ or
Rust file with a syntax error could be called fully read. The frontends counted
only the parse errors their walk visited, so `let x = (1;` read "0 constructs
dropped". A pass over a file is held unverifiable only when the file is known
to be partly read, so a rule could read PASS over a file part of which was
never read. Bash and SQL files were not affected.

- **The dropped count is the parse tree's own**, in the TypeScript, C++, Rust
  and bash frontends. **An existing user may see** files that read fully read
  now read "partly read, N construct(s) dropped", and a rule that passed over
  one read UNVERIFIABLE, naming the file. Those constructs were never read.
- **Valid TypeScript the pinned grammar could not read is now read.** A field
  project had thirteen stated rules unverifiable because of one line:
  `def: import("./jobs").JobDef<any, any>;`. The grammar has no rule for
  what follows an import type. Three constructs are now blanked at the same
  length before parsing, only in a source that parses with errors, and only
  when the result has fewer: type arguments or `[]` after an import type, a raw
  control character in a template string, and a bare `&` in JSX text.
  **An existing user may see** rules that read unverifiable for such a file
  now read pass or violated. In this repository's own source, files the
  grammar stopped on went from 16 to 2 (both deliberately broken fixtures).

## 0.58.0 (2026-11-23)

**Known issue in every release up to 0.57.0, fixed here:** an `import-only` rule
about one of the project's OWN modules could pass while files broke it. The check
read each file's list of imported tools, which has no entry for a project module
a TypeScript file imports by a relative path or an alias, and misses a Python
import written inside a function. So "only X may import `lib/secret.ts`" read
"satisfied: no file imports it at all". Rules about third-party packages were
not affected.

- **A test's thread is kept as its reach only (behaviour change).** On two
  projects of about 1,000 files, over 90% of threads were tests and they held
  96 to 99% of the thread bytes, which stopped `check` on one of them. A test's
  thread now holds the files and functions it reaches and nothing else.
  **What an existing user sees:** the export writes no contract page for a
  test (the index says how many); a thread-scoped rule is never checked on a
  test's thread (a pass says how many it left out, and a rule that routes only
  to tests reads UNVERIFIABLE where it may have read pass or violated);
  `plan check` reads UNVERIFIED for a planned thread whose entry point is a
  test; the Stack panel says "not read for calls" for those threads; the first
  run after the upgrade rebuilds the cache. "Tested by" and `affected` are
  unchanged. Opening a test in the viewer still shows its whole thread.
  `VG_TEST_THREADS=full` restores the old behaviour everywhere. Measured:
  thread cache 6.84 GB to 442 MB and a warm dry run 2.5 min to 4 s on one
  project; on the other, every hook completes (first prompt 58 s, a post-edit
  after editing a file nearly every thread walks 96 s, then under 10 s).
- **On-demand thread extraction cut every cross-file call, fixed.** The
  diagram's Thread button, a model's `forward()` thread and the MCP tools
  `vibegraph_extract_thread` / `vibegraph_thread_blind_spots` showed a call
  into another file as an external. They now show the step and what it
  reaches, as the thread list always did.

- **A partly read file no longer blocks a rule it cannot bear on.** A pass is
  held unverifiable when a file that could hold what the rule is about was not
  fully read. For `import-only`, `callers-only` and `role-only`, the rule's
  `files` is its allow-list, and the languages of every file under those folders
  were counted as the rule's. So a shell or SQL file under an allowed folder
  blocked a rule about an npm package it cannot import (a field project's
  `check` exited 2 on eleven rules for five such files). The rule's languages
  now come from where its tool or target occurs. A partly read file in one of
  those languages still blocks, and a rule that names nothing the IR can place
  still counts every language. **An existing user may see** rules that read
  unverifiable now read pass. Re-run on the calibration set (typer, zod): no
  known-bad rule reads pass.
- **A false pass in `import-only`, fixed.** The check now also reads the
  project's import graph for a project module's importers. **An existing user
  may see** a rule of this kind that passed now read VIOLATED, naming the files:
  those violations were always there. A test in this repository had pinned the
  false pass (a module imported inside two functions, recorded as "nothing
  imports it"); it now pins the violation. Re-run on the calibration set: no
  known-good instance of `import-only` became a violation on the two
  repositories that still load (typer, zod); the third (textual) no longer
  loads on this version (the scaling limit), so its instances were not re-run.
- **Checks that are easier to write right** (bench h017: of 19 checks Claude
  wrote from stated rules, 17 were partial or wrong, most for reasons the tool
  could have said).
  - `import-only` reads `node:fs` and `fs` as one module. A rule spelled as the
    code spells it (`node:async_hooks`) read "no file imports it".
  - A module path in `symbols` (`["mcp.types"]`) is refused. It matched nothing,
    so the check passed on nothing. A symbol is a name the tool exports; a
    submodule goes in `tool`.
  - When every offender of a violated check is a test file, `constraints add`
    says so and names `"allowTests": true`. The verdict is unchanged.
  - `constraints kinds` shows `layer`'s optional fields (`siblings`,
    `allowTests`), says an empty `files` forbids test files too, and says
    `co-changes` reads a change, so it is unverifiable on the code alone.
  **An existing user notices:** a stored check whose `symbols` holds a dotted
  path is now refused as malformed; it never matched anything.
- **`constraints add` is fast on a large project, and its dry run says where.**
  Every `add` with a check rebuilt the whole project before running it (minutes
  on a project of 1,000 files); it now reads through the envelope cache, as
  `check` does, and with the parse failures `check` passes, so its verdict is
  `check`'s. A VIOLATED verdict now lists the offenders (up to 10). Found by
  bench h017.
- **The census no longer proposes `layer` rules.** It proposed "the files in X
  do not import one another" and "the files in X import only from Y (and the
  packages they use today)". Both carried today's imports as the allowed list,
  so each was a snapshot of the folder's dependencies, not a rule. Replayed
  over a year of two applications' history (bench h016), none of 8 such rules
  caught a mistake; 2 broke on new dependencies and stayed broken (one a
  deliberate move to another UI library, 63 files), 4 lost their folder, and 5
  more could not be checked on the commit they were read from. **An existing
  user notices:** `direction project census` stops proposing them. Rules
  already agreed stay in `.vibegraph/direction.json` and keep being checked,
  but the census no longer finds them, so they show as missing. The `layer`
  verb is unchanged: state a layer with the imports you decide.
- **A folder inside `.github/workflows` no longer stops `check`, the hooks and
  `export`.** GitHub's agentic workflows keep shared parts in a subfolder there.
  The envelope cache read every entry of `.github/workflows` as a file, so on
  such a project every cached load failed with `EISDIR`. Present since
  2026-10-22 (in 0.48.0 to 0.57.0). Found by bench h016 on pydantic-ai.

## 0.57.0 (2026-11-15)

- **A false pass in `callers-only`, fixed.** A call the linker could not
  resolve counted as a possible caller only when it was a bare statement
  (`billing.charge(…)`). In an assignment (`done = billing.charge(…)`) or a
  `return`, it was not counted, so a rule whose only offending call sat in one
  read **pass** where it should read unverifiable. Found building a bench task:
  a call through `importlib.import_module` broke a `callers-only` rule and the
  check passed. Such calls now count. The same list feeds `calls-through`, the
  three-valued call queries (`always-with`, `precedes`, `layer`) and `guards`,
  and each moves the safe way: a pass can become unverifiable, an absence
  unknown; nothing new reads violated, so nothing new blocks. An existing user
  may see some rules that passed read unverifiable, naming the call.
- **Every form that can hold a call, checked once.** The verdict contract
  guards how a verdict is formed, not which calls reach it, so the false pass
  above passed it. A table now puts a call in each of 76 expression forms
  (Python and TypeScript, linked and unlinked) and checks that the call
  collector counts it (`test:call-forms`). It found 8 more forms it did not:
  - `raise` and `throw` of a call;
  - the head of a chain (`b.charge(1).bit_length()`);
  - a call on a module-level variable, linked to that variable instead of a
    function (module level, a class body, a decorator);
  - a TypeScript spread argument (`f(...g())`), which had no IR node at all.

  All 8 are counted now. The first three move the same safe way as above. The
  spread argument is now an IR node like Python's starred one; no committed
  fixture held one, so no snapshot moved.

- **On Windows, the viewer's map now shows the links of shared code.** On a
  Windows project the viewer drew no data link for any process that reaches a
  store through a shared module, while the CLI's export of the same project
  drew them all. The viewer keys its files by absolute Windows paths
  (`C:\proj\bin\batch.ts`), and the TypeScript, bash, C++, Rust and SQL
  linkers split paths on `/`: no relative import resolved, no cross-file call
  was linked, and every thread stopped at its own entry file. These linkers
  now read the same project-relative keys the CLI gives them, and the results
  are mapped back. The Python linker was right and is unchanged. On Linux and
  macOS nothing changes.

  An existing user notices: on Windows, threads now walk into the files they
  call, so the threads, the map, the rules routed to a thread and the checks
  that read threads can all change, towards what the CLI already said. The
  first pass after the upgrade re-walks every thread.
- **A thin map says it is thin.** The map's "not drawn" line now counts the
  data operations it found but credited to no process (a store or SQL call in
  a file no drawn process's thread reaches). An operation that is not found
  at all is not counted.
- **One cache per Windows project.** The cache key hashed the project's path
  as given, so `C:\proj` and `c:\proj` (VS Code and Claude Code sometimes pass
  the lower-case drive letter) were two projects with two caches. A Windows
  path is now spelled one way before it is hashed: one separator, no trailing
  separator, an upper-case drive letter. The upper-case spelling keeps the key
  it always had, so its cache, hook record and lessons stay where they are;
  other spellings move onto it and start cold once. `\\wsl$\…` against
  `\\wsl.localhost\…` and the case of folder names are still two projects.
  Posix paths are unchanged.

- **The harvest as one read, behind a flag.** With `VG_HARVEST_WINDOW=1`,
  `constraints harvest` prints every candidate (not only those scoring 5 or
  more), comments first, grouped by file, each as its line and the first 60
  characters of its sentence, and stops before 30,000 characters (what Claude
  Code shows of one command), saying how many it left out. A bench
  measurement: the real rules a harvest can reach mostly score 2 to 4, so the
  old list (four lines a candidate from 5 up) put 3 of 23 in front of an
  agent on one repository; this shows 20 of 23 there, and 33 of 82 on three
  larger ones, where the list does not fit. Unset, the old list is printed.
  The rules and setup skills now say to read the harvest whole, never through
  `head` (an agent had read the first 90 lines).
- **The rule harvest reads three more places** (`constraints harvest`, the
  session-start count, `/vibegraph-rules`): every comment in the code that is
  not a file's header or a function's docstring (inside a function body, on a
  type, an option or a constant, a trailing comment), markdown under
  `.github/`, and commit messages (the newest 3,000 that touched the project's
  own files, merges left out). A commit candidate is cited `git:<sha>` and the
  line of its message, and `constraints add --cite git:<sha>:<line>` checks the
  quote against that message as it checks a file. On hono (430 files, 2,900
  commits) the harvest now reads 23 of the 37 rules its maintainers hold,
  where it read 6. Behaviour you will notice: many more candidates at a low
  score (452 at threshold 0, from 41; 44 at the default, from 15), and the
  harvest takes about a second longer on a long history.
- **Autonomous mode** (`vibegraph autonomous on|off|status|report`, off by
  default; the flag is `.vibegraph/autonomous.json`, plus a grant outside the
  project that names that file, so a file the agent writes itself is not the
  mode). `autonomous on|off` is refused inside a Claude Code session, read from
  the process tree rather than the command's environment, and the mode lifts
  steps only for a session started after it was turned on: a session cannot
  turn it on for itself. With it on, Claude may take the steps that decide what is stated (ratify rules, specs,
  architecture groups, the Brief, the plan scope, skills, node scopes, claims;
  agree stores, databases, roots, I/O effects, schedules; trust documents;
  `--anyway` on thin evidence) through the normal commands. Each decision is
  stamped as the agent's (`who: agent`, `via: autonomous`; a rule keeps
  `source: agent` and gains a `ratified` stamp), never a person's, and logged
  in `.vibegraph/autonomous-log.jsonl`; `autonomous report` lists everything
  the agent decided, for an optional review afterwards. An agent-ratified rule
  blocks like a person's. Still a person's with the mode on: turning the mode
  on or off, removing or waiving what is in force, taking out the hooks,
  skills or the pane, a GitHub grant, the run recorder, and the plan's own
  items. `autonomous off` hands every agent rule ratification back to a person
  (`--keep-ratified` keeps them). `/vibegraph-setup` and `/vibegraph-rules`
  run without stopping when the mode is on. **With the mode off nothing
  changes.** (bench h014)
- With the mode on, an agent in Claude Code that runs a token step (classify,
  software add, the groups, the Brief, rule drafting, claims, scopes, skills)
  starts no second Claude: the command prints the route its `--dry-run` and
  `--reply` already offered, so the agent answers the prompt itself through the
  same checks, and the evidence gate applies to that reply. Every message that
  told the agent a person decides a step the mode lifts now says the decision
  is the agent's (one function, `whoDecidesText`, held by
  `test:autonomous-words`), and `setup` keeps `you:` on the steps that stay a
  person's. A change to a rule in force stays a person's with the mode on, so a
  session cannot loosen the rule that blocked it.
- The mode's rule, said in its help, its `on` message, its report and the
  package README: **the agent may add and tighten what constrains it, never
  loosen it.** A waiver was already a person's (`constraints waive` is its only
  writer); an agent-ratified spec has its quotes checked as a person's would,
  and a model's edit sends a ratified spec back to draft, mode or not (both now
  pinned by `test:autonomous-words`). **Known limitation:** a wrong rule the
  agent ratifies during setup, where most are written, stays and can block it,
  with no way back until a person reads `autonomous report` and removes it.
  Fine for a measured run on a throwaway copy, a trap on a real project.
- **A large Python project no longer runs out of memory or takes an hour.** On
  a 911-file project with 8,101 threads (7,205 of them tests), `setup` and
  every other command that builds the envelope ran about 50 minutes and then
  ran out of memory in a 4 GB machine. Two causes, both fixed:
  - the thread extractor scanned a file's whole node list on every lookup
    (one function rebuilt a map of the file about 300,000 times in a
    100-seed batch). It now builds one index per file and gives the same
    answers: the output is byte-identical on 1,000 seeds of that project, and
    extracting all 8,101 threads takes 139 s instead of about 45 minutes;
  - the command line held the extractor's whole output (2 GB there) in one
    buffer while parsing every line beside it, a 3.4 GB peak. The output now
    goes to a temporary file read back in pieces, and repeated strings are
    stored once as they are parsed (0.48 bytes of memory per byte of JSON,
    from 1.32). `setup` there now finishes with a 1.9 GB peak from a cold
    cache and 2.3 GB from a warm one.

  Behaviour is unchanged: the same threads, the same envelope. The temporary
  file sits in the system's temporary folder while the extractor runs and is
  removed after.

## 0.56.0 (2026-11-10)

**Known issue in every release up to 0.55.1, fixed here:** with more than about
twenty stated rules, a hooked session could silently lose rules. The prompt
hook's rule block holds 6,000 characters and was filled in statement order;
every rule past that was cut, **recorded as sent**, never sent again in the
session, and listed under "sent" in `hook log`. On a 128-rule project the
rules scoped to the edited files were cut in 16 of 16 sessions. If you run
hooks on a project with many rules, upgrade; until then, `vibegraph hook log`
over-reports what was delivered.

From the bench (h008, h009, h011, h012):

- **A rule the budget cut is no longer recorded as sent.** It arrives with the
  next prompt that names its thread's code, or at the edit that touches its
  scope, and `hook log` prints routed, sent and cut apart ("rules CUT for
  length"). No flag: the old record was wrong.
- **The prompt's rule block is filled scope-first** (h012b). Rules anchored to
  the routed thread (by thread, file or tool) come before project-wide rules,
  each group in statement order, so the budget cuts the project-wide tail.
  **Behaviour change:** on a project with more rules than the block holds, a
  different set is sent on the first prompt (on the bench's 128-rule task, 13
  project-wide process rules out, the rules scoped to the edited package in).
  The pull tool lists rules in the same order. `VG_RULES_SCOPE_FIRST=0`
  restores statement order.
- **A rule session-start gave whole is not repeated at the prompt** (h012a),
  with one line saying how many; a rule it cut at 240 characters is still
  sent in full. `VG_PROMPT_DEDUP=0` restores the repeat. Measured on the
  bench's click, sqlite-utils and hono tasks: no judged rule leaves a payload,
  and the 15-rule tasks' prompt context is about 2,200 characters shorter.
  Not yet measured with a model: the first run on the 128-rule task is next.

- **A hooked session hears a rule scoped to the file it just edited.** The
  prompt hook finds rules through threads and session-start lists only the
  first few, so a rule scoped to files no thread walks (`docs/`, data, config)
  never reached the session. On the bench's D1 task, a docs rule was broken in
  15 of 16 hooks runs and 0 of 16 runs that read the rules as a README. The
  post-edit hook now adds such a rule's line when an edit (Write, Edit or a
  shell command) touches a file in its scope and nothing gave it before, once
  a session, never blocking. **Behaviour change:** a post-edit context can now
  carry rule lines, and a shell command that changed only a non-source file
  is no longer silent when a rule names that file. `VG_PUSH_SCOPE=0` restores
  the old behaviour.

- **A Python `src/` layout is an import root.** A project whose build backend
  installs `src/<pkg>` as `<pkg>` (hatch's `packages`, setuptools' `where` or
  `package-dir`, poetry's `from`, setup.cfg, or the backends' shared default
  when `src/` holds a package and is not one) had `import <pkg>` resolve to
  nothing from its tests, examples and scripts: on click, 0 of the test suite's
  calls linked into the package. **Behaviour change:** those calls now link, so
  threads walk the package (on click, 0 → 37 threads reach `core.py`), a
  ratified skill on such a thread goes stale, and a rule that counts callers
  sees the tests' calls (no verdict moved on the bench's trees).
- **`vibegraph pull rules` answers for a file no thread walks** with the rules
  whose scope names it (the session-start lines). It said "No stated rule
  anchors" for a rule scoped to that exact file. `VG_PULL_SCOPE=0` restores it.
- **A rejected packet's second attempt is restored.** A review is decided on
  the packet's status, then awaits the restore before the status flips; a
  second review in that gap (a double click, a card not yet redrawn) ran a
  second restore against a snapshot the first was dropping, and the packet's
  next rejection restored nothing: it read "failed" with its edit still on
  disk. One review per packet at a time; the second is refused and said.
  `test:e2e-agent-worker` had been red on main for this.

Found by making the test suite green, each from a test that was telling the
truth:

- **A command that prints itself again keeps `--root`.** Since 0.55.1 the
  re-read lines of `plan draft`, `plan scope draft` and `software add` lost the
  flag, so run from the same shell they read the wrong folder.
- **A script a call hands on is not a process it starts.**
  `execFile("bash", [orchestrator, "reports/weekly.sh"])` starts the
  orchestrator; the literal is its argument, and it no longer gets a process
  box of its own. **Behaviour change:** such a script stays in its scripts box
  on the map, so a stated name or group on the old box id no longer finds it.
- **A shell path keeps its command substitution as a hole.** A redirect to
  `"${ROOT}/$(basename "$S" .sh).json"` drew a zone named `$(basename "{S}`; it
  is the run-time pattern it always was, a possible writer and no box.
- **The theme button sits in the tools group**, and wraps with it.
- **A roadmap gate's check runs on two torch threads** unless
  `OMP_NUM_THREADS` is set. On a busy machine a toy CNN's five epochs took 13 s
  on eight threads and 1.5 s on two, against the check's 15 s limit. A check
  stopped at that limit now says so, not "check failed (exit null)".

From an audit of every path where a verb returns `pass`: some passed on the
absence of evidence, which is `unverifiable` resolving to `pass`.

- **`check` and the hooks build the project's facts once, not once per thread.**
  On a repository with many threads and a check that routes to them, the cost
  was threads times project, in time and in memory: 7,275 s and 8.61 GiB against
  71 s and 0.55 GiB on one, and a session-start hook could abort at Node's
  default heap. The verdicts and reports are the same.
- **A pass over a file VibeGraph could not read is unverifiable.** Every verb
  that reads the code took a file that failed to parse, or parsed only partly,
  as one with nothing in it: "only `net.py` imports requests" passed while a
  file that would not parse imported it too. Now such a pass reads
  `unverifiable`, naming the files, wherever the rule could be about them: for
  a rule over the whole project, an unread file in a language the rule's names
  occur in (a file that failed outright counts for every rule); for a rule
  read per thread or per stated file, an unread file among those. A violation
  found in what was read stands. Rules that read records, declarations, a
  change set or a command are not affected. **Behaviour change:** on a project
  with parse failures, `check` exits 2 for rules that used to pass, and the
  hooks report them as unverifiable (they never block on that). The GUI's
  Rules panel sees the partly read files and not yet the outright failures.
  **On every path:** the read sits in the verbs' own dispatch (the stated-rule
  verbs, the stack policies, the quality verbs on their thread or stated
  files), so the work-run pre-checks, the in-band check after an MCP edit and
  `plan check` have it too; a first cut had it in the rule evaluator alone,
  which only `check`, the hooks, the Rules panel and rule drafts go through. In
  a work run, a gating verb's pass that becomes `unverifiable` this way goes to
  the reviewer.
- **Six named passes on missing evidence are unverifiable.** `generated-by`
  passed with no change set (so "regenerated when its inputs change" was never
  checked), with zero writes seen, and while skipping writes whose path the
  code does not spell; it now passes only with a change set and no unspelled
  write outside the generator. `command` with `when` said "not run" and
  passed; it is now `unverifiable`. `env-declared` ignored reads whose name is
  computed at run time; with one in scope it is `unverifiable`. `role-only`
  passed when no tool was known to have the role while some tool's role was
  unknown; now `unverifiable`. **Behaviour change:** these rules read
  `unverifiable` where they read `pass`.
- **`precedes` no longer passes over writes it could not decide.** A write
  under the glob that no known caller reaches, or a write whose path the code
  does not spell (and so could be under the glob), makes it `unverifiable`;
  before, it passed if any write was decided.
- **The three original verbs block only by a calibration record.**
  `callers-only`, `import-only` and `calls-through` blocked edits with no
  calibration at all. They were calibrated on three outside repositories chosen
  before any code was read (reviews/calibration-live/): `import-only` and
  `callers-only` showed no false positive (29 and 30 known-good instances).
  `calls-through` read 3 of 24 true rules as violated and was demoted; its
  predicate was then fixed (below: a violation needs the call known absent) and
  calibrated again on a fresh set of three repositories, also chosen before any
  code was read, where it read none of 23 true rules as violated (11 of 12 known
  violations caught). All three block, now each on its record. A verb whose
  record reads DEMOTE is said as advice in the hooks, inside the same rule's
  entry when another check of that rule blocks.
- **Every pass says what it did not follow.** The quality verbs' pass could not
  be built without naming what it skipped; the stated-rule verbs (twelve
  modules) each declared their own result type with no such slot, so a pass
  could say nothing about it. They now share one contract
  (`src/server/check_result.ts`): a pass names what it did not follow, a
  violation names its offenders and what decided them, and a violation with no
  offender is `unverifiable`. No verdict moved. **Behaviour change:** `check`
  prints a "not followed:" line under every pass, and `check --json` fills
  `notFollowed` for every verb.
- **A violation needs the call known absent, not just unlinked.** Four verbs
  read "the linker did not resolve it" as "it does not call it":
  `calls-through` (a caller's call to the guard), `always-with` and `precedes`
  (a call before or on every path), and `layer` (an import the resolver found
  no file for). One query now answers yes, no or not known
  (`src/server/call_query.ts`; for imports, an edge marked `unresolved` when it
  is spelled as the project's own): an unlinked call whose name could be the
  one asked about is not known, and for `always-with` and `precedes`, whose
  claims are about what runs, so is a call into a function that calls it. The
  three `calls-through` false positives of the calibration (a guard called
  inside a keyword argument, through a package re-export, through a namespace
  import) now read `unverifiable`. **Behaviour change:** a rule that read
  `violated` only through such a call reads `unverifiable` (`check` exits 2,
  not 1; no hook blocks on it, and a work run hands a gating verb's
  `unverifiable` to the reviewer instead of rejecting). On the calibration set no other verdict moved
  and no known violation was lost; on the `precedes` fixture both known
  violations now read `unverifiable`, because `main` calls a function that
  archives before them (the verb never ties the call to the written path).

## 0.55.1 (2026-11-04): configuration through aliases, a second pm2 file, hook commands that run from the session

Two faults found installing 0.55.0, and three gaps from a field review of
0.54.0 on a multi-service web platform deployed with pm2.

- **Configuration read through an alias or a helper is read, and a computed
  read is said.** `const env = process.env; env.FOO`, `const { env } =
  process` and a helper such as `need("FOO")` (a function that indexes the
  environment by its parameter) were invisible, and silently: the
  configuration surface, each contract's **Configured by** line and
  `coverage` showed nothing for them. An alias counts where the innermost
  scope binding its name is the alias's own and never reassigns it; a
  helper's literal argument is the read, at the call (`via: "alias"` or
  `"helper"` on the IR's `envReads`). A read whose name is computed at run
  time (`process.env[key]`, `os.environ[name]`) is now a root `envComputed`
  line, and every surface counts it: "and 2 reads whose name is computed at
  run time (not resolved)". Python reads the same three forms. Not followed:
  a helper another module defines, and an alias passed in as an argument.
- **A second pm2 file is read.** Only `ecosystem.config.js` was a pm2 file:
  `ecosystem.<name>.config.js` (several apps, one file each) was not admitted
  as source, not read as a deployment manifest and not read for environment,
  so its apps, its `cron_restart` schedule and its variables were missing from
  the architecture. One name rule now serves every reader. And what a command
  starts is evidence: a file `pm2 start` / `startOrReload` / `reload`,
  `pm2-runtime`, `node`, `nodemon`, `forever start`, `tsx` or `ts-node` is
  handed, in a workflow, a shell script, `package.json`, a Procfile or a
  Dockerfile, is admitted ("started by deploy.yml:15 (`pm2 start …`)"),
  resolved from the command's folder, then the root, then by a path tail
  exactly one project file has (a deploy `cd`s into the deployed copy first).
  A file pm2 is handed that declares `apps` is a pm2 process file under any
  name (`process.json`): read for its apps, its schedule, its environment and
  the scripts its apps run. Two readers were also narrower than pm2: a JSON
  process file's quoted keys (`"name": …`) gave no apps, and an inline `env:
  { PORT: "3000" }` declared nothing.
- **The commands a hook prints run from the session's shell.** A hook spells
  every id and path from the project's root; in a session whose shell sat in
  the folder above, `brief` read that folder, where each id has one more
  leading folder, and refused the id the hook had just printed, while its
  "Did you mean" listed threads that shared the function's name rather than
  the one that shared its path. Now `--root <dir>` on any command runs it as
  if from `<dir>`, and when the session's working directory is not the
  project's root, every command a hook prints carries `--root <the root, from
  there>` (nothing changes where they agree). `brief` also reads an id spelled
  from another folder when it names exactly one thread, and says so; when
  several do, it lists them first, then the same file's other threads, then
  name matches.
- **`schedule snapshot` no longer proposes the system's own cron jobs.** It
  reads the machine's crontab and `/etc/cron.d`, and on a laptop the latter
  holds the operating system's jobs (filesystem checks), which it proposed as
  schedules that run no project file. A cron job is now proposed only when it
  runs a project file, or works in the project: its `cd`, its script, its log
  or a PYTHONPATH folder under the project's root or under the deployed copy
  the matched jobs show. The rest are left out, and the snapshot counts them.
- **`/vibegraph-gaps` said the snapshot needs `host` to have run first.** It
  reads cron itself; the skill (1.0.1) and the CLI guide now say so, and how
  to pass a saved crontab from another machine (`--from`).

## 0.55.0 (2026-11-03): architecture declared at run time, on the host and in prose

From a field review of 0.54.0 on a Python research platform. Its architecture
is declared at run time (`sys.path` edits), on the host (cron) and in prose
(documents), and VibeGraph described its code well and the system poorly.

**No skipped tree is walked to the end for a number.** `setup` never finished
on a project with a git-ignored data folder of millions of files: the folder
was walked in full only so the ledger could say how many files it held.
Counting is now budgeted (a cap per folder, one deadline for the walk), and a
count that ran out reads "at least 20,000 files, counting stopped". Ported
from Ben's session on the reviewing machine.

**Documents are chosen on evidence.** The document list now honours the same
ignore rules as the source walk (generated reports under `logs/` had taken 29
of its 80 places), and it ranks before it cuts: the root's own documents, the
names a project states itself in, documentation folders, then the shallower
and the more recent.

**One answer to "which module does this Python import mean".**
- The linker reads `sys.path` edits wherever they are (inside `if`, `try` or a
  function) and in every spelling the review met: `.parents[k]`, a name with
  steps (`HERE.parent / "x"`), `os.path.join`, a list (`sys.path[:0] = [...]`),
  a loop over paths, and a constant another module defines (`CM.REPO`).
- When two roots answer a name, the one that holds the importing file decides.
- The answer is stamped on the import node, a script's sibling included, and
  every reader takes it: the import graph (the census and the `layer` verb),
  the stack index, the injection index, receiver typing and the run floor's
  import-time closure.
- The census no longer proposes "the files in X/ do not import one another"
  for folders that import each other through `sys.path`.
- A module only a folder outside the repository can answer is now origin
  **out-of-tree** (with that folder), not a third-party package; `classify`
  leaves it alone.
- `import pandas as pd, json as js` no longer names a module "pandas as pd"
  (the classify dossier, the framework read of a server file, a renamed
  `subprocess` import, a rule's import line).
- Behaviour change: an IR's Python import nodes may carry `resolvedModules`
  for a sibling and a new `outOfTree` stamp; snapshots with sibling imports
  move.

**Roots the code does not show, and a place to say them.**
- The configuration's roots count: pytest's `pythonpath` (pyproject.toml,
  pytest.ini, setup.cfg, tox.ini), a `.pth` file, and `PYTHONPATH=` where a
  command is launched (a shell script, package.json, a Procfile, a pm2 file, a
  workflow). Each is cited where it is said.
- `.vibegraph/import-roots.json` holds roots a person states: a project folder,
  or a folder outside the project with the modules that live there. It is the
  first of three registries sharing one entry shape (what, cite, who, status,
  why), with the cited lines hashed so an edit marks an entry STALE.
- `vibegraph import-roots` (zero tokens) lists the roots by source and the
  edits the code computes at run time; `gaps` lists imports no project module
  answers, by the folder that would; `propose` writes a root where exactly one
  folder answers. A proposal reaches nothing until a person agrees it (the
  inbox, or `import-roots agree`, refused under Claude Code).

**Evidence before tokens.**
- `architecture --propose` and `brief codebase` count what the model will be
  given first. With no trusted document, no data zone and under 3 deployment
  facts they stop (exit 4), say so, and name the zero-token step that supplies
  each. `--anyway` drafts regardless, and is a person's call. `setup` shows the
  same on its groups step.
- `sources trust --tracked` trusts, in one step, every document VibeGraph reads
  that git carries, and leaves the uncommitted ones (generated reports) as they
  were.
- The groups proposal no longer drops true citations it printed but never made
  citable (the services' evidence, the run sites of programs, entry points),
  and reads `./x:3`, a range `x:3-9` or a bare file name that only one shown
  citation ends with as the shown one. A citation it was not shown is still
  dropped.

**Python data reads and writes are data zones.**
- An I/O catalogue, kept as data (`scripts/io_effects.json`, `io-effects
  list`): the file reads and writes of pandas, pyarrow, polars, numpy, gzip,
  h5py, zarr, joblib and torch, with the argument that names the file. The
  parser stamps them, through the file's import aliases (`pd.read_parquet` is
  `pandas.read_parquet`); a call without that argument (`df.to_csv()`, which
  returns text) is left alone.
- **Behaviour change: the run floor is stricter.** A run that reads or writes
  through these calls now asks first, as one through `open()` always did, and
  a consent given before this version for such a run no longer matches.
- `X / "a"` is read as a path whatever `X` is (a `/` with a string only joins
  paths), and a module's Path constant says where it points (`pathValue`), so
  `DATA / "bars"` in one file is followed to `ROOT / ".data"` in the module
  that defines it.
- The zones read every Python read and write the parser stamps with a path,
  anchored where the path is defined, not only `open(…, "w")` under a root
  named like a cache. A check or a listing (`exists`, `glob`) is not a read.
- `.vibegraph/io-effects.json`, the second registry: a project's own reader or
  writer (`write_manifest(path, rows)`), or a library call the catalogue does
  not know. `io-effects gaps` lists the calls that look like reads or writes
  that nothing covers, and the functions that write or read the file a
  parameter names; `propose` writes an entry for each such function, which
  counts once a person agrees it.
- Fixed on the way: a path's leading dot was dropped (`.data` read as `data`),
  and the data map read a loop variable named `path` as Node's `path` module.

**What runs on a schedule is a process.**
- `vibegraph host` reads cron too (`crontab -l`, /etc/cron.d, or a saved
  `crontab.txt` and `cron.d/` with `--from`), each line taken apart: when it
  runs, `cd`, `flock`, `env` (names only), `nice`, the interpreter, the script
  or `-m` module, and where its output goes. A value is never kept, except
  PYTHONPATH's folders; the crontab's text itself is never stored.
- The schedules a project's own files declare are read as deployment facts:
  pm2's `cron_restart`, a Kubernetes CronJob, a systemd timer, a workflow's
  `on.schedule` cron.
- `.vibegraph/schedule.json`, the third registry, meant to be committed: `vibegraph
  schedule snapshot` proposes every schedule with the project file it runs (a
  deployed copy's path is matched by its tail); a person agrees each.
- An agreed schedule makes its file a process on the map (runtime
  `scheduled`, the schedule in its label), its log redirect a zone write, and
  a deployment fact; a group rule can hold every scheduled process
  (`scheduled: true`).

**Exposure, read the way Python serves.**
- The parser keeps a chained call's first call with its own arguments
  (`chainHead`, field-additive), so `HTTPServer((h, p), H).serve_forever()` is
  a server with its bind, and a returned `requests.get(url).json()` keeps its
  URL for the system tier.
- A bind host is read through a command-line option's default
  (`args.host` with `add_argument("--host", default="127.0.0.1")`), a
  parameter's default and a click option's.
- A guard that works by refusal (`if host not in LOOPBACK: sys.exit(…)` before
  the listen) makes the server loopback: it is no longer flagged.
- A server a command line starts is a server: `python -m http.server`,
  uvicorn, gunicorn, `flask run`, streamlit and jupyter, each with its
  documented default bind and the flags that change it, wherever the project
  launches commands (shell scripts, a Procfile, pm2, agreed schedules).
- A saved host observation's listener on every interface, at a port nothing
  in the project listens on, is a review finding: a daemon outside the
  repository that still decides who can reach the machine.

**The census proposes only what the code supports, and a funnel is read per call.**
- A "comes after a call to X" rule needs X to feed the write: its result is
  bound to a name the write's path or payload uses, or it takes a name or
  record the path names. Calls that only happen to run first (and calls on a
  receiver nothing resolves, `xs[0].all()`) are no longer offered.
- A call on the function's own data inside a funnel file (a parameter, a loop
  variable, a literal, a builtin's result, a lookup in a local dict) is no
  longer said to leave the project "inside a funnel wrapping …"; it is counted
  as unattributed. `self.…` calls and calls on a name bound from another call
  (the funnel's reply) still read as the funnel.
- **Two new stack roles**, `ml` (scikit-learn, lightgbm, xgboost, catboost,
  pysr, mapie, skfolio) and `scientific` (scipy, statsmodels, arch, sympy).
  Neither derives an effect, and neither makes a funnel: a module that fits a
  regressor is not the path to a boundary. scikit-learn and scipy were `data`
  before, so a project module that only imported them is no longer reported
  as a funnel wrapping them. The run floor treats both roles as in-process, as
  it treated `data`; a model saved to disk is still a write it asks about.
- A `not-in-loop` check may now name any role the grammar's schema lists
  (`model-api`, `platform`, `device` and `utility` were refused as malformed).

**A recorded run sees what Python opens.**
- `trace run -- <command>` now loads a Python recorder too: a `sitecustomize`
  first on `PYTHONPATH`, using `sys.addaudithook`. Each file the program opens,
  removes or renames inside the project is matched, in the process, against
  the file families the static reading placed. Only the zone is written, with
  the read or write and the project line that made the call. A path no family
  holds is written as its folder (two levels at most, digits collapsed) and
  extension, never a file name. One line per distinct operation.
- `trace status` folds Python runs onto the map's zone boxes as it does Node
  runs, and lists the file families the runs touched that the code does not
  show, with the line that touched them: the static reading's gaps, by run.
- Off unless a person enabled tracing for the project, exactly as for Node; a
  project's own `sitecustomize` still runs. Python processes load it only
  under `trace run`, not in every process Claude Code starts.

**`/vibegraph-gaps`, a task skill** (installed by `init --skill`). It runs the
three zero-token gap reports (`import-roots gaps`, `io-effects gaps`,
`schedule snapshot --dry-run`), has Claude read the lines they point at, and
proposes import roots, I/O helpers and schedules citing those lines. Agreeing
stays a person's step.

## 0.54.0 (2026-11-03): a plan question answered in a box, and one look for loading or changing

**A plan question is answered where it is asked.** The Plan panel's question
card had a tick button ("Close — answered") that opened a one-line note.

- Each open question now has an answer box under it that grows as you type.
- "Submit answer" (or Enter) closes the question with your answer kept as its
  note.
- "Not needed" drops it, with whatever you typed kept as the reason.
- Both stay reversible under "Closed and dropped", so neither asks twice.
- An answer is still one line of at most 300 characters (the plan file's
  limit, which older versions also enforce). A counter shows near the limit.

**One look for "this is loading or changing".** A button or chip whose click
started work now breathes until the work is done, and the node it is about
breathes a muted ring round its card. Both show only after 150 ms, so a quick
answer never flickers; with reduced motion they are marked without moving.

- Where: the thread tooltip's Scope, Observe, Run to here, Save and draft
  buttons; the remit and nest badges; the rank levels; the map card's plan
  chip and the inspector's Scope / Ratify / Reject; the file view's pin, hide,
  Open file and Insert into code.
- One module, `controls/pending.ts`, used by all of them.
- The chips that re-lay the graph (remit, nest, rank, plan chip) used to do
  the work in the render after the click, so the screen froze with nothing
  shown. Now the pending state paints first, then the work runs.
- Fixed on the way:
  - a lost reply (a reconnect) left a button waiting for ever; it now clears;
  - the tooltip's run, draft and save states now clear when it moves to
    another node;
  - asking for an example file for a node that cannot run never answered,
    and now says why.

## 0.53.0 (2026-11-03): which database a table lives in, and groups held by rule

A field review of 0.52 on a real project checked whether the broker landed
and what was still missing. Its corrections were checked against a copy of
the project first; two of its claims were wrong (below).

**Which database a table lives in.** Where the code chooses a database at run
time (a pool picking one of several environment variables), a table read
through it was said to go "to an unnamed database, A_URL, B_URL, C_URL", and
nothing a person could agree said which.

- `.vibegraph/databases.json` names how the code reaches each database (its
  environment variables, the literal names it spells) and what it holds
  (schemas, tables).
- `vibegraph-knowledge databases propose` reads the selectors off the code
  (zero tokens).
- `databases edit <id> --schemas … --tables …` says what each holds: a
  person's lands agreed, a model's proposed.
- `databases agree|reject` and the inbox are a person's steps.
- Every SQL operation is bound once, before any lens reads it. The data
  zones, the browser-write finding, the schema per database and the Data lens
  say "in <id> (agreed binding)".
- Two sides bound to agreed databases are the same or different outright, so
  the "unless a deploy points those variables at one database" hedge drops.
- A binding never overrides the code: where the code sends a table somewhere
  its agreed database is not, that is a finding, and the code's store stands.

**Groups held by rule.** `architecture --regroup` formed each group on a fact
(the identity a process runs as and its port, else its package), then stored
the box ids; drift said "9 of 9 stated groups hold their boxes by id only".

- A group now keeps its fact as its `match` rule (new rule fields `runsAs`
  and `port`; an identity rule outranks a folder rule), so a box renamed or
  added later joins it.
- Re-run over groups that already are these rules, it proposes nothing.
- To move existing groups over: `architecture --regroup --force`, then a
  person ratifies.

**`import-only` takes `symbols`.** Only files importing one of these names
from the tool are held to the list. A file binding the whole module (a
namespace, a default, `const m = require(…)`) may use any of them, so it
reads unverifiable for that file, never a pass. `constraints kinds` now shows
every optional field of `import-only`: `runsIn` had shipped in 0.48 and the
review asked for it, because no shape showed it.

**A broker lists every client of its platform.** Clients that hand no command
are listed too. Each shows its wire, the command sites it carried, and where
the files importing it run. The count says its confidence: "2 commands at 35
of 50 sites".

**Smaller.**

- `stores propose` reads a `.pem` by its armor lines only. A certificate is
  public material, not a secret: the review's "tracked secret" held a
  certificate and no key.
- `check` and the session-start hook say first when git does not carry
  `.vibegraph/`.

Measured on a copy of the reviewed project (counts only; anything a person
would agree was computed in memory, nothing written):

- `databases propose` read five databases off the code. With the review's own
  example binding, 280 of 503 SQL operations are in an agreed database, and
  the lines saying "an unnamed database" go from 15 to 8.
- The regroup gives the same 9 groups, all held by a rule, with 18 of 18
  processes grouped; "by id only" goes from 9 to 0.
- The review's sign-in rule restated with its two guarded names passes;
  without `symbols` the same rule names 4 offenders.

What the review got wrong, said so it is not built twice:

- `import-only` already had `runsIn`.
- The "tracked secret" is a certificate.
- `check` on the project's tree reads 8 of 8 rules passing, not 2 violated.

What an existing user will notice:

- The broker's sublabel and its `carriers` (new fields) changed.
- The IR's JS `import_from` for a plain-identifier `require` / `import()` of a
  package gains `whole: true`.
- `import-only` moved to `import_only.ts`.

Not built, with reasons:

- Joining the services' hosts to the broker: only a name ties them.
- A daemon-config reader: such files hold keys.
- Ordered permit/deny rows for `broker-allows`: they live in the daemon's
  database, not the repo. A stated, ordered list with a shadowed-row check is
  possible if someone transcribes them.

## 0.52.0 (2026-11-02): the service a command passes through, as a box on the map

0.50.0 and 0.51.0 were not released on their own: this release also carries
their entries below (SQL as the sixth language; Python layouts, file effects
by type, the data mapped). From 0.49.0, read all three.

A field review on a real project: the platform a client hands a command to was
"a string on an edge, not a node". Now a command hop carried by a `platform`
client passes through a **broker** box, one per npm scope:

- each caller's edge in names its client and wire, so a web client and a
  gRPC client of one service read apart;
- the edges out carry the names the target runs as;
- selected, the box lists its clients, the command names the code hands it,
  the sites whose name it cannot read, and the stated rules about it with their
  verdicts.

It is derived by the client's role, never by a name table.

A new rule kind says what a broker may be handed:
`{"rule":"broker-allows","broker":"@acme","commands":["tool-public","tool-metered"]}`.

- It is **violated** by a call site that hands it another name, reported by
  file and line. Allowing `bash` would allow everything.
- It is **unverifiable, never passed**, when a site's name is not seen.
- It is advice until calibrated.

**Package loads.** `const { Client } = await import("pkg")` is now an import
of `pkg` (it was read as a plain assignment, so the stack never saw the
package). A destructured `require` binds the names it lists (it bound the
pattern's text).

Measured on the reviewed project (read-only):

- one broker, 164 hops in from three caller boxes;
- the gRPC client the review found missing now appears;
- the dispatcher's two tier names are read; 44 sites, whose helpers build the
  command, are counted as unread.

The first cut read a hop's script path as the command. It listed 35 scripts
and a rule read 43 false violations; the name is now read only where the
client's own call shows it.

**Where a helper builds the command.** Zero tokens: from a site the name is not
shown at, the reading follows the call into the project helper that builds the
command and reads each thing it can return, with the `if` it sits under and
the environment variable that decides it. The box and the inspector list the
helpers and their branches.

Which branch runs where the code is deployed is not in the code, so Claude
reads it and a person agrees:

- `vibegraph-knowledge brokers --unread` lists the helpers and sites left;
- the task skill `/vibegraph-brokers` (installed by `init --skill`) has Claude
  read each one and propose a reading: `claim propose --verb hands`, naming
  the command, or `none`, a condition, and `--ships` when a cited line says
  that condition holds where it runs;
- a person agrees in the inbox or with `claim agree`. An edit to a cited line
  makes the reading stale.

`broker-allows` then uses agreed readings. A name only possible under a
condition no reading settles is said with that condition and keeps the rule
unverifiable; it is never a violation.

On the reviewed project (a copy): 29 of the 44 sites go through one helper with
two branches, and the skill proposed 22 readings. With every reading agreed on
a throwaway copy, one site was left: a benchmark that can hand `bash` when a
variable is unset.

What an existing user will notice:

- On the map, the single `… · command` edge from a caller to a script becomes
  two edges, through the broker's box. Its id changes, and so does any link or
  citation to it.
- `claims.json` can now hold `hands` readings beside zone claims.
- No new runtime dependency.

Not read: the service's own allow-list, its identity and its host, which are
not in the code. A helper is followed one level, and only when what it returns
looks like a command. Queues, job queues and serverless invoke are not brokers
yet.

## 0.51.0 (released in 0.52.0, 2026-11-02): SQL, the sixth language, and SQL dissected wherever the code holds it

Before this, `.sql` files were not read at all, and SQL in code was read by a
regex: table names and read or write, nothing more. Now one SQL reader, built
on a tree-sitter grammar, serves `.sql` files and the SQL text inside
Python, TypeScript, bash, C++ and Rust. Every statement becomes facts on its
IR node: the verb, the tables written and read with their columns, joins,
filters, placeholders by style, and each value the code splices in at run
time.

Measured on two outside projects (a public SQLite-backed TypeScript project of
787 files, and a private Postgres and SQLite project of 1,132 files in
TypeScript, Python and bash), the regex reader against this release:

| | public | private |
|---|---|---|
| nodes whose SQL is dissected | 549 | 414 |
| statements: parsed whole / in part / from the text only | 582 / 12 / 1 | 379 / 35 / 0 |
| table operations that carry their columns | 577 of 790 | 444 of 586 |
| SQL tables the zones find (regex → reader) | 28 → 27 | 77 → 84 |
| of the regex's tables no longer found, real tables | 0 (`x`, read from a hole) | 0 (a CTE, two names cut at 80 characters) |
| schema tables / views from the project's DDL | 17 / 1 | 30 / 1 |
| schema findings | 0 | 0 |

The first cut raised 14 and 48 schema findings on these two projects. Each
was read against its source and each was false; the rules under "The schema"
below are what removed them.

### `.sql` files: read, threaded when run, editable

- A file's statements are IR nodes in order; `CREATE FUNCTION` is a function,
  with a `LANGUAGE sql` body's statements inside it. A trigger's function is a
  reference, since it runs later. `\i` is an import. A file over 2 MB is
  listed, not parsed.
- A `.sql` file becomes a thread only when something runs it: `psql -f`,
  `sqlite3 db < file.sql`, a call that runs SQL handed the file, or `\i`. A
  migration script hops into each migration it applies. A file that is only
  opened or named is read, not run.
- SQL finds a function by name, so calls link across `.sql` files. A later
  `CREATE OR REPLACE` with the same arguments replaces the earlier one; two
  argument lists are overloads and stay unlinked.
- Editing goes through the same confinement check as every language, with
  no formatter. A file the grammar reads only in part stays editable: an
  edit is refused only when it adds parse errors.
- Not run, not traced.

### SQL in the host languages

Each frontend keeps the SQL a call is handed whole, where the TypeScript, C++
and Rust IRs used to cut an argument at 80 characters: a literal, an
f-string, `%` and `.format`, a template, a `sql` tag (its holes are bound
parameters), concatenation, SQLAlchemy's `text()`, psycopg's `sql.SQL()`, a
here-document or `-c` handed to `psql`, sqlx's `query!`, raw string literals.
A string is SQL only when the grammar reads its first statement and its
errors cover under a tenth of it, so "Update failed" and "Select a file" stay
prose. A hole the code fills with SQL of its own (`${whereClause}`, an `ASC`
or `DESC`) is read as absent when that is what lets the statement parse, and
is still reported, as a `clause`; a row count (`LIMIT ${n}`) and a Python
`{n}` filled by `.format()` later are read too.

### What reads the facts

- `data-zones`: tables come with the columns each statement reads or writes.
  A `.sql` file's own statements are listed as migrations, never as a table's
  writers. Verbs are the reader's (`create table`, not `create`).
- `dataflow`: a SQL sink is checked at its holes, the whole text, so a splice
  past the 80th character of a template is now found.
- A call handed SQL does what its statements do: `pool.query("INSERT …")` is
  a write, though `query` reads.
- The thread contract's boundary line ends with the SQL: `— SQL: delete
  sessions · read sessions (user_id) · interpolated: user_id (value)`.
- The tooltip on a database call shows the statement's tables, columns,
  joins, filters and placeholders, each spliced value in the warning colour,
  then the SQL whole.

### The schema, and the tables on the Data lens

The project's DDL becomes a schema: each folder of `.sql` files applied in
file-name order (ALTER adds, drops and renames columns; DROP removes; undo
migrations left out), then CREATE TABLE text in code. A schema is per
database: a CREATE goes where the call that runs it goes (store identity,
through a constant run elsewhere too), so two databases that each define
`accounts` keep two tables. `data-zones` prints it as a `## SQL schema`
section. The Data lens draws a box per table, one per database where a name
repeats, with its columns, keys, the functions and threads that read and
write each column, and each foreign key as a reference.

Two new findings, at `review`: a table the code uses that no DDL defines,
and a column its table lacks. They fire only where they can be right: the
query goes to a database the project's DDL defines (the same store, or, where
neither names one, the same package), the table is in a schema that DDL
names, and no ORM writes the migrations (alembic, Django, Prisma, knex). A
test file's scratch tables, the database's own catalogue, row columns such as
`rowid`, a default prefix (`main.`, `public.`) and FTS5's command form are
never findings.

### What an existing user will notice

- `.sql` files appear in the file tree, the code view and coverage, no longer
  "not analysed".
- A database call that had no effect and is handed SQL the reader accepted
  now carries `effectKind: "db"`, so run-to-here asks before running it.
  The run floor only gets stricter.
- A SQL query of 80 characters or more no longer loses its last word when it
  ends in a table name.
- Clicking a thread seeded on a whole file (a script, a `.sql` file) opens
  the file in the editor. It used to open an empty one.
- The package carries one more grammar, 2.4 MB of WASM, built by
  `scripts/gen_sql_grammar.mjs` from the pinned, checksummed tarball. There
  is no new runtime dependency.

Not read, said in the limits: ORM query APIs (SQLAlchemy `select()`, Django,
knex chains, Prisma models), `search_path` and what a view's columns are, and
queries assembled at run time.

## 0.50.0 (released in 0.52.0, 2026-11-02): Python layouts, file effects by type, rules that check what they say, the data mapped and joined to the code

A field review of 0.49 on a second project: Python, a package split into
modules behind compatibility shims, commands that put `src/` on `sys.path`
themselves, a generator writing `dist/`, and an architecture that is mostly its
records (JSON collections with a schema each, linked by `{type, slug}`). The
review's headline case was that generator reading "no effectful external
calls". It now lists its file writes.

Measured on a copy of the reviewed project, 0.49.0 against this release:

| | 0.49.0 | 0.50.0 |
|---|---|---|
| calls into the main package left "project code, unlinked" (threads) | 109 | 3 |
| the same through its shim | 201 | 6 |
| contracts naming a file effect | 157 | 437 |
| contracts with a file write left untraceable | 178 | 55 |
| of those, saying the thread had no effect | 57 | 8 |
| public API entry points | 385 | 231 |
| rule candidates harvested (prose files read) | 424 (60) | 329 (25) |
| contract lines tagging a URL-parsing call http | 463 | 0 |
| loops said to make a round trip each (the page alone) | 653 (71) | 540 (1) |
| the page's Web Worker script | not read | read, two entries, a hop |
| registries listed / vocabularies found | 0 / 0 | 10 / 15 |
| file reads and writes placed on a record collection | none | 184 |
| key accesses on parsed JSON joined to a collection | none | 81 of 446 |

### File effects decided by the receiver's type

A Python name is a `Path` when every binding in its scope says so: a `Path(…)`
value, `/` or `.parent` on one, a function annotated `-> Path` or whose every
return is one, a parameter annotated `Path` (or passed one at every call in the
file), `self.<attr>` when every assignment in the class says so, a `for` over
`.glob()`, `.rglob()` or `.iterdir()`, and `.parents[N]`. A method on it is a
file effect with its operation (read, write, delete) and, where the code spells
it, the path it reaches (`<file>/../../dist/{name}.json`). A receiver no name
spells (`(root / "x").mkdir()`) is read too. TypeScript and bash file effects
carry their operation as well, and a contract's Touches lines say it
(`[fs write]`).

### Python imports through shims and sys.path roots

- A name a module binds by import is resolved to its definition, to a fixed
  point, through star imports and `globals().update(vars(m))`, inside a
  module-level `for m in (a, b)` too.
- A file's own `sys.path` edits, then every file's, decide where a package's
  absolute imports resolve. The answer is stamped on the import, so the stack
  index no longer calls the project's package a third-party tool.
- `pkg.Fetcher(s).fetch(u)` links to the class's own method.
- A value another project file defines (`DATE_RE = re.compile(…)`, a dict
  literal) is read with that file's imports: as weak as a local binding, never
  an effect.
- A Python package's console scripts (`[project.scripts]`, Poetry, setup.cfg,
  setup.py) are command-line entry points.

### Rules that check what they say

- **Drafting.** A check whose subject the rule's text, reason or quote never
  names is dropped and the rule kept as prose. A check violated on arrival by
  more than three sites, or outside the rule's own files, is proposed on the
  rule for a person to accept, not stored with it. The draft prompt offers
  every check kind with when to use it (`constraints kinds` prints the same
  table).
- **Unreviewed rules advise.** A rule only an agent stated is checked and
  reported everywhere, but it no longer blocks: not in `check`'s exit code, not
  in the hooks, not in the work-run pre-checks, until a person ratifies it.

### New check kinds

- `precedes {before, writes}`: every write under a glob comes after a call to
  `before` (archive before edit).
- `command {run, when?}`: a project's own validator is the verdict. It runs
  only at the stop hook or with `check --commands`, only when a file it names
  changed, and only for a rule a person stated or ratified.
- `role-only {role, files}`: only these files use any tool of a role ("every
  HTTP request goes through net.py").
- `env-declared {in}`: every environment variable the code reads is declared in
  these files (names only; `.env` is never read).
- `append-only {files}` and `generated-by {outputs, by, inputs?}`, on the
  working tree's changes.
- `layer` gains `siblings: false` and `allowTests`; `import-only` gains
  `scope: "function"`.

The new kinds are advice until calibrated, except `command`, whose failure
blocks the stop hook once a person ratified its rule.

### Data stores a person ratifies; hooks on files that are not source

`stores propose` reads, for zero tokens, where the code writes and reads,
`.gitignore`, folders with a JSON Schema and CI comparing generated output, and
proposes stores in `.vibegraph/stores.json` (records, generated, append-only,
secret, cache, archive). A person agrees or rejects each (`stores agree`, or the
inbox). The post-edit hook now checks an edit to a file that is not source when
a rule reads it, a `command` check watches it, or a ratified store holds it,
and says what the edit is (a hand edit to generated output, a log changed above
its end).

### Entry points and routing

- A public API entry is a public name (in `__all__` when the module has one)
  that a file other than a test calls.
- Each entry has a role: a program, a test, a library function, or one a
  program already walks. The prompt hook routes to tests only when the prompt
  is about tests.
- A prompt naming a ratified store's folder or a stated group's label is
  routed among the threads that touch it, before any keyword guess. Keywords
  fold `-er`, `-ing`, `-ed` and `-ies`.

### Smaller fixes

- The rule harvest skips what `.vibegraphignore` and git ignore name, and a
  folder of old copies; one sentence in several files is one candidate.
- Command hops: an entry lands under the files that run it; a command's target
  is only the file's own entry; a set of `(commit, path)` pairs is data, not a
  launch; `python -m pkg.mod` names `pkg/mod.py`.
- `exposure` lists Workers `fetch`, `Deno.serve`, Vercel and Netlify functions
  and Lambda handlers as servers (`public`, or `triggered` when the platform
  decides who calls them).
- `urllib.parse`, `urllib.error`, `http.cookies` and `http.cookiejar` are
  utilities, not http clients, and a call through `import urllib.request` names
  its tool from its own path.
- `__future__` is standard library (it had read as a third-party tool).
- VibeGraph's own one-shot model calls no longer fire the project's hooks,
  and setup calls the hooks done only after a fire from a session in the
  editor or a terminal: a fire from `claude -p` or an SDK says it was
  headless (`doctor` says so too).
- `hook install` inside WSL writes the `wsl.exe` form by default.

### The data, mapped

`data-map` maps the records a project keeps as JSON, JSONL, YAML or TOML, for
zero tokens:
collections by folder (or, where each record has a folder, by file name across
them), each field's share, types, key, vocabulary and dates; the schema each
collection is bound to and the drift from it; and the references between
collections (by record name, by key, or `{type, slug}`), with coverage,
dangling counts and reciprocal pairs. Only shapes and counts reach the map,
never a record's text. `export` writes it as `data-map.md`. On the reviewed
project: 21 collections and 9 links, the eight typed ones reciprocal.

YAML and TOML are read with two parsers compiled into the package's bundle
(`yaml` 2.9.1, ISC; `smol-toml` 1.9.1, BSD-3-Clause), so installing is
unchanged: the package still depends on `web-tree-sitter` alone, and the CLI
bundle grows by 276 KB. A YAML stream's documents are records; a YAML record
names its schema in its `yaml-language-server` modeline; a TOML date reads as
a date; a tool's configuration, a lock file and a Kubernetes manifest are never
records. The package now ships `THIRD_PARTY_NOTICES.md`, written by the build:
every package compiled into its four bundles (39), each with its licence text.
It had shipped none.

### Deployment files read with a parser that keeps lines

Compose files, GitHub workflows and Kubernetes manifests were read line by
line, because "a parser returns a tree with the line numbers gone". The bundled
YAML parser keeps them: every key, value and script line keeps its `file:line`
(`src/server/yaml_source.ts`). So the deployment facts and the environment
declarations now read:
- flow-style lists (`ports: ["80:3000"]`), long-form ports, map-form
  `networks:` and `depends_on:`, a list-form `command:`;
- `<<: *anchor` merges, each merged fact at the line the anchor wrote it;
- a compose `environment:` in either form, with a bare `- KEY` that passes the
  host's value through;
- a Kubernetes `env:` list wherever a manifest puts it, a `secretKeyRef` read
  as a secret;
- `env:` at a workflow's, a job's and a step's level.

A workflow is now jobs and steps (`src/server/ci_steps.ts`): each `run:`
script with the source line of every line, the `shell` and
`working-directory` it inherits from `defaults:`, its `env:` and its `with:`
values. That is the groundwork for reading CI scripts as shell; nothing parses
the shell yet. On the reviewed project: 6 workflows, 39 run steps, 372 script
lines, all with their lines.

The shell rules for environment declarations (writes, `-e`, heredocs) read
only what a workflow hands a runner or an action, not every line of the file.
A shell comment in a `run:` script is no longer a step fact, and a commented
`git diff --exit-code` no longer proposes a generated store. A Helm template
is not YAML until it is rendered, so it is read by lines as before, and a
`{{- range }}` line no longer ends the `env:` list it sits in.

### A workflow's run scripts, read and edited as Bash

A GitHub workflow's `run:` scripts are read as Bash, as part of the workflow
file (`scripts/frontends/ci_scripts.mjs`): the bash frontend parses the file
with everything outside its scripts blanked, so a node's line and column are
the workflow's own, the model an HTML page's inline scripts already use.
- Read: a literal block (`run: |`), a one-line run, a quoted one without
  escapes. Not read, each with its reason: another shell (a step's `shell:`,
  `defaults:`, or a Windows runner's pwsh), a folded block, a quoted script
  with escapes. A `runs-on` the file computes is taken as bash and said so.
- A `${{ … }}` expression is masked to a same-length variable, so bash
  parses it as a value nothing static knows (in command position, a dynamic
  call); a node shows the expression as the file writes it.
- Each step runs in a shell of its own: a call links only to a function its
  own step defines.
- Each workflow is an entry point (framework `github-actions`, its triggers in
  metadata), and a shell command word that is a path (`./scripts/x.sh`) now
  names a script, so a step's run hops to the project's script's thread (for
  plain Bash scripts too).
- Edited in place, through the bash chokepoint: replace, insert, delete and a
  function's body land in the block at its indent. After the edit the YAML
  must parse and hold the same steps' scripts, every one but the edited one
  unchanged, or nothing is written. Not formatted (`formatted: false`);
  replacing the whole module is refused, since the module is the YAML.
- The package bundles the YAML parser into the vendored reader, since the
  frontends run as plain files.

On the reviewed project: all 6 workflows read, 39 run scripts, 212 nodes,
nothing dropped; 47 crossings out of them, 40 of them command hops matched to
the project's own scripts (15 distinct).

Found on the way: the editor's save for a node (the thread tooltip sends a
project-relative path) opened the file from the server's own working
directory, so a server started outside the project failed every such save.

### Composite actions, action inputs and launchers, read and edited the same way

One door for shell inside another file (`scripts/frontends/embedded_shell.mjs`),
with one edit rule for every host: after the edit the file must still read,
hold the same scripts, and be byte-identical outside the edited one.
- **Composite actions** (`action.yml` with `runs.using: composite`), read like
  a workflow's steps; a step with no `shell:` is skipped, as GitHub requires
  one. A workflow step's `uses: ./path` hops to the action's thread.
- **Action inputs that are shell**, from a named table (an ssh deploy's
  `script:`, marked remote; a retry action's `command:`; `azure/cli`'s
  `inlineScript`). Most inputs are not shell, so the table comes first. For an
  action it does not name, an input named like a script (`script`, `run`,
  `command`, …) is read when its value reads as shell line by line and is a
  block, or one line with shell syntax or a path to run; it is marked
  `guessed` and never edited. On the reviewed project's 21 workflow and action
  files and 71 in public projects, none was guessed (a bare `command: deploy`,
  an action's own CLI arguments, is not read).
- **Launchers** (`scripts/frontends/launch_scripts.mjs`): a Dockerfile's
  shell-form RUN / CMD / ENTRYPOINT / HEALTHCHECK CMD (continuations kept,
  `--mount` flags left out, a comment line inside a continued RUN carried past
  as Docker does); exec form read as the command line it is and never edited;
  a Procfile's processes; a systemd unit's Exec*= lines, their `-@+!:`
  prefixes blanked. Not read, with why: a SHELL that is not sh, a heredoc RUN,
  an exec form with a space or quote inside an element, a file with an
  `# escape=` directive.
- A launcher is a thread (framework `docker`, `procfile` or `systemd`) whose
  commands hop to what they start, and never a box on the map: the map draws
  the processes, not their launchers.

Measured on 17 launchers and actions in five public projects: 100 scripts,
272 nodes, nothing dropped (after the continued-RUN fix: the first pass
dropped one, a comment inside a RUN cutting it short). Named limits: ENTRYPOINT
and CMD are read as two commands, while Docker hands CMD to an exec-form
ENTRYPOINT as its arguments; an insert into a continued RUN lands only after a
line that continues (`\`); systemd's command line is read as a shell one.

### Script paths a call builds

A name joined to a folder inside a helper (`py("export.py")` reaching
`sh([python, f"tools/{tool}"])`) is folded before it is matched, so the hop
names one file: f-strings, templates, `os.path.join`, `Path("a") / b` and
`"a/" + b`, with a name read from a loop over a literal tuple, a literal
binding, a default, or what its callers pass (one call level). The caller's
bare basename, the pieces of the path and a constant that fed it are
consumed, not matched alone. `[sys.executable, "tools/x.py"]` counts as a run.

### Web Workers, and what a loop runs now

- A `.js` script a page or a parsed file starts with `new Worker(url)`, `new
  SharedWorker(url)` or `navigator.serviceWorker.register(url)` is read (the
  URL a literal, or a literal joined to a constant; a site-root URL also under
  `public/` or `static/`). It is an entry (`web-worker`, kind `cli`, never a
  route) with its module-level `onmessage` as a second entry, and the start
  is a hop marked `worker` landing on that handler; the contract says
  "starts the Web Worker", the map "postMessage".
- A walk asking what a loop reaches (the contract's round trips, the
  `not-in-loop` verb) no longer follows a fork arrow off a shared helper: the
  arrow leaves from the last call before an `if`, and a helper is one node
  however many functions call it, so every `if` after a call to it hung an
  arrow off it. A conditional edge into an `if` arm is followed only from the
  node whose definition holds that `if`.
- A call inside an inline callback that an event, a timer, a promise or a
  registration runs later is not a call the loop makes now: the JS builder
  stamps `inCallback` (with when that receiver runs it), the extractor marks
  the edge `deferred`, and those walks do not follow it. The thread still
  shows it. A callback handed to a project function no table names is decided
  by that function's body (`paramRuns` on each function: it calls the
  parameter now, hands it to something that runs it later or stores it, or
  passes it on), followed through its reference edge and on, three hops.

### The data map, wider

CSV files (header and cell types) and Markdown front matter are records; a
folder of unlike files splits by the overlap of their keys; a single file
bound to its own schema is listed as a registry. A schema is found by its
content as well as its name, binds by the records' `$schema` URL equal to a
local `$id` too, is read through one local `$ref` or `allOf` hop, and the
`$ref` graph between schema files is listed. Schemas nothing binds and
OpenAPI's `components.schemas` are declared shapes, matched to collections by
key overlap, never bound by a name. A field whose values are files in the
repository is a `paths` reference; a field's name only breaks a tie between
collections; a reciprocal pair says what share of its links agree.

### The code and the data, joined

The parser records key paths on names (`keyAccess` on the IR root: subscripts,
`.get`, writes, `del`, mutating methods; in JS/TS on names bound from a parse,
destructuring included). The data map, given the parsed files, places each
file read and write on a collection or registry (a path read through joins,
f-strings, globs, bindings and loops over literal tuples; one that could be
any of several is placed on none), and says which functions read and write
each field, the lineage per thread, a schema a validator call binds (one
schema and one data target, or none), and models declared in code
(pydantic, dataclass, TypedDict, TS interfaces, zod) as shapes. `data-map`
reads the code by default; `--no-code` maps the data alone.

### Vocabularies

Trees (nodes with an id and children under any key), parent hierarchies,
lookups (said as mapping onto a tree in the same document) and label maps,
found by shape in any single file or collection, with who consumes each: the
class holding the document with its public methods, else the functions that
read it, tests counted apart. Counts and key names only.

### Checks over data

Four check kinds: `schema-conforms` (a standard JSON Schema validator, ajv,
compiled into the package like `yaml`; the draft read from the schema's own
`$schema`, `$ref`s resolved against each referrer's `$id`), `refs-resolve`,
`unique` and `field-writers` (from the code's key paths). Offenders are files
and JSON paths, never a record's values; a check that read only a sample is
unverifiable. Advice until calibrated. An edit to a record in a checked
collection is read by the post-edit hook.

### The Data lens

The architecture map gains a Data lens: each collection and registry as a box
with its count and schema badge, an edge per reference (cardinality,
coverage, agreement), an edge from each process whose threads read or write
it, and the inspector as the drill-down per field. `map:data:<box>` links to
it. A box is sized by its records (a bar, and the card a step taller per third
of the largest box, on a log scale), and a vocabulary opens in the inspector
as a collapsible tree, its terms fetched when a person opens it and kept on
that page, never in the knowledge folder or a prompt.

### Collections a person ratifies

`stores propose` proposes each collection with its conventions (name, key,
schema, fields, the fields that name other records) and each single file
holding a tree or a lookup as a `vocabulary` store; a person agrees or
rejects each. A ratified collection's name and its fields' names route a
prompt to the threads that write and read it.

### Skills and init

`/vibegraph-rules` first takes stock of what already guarantees a rule (CI,
tests, validators, pre-commit hooks, schemas) and binds the rule to it as a
`command` check, never restating it weaker. `/vibegraph-setup` sets up the
platform first and tests routing and a rule break before calling hooks working.
`init` writes a CLAUDE.md block naming `vibegraph` when it is on PATH, and
`--no-claude-md` leaves CLAUDE.md alone. `/vibegraph-data` (new) checks the
data map against the project's own docs and proposes data checks.

### For existing users

- A rule an agent stated, and no person ratified, no longer blocks an edit or
  fails `check`. It is still reported.
- `constraints add --as agent` may keep a rule's text and drop or propose its
  check, saying why.
- Fewer public API entry points, so fewer threads (1,987 to 1,833 on the
  reviewed project). Every entry keeps its id.
- The prompt hook no longer routes a prompt to test threads unless it is about
  tests.
- `hook install` inside WSL writes the `wsl.exe` form, which Claude Code on
  Windows and in WSL can both run; `--target posix` writes the plain form.
- New optional IR fields (`effectOp`, `fsPath`, `receiverType`,
  `resolvedModules`, `receiverText`): field-additive, no version change.
- A new export file, `data-map.md`, when the project has record collections.
- A new file in the package, `THIRD_PARTY_NOTICES.md`.
- Setup's hooks step stays "waiting" until a person's session fires them;
  hooks that fired before this release still count.
- A compose file or workflow that does not parse gives no facts (Compose and
  GitHub would refuse it too). Before, the line reader took what it could.
- Comment lines inside a workflow's `run:` scripts are no longer step facts
  (8 on the reviewed project).
- GitHub workflows, composite actions, Dockerfiles, Procfiles and systemd
  units with a command in them are now parsed: each is a thread, it counts in
  the coverage ledger as read, and an edit to one is an edit to source (the
  post-edit hook re-checks the rules). Launchers add no box to the map.

- New optional IR fields `keyAccess` (the root) and `inCallback` (JS/TS
  nodes), and `deferred` on thread edges: field-additive, no version change.
  Fixtures that subscript a name gained `keyAccess`.
- `data-map` now parses the code (as `data-zones` does); `--no-code` keeps
  the old, data-only speed. `data-map.md` gains registries, declared shapes,
  readers and writers, lineage and vocabularies.
- Loops in JS that register handlers, and helpers that run before an `if`,
  no longer count as round trips: fewer `not-in-loop` findings.
- A Web Worker script is read, and adds entry points and a hop.
- A new store kind, `vocabulary`; a records store may carry `collection`.
- The package bundles ajv (MIT) for `schema-conforms`; nothing to install.
- New optional IR fields `paramRuns` (JS/TS functions) and `call` on an
  `inCallback` entry; an embedded script may be `guessed` (read, never edited).

Not done, named: the Data lens needs a project with a program (a project of
records alone shows the app's "no system tier" screen first); a callback
handed to a function nothing in the project defines (a library no table
names) is still walked as if called now; the launchers' limits above.

## 0.49.0 (2026-10-29): the lenses read each other

A field review of 0.48 on a fresh install found eight gaps. Each one was a fact
one lens held that no other read, or a stated item never re-checked against
what was observed. This release makes those joins inside the lenses.

### A store written from the browser

`data-zones` and `findings` now join where code runs (`runs-in`) with what it
writes:
- Every table or file family that browser-placed code writes is a finding. It
  says how the file came to run in the browser.
- **The database each side reaches.** Every query is followed to the database
  it goes to: the call's funnel, then the key that names a database
  (`database_id`, `connectionString`, `dbPath`…), then the names that value
  can take through locals, defaults, imported constants and returns.
- **What it says about the server.** Server code reading a store of the same
  name is reported as reading the same store (HIGH: the server acts on what
  the client wrote), a different store ("unless a deploy points those
  variables at one database"), or "same name, store identity unknown". It
  never asserts trust it cannot see.
- A name that reads like authority (ledger, credit, balance…) sorts a finding
  to review. The finding says this is a word match, not a verdict; other
  browser writes are info.

### Writers found by what they do, and lines that say why nothing was seen

- **SQL is read from the text a call is handed, whatever the client is
  called.** A platform's own `bulkUpdate([…])` or `db.queryMany(…)` now
  counts. It follows:
  - arrays of statements, and their `push`es;
  - statements a function of the file builds and returns;
  - constants another module exports;
  - a query split over several literals.
- **Shell and Python cache writes.** Redirects, `mv`, `cp`, `tee` and
  `open(…, "w")` into a path built from a cache or data root (the bash IR now
  keeps a command's `redirects`). A file name the script decides at run time
  makes a pattern. A pattern is a possible writer of a family no writer was
  seen for, never a second writer, so it cannot add to a two-writer or shape
  finding.
- **Test files are fixtures.** Listed apart, never writers or readers.
- **Seen, declared or unseen.** Each table and family says which: a writer
  read from the code, a writer a declared topology or a ratified software spec
  names, or the reason none was seen. "No write found" is gone.

### Gates found by what they do

`exposure` recognised a route's guard by name, so a project's own gate counted
only once a stated rule named it. A call now guards a route when the handler
refuses on its result before it reaches anything privileged:
- it refuses with a literal 401 or 403;
- or it returns the call's answer, and the call's definition refuses (spells
  401/403, or calls a guard the name table knows).

The gate may sit in a function of the same file that the handler hands its
work to. A check after a database, filesystem or subprocess reach does not
count.

### One name for a server

`exposure` named a Next.js app after its first route file. Every server is
now named as the architecture names its box ("Next.js app · frontend"), with a
stated box name winning. A parity test pins the two together.

### Stated state re-checked against what was observed

- **The stated primary path.** Every entry on it is checked, not only the
  first. A path through a committed deploy that the last saved `host`
  observation shows not running is a finding. The deploy is matched by its
  script, with `build/x.js` read as `src/x.ts`. `architecture --drift` says
  it too, and also names a stated entry that is no longer an entry point.
- **The proposal's evidence.** `architecture --propose` is given what the
  host was observed running, beside the declared deployment facts.
  `--propose --dry-run` prints that evidence even when a real run would be
  refused, and says why it would be.
- **Drift by membership.** A pending `replace` proposal used to make drift say
  "N groups hold nothing now". The stated groups are now resolved on their
  own: groups the proposal hides are reported as hidden, not emptied.
- **A box split by an upgrade keeps its group.** A web app's browser half
  records the box it was split from, and joins that box's group unless a group
  names it. Drift notes the groups held by box id only.

### Rules about where code runs

- **The rule-harvest proposes the check.** An agreed project direction or a
  stated rule that says "never … from browser code" or "… only on the server",
  with no check, is harvested with
  `{"rule":"import-only","tool":…,"files":[],"runsIn":"browser"}` for a person
  to state.
- **A violation names its line.** The offender is still the file, so hooks
  compare it across edits as before.
- **`writers-only` takes `runsIn`.** `{"rule":"writers-only","zone":"ledger","runsIn":"server"}`
  says the writes happen only in server code.

### The cross-check skill

`init --skill` installs `/vibegraph-cross-check`, and `/vibegraph-security`
and `/vibegraph-review` point to it. The skill says which lens to read for each
cross-lens question, and how to judge what it says. Its `joins.md` records the
seven joins a field review prototyped and the lens that now answers each. Its
script is the staging area for new joins, and stages none today. A task skill
is now installed with every file of its folder, not only its `SKILL.md`.

### For existing users

- `findings` gains `browser-write` findings.
- `exposure` counts more routes as guarded, each saying how it was
  recognised.
- `data-zones` lists more writers and sets fixtures apart.
- Drift may now report a stated path entry that is gone, as substantial.
- `--propose --dry-run` no longer exits 1 while a proposal is pending.

No finding that 0.48 reported disappears on the reviewed project.

## 0.48.0 (2026-10-29): untrusted input ranked by who can send it, where code runs, data zones

### Untrusted input, ranked by who can really send it

A field review found that most of a project's HIGH findings were false, while
the one path a web page could reach sat in REVIEW under "whoever runs the
command".

- **A command-line argument takes the trust of whatever runs the program.**
  `dataflow` follows the hops into a script's entry point (a command named by
  another file, a script path a page hands to a relay, a tool name, an HTTP
  path; up to five hops back). The first less trusted caller it meets becomes
  the finding's caller:
  - "a network client's input, through 2 hops, reaches …";
  - the hops are named on the finding and in `security.md`.

  When nothing less trusted than an operator runs the program, the finding is
  now **operator only** (INFO, its own section in `security.md`), not HIGH. A
  check made on the way, such as a dispatcher's allow-list, is not weighed;
  the limits say so.
- **An MCP tool input its schema pins is guarded.** `z.string().regex(…)`,
  `z.enum`, `z.number()`, `z.literal`, `.uuid()` and `.int()` in a tool's
  input schema are read as a guard on that input: REVIEW, with the schema
  quoted, never "safe". Both the `registerTool` and the older `.tool` forms
  are read. A plain `z.string()` pins nothing.
- **A check guards the loop variable built from what it checked.**
  `if (!SAFE.test(name)) return` before `for (const p of pathsFor(name))` now
  guards `p`.
- **A `listen` is a server only when it is one.** A function of the file's
  own called `listen`, or `.listen` on an object that is not a server, used to
  be a server on every interface. A server is now a `.listen` from a server
  module, or on a receiver the file made with `createServer()`, `express()`,
  `new …Server()`, `fastify()` or `new Hono()`.

### A Next.js app is a server

`exposure` was missing every Next.js app, because its handlers are exported
functions in `app/**/route.ts`, not calls before a `.listen()`. Each app is
now one server:
- its routes are every exported `GET`, `POST` and other verb of
  `app/**/route.ts`, plus `pages/api/**`;
- where it binds is `next start`'s default (every interface, port 3000),
  unless the app's `package.json` start script passes `-H`, `-p` or `PORT=`;
- its census reads, for example, "of its 4 routes, 1 check who is calling,
  1 only rate-limit, 2 have neither". A rate limit is said apart from an
  identity check.

### Where code runs: the browser, the server, or both

A Next.js app's `"use client"` files were recorded nowhere, so calls made from
its users' tabs were drawn as the server's, and a rule such as "no gRPC
client in browser code" could not be checked.

- **New command `runs-in`.** It places each file from:
  - `"use client"` and `"use server"`, and `server-only` or `client-only`
    imports;
  - the Next.js conventions (route handlers, `middleware`, server components
    by default);
  - a program's own start, or a discovered entry point;
  - a package whose `package.json` has no browser framework;
  - then the imports from all of these. A type-only import is not followed.

  A file nothing places is said to be unplaced.
- **The map has a browser half.** A call or hop whose call site runs only in
  the browser leaves from `<app> · browser`, beside the app's server half.
- **`import-only` takes `"runsIn": "browser"` (or `"server"`).** Only
  importers that run there are held to the list. An importer nothing places
  makes the rule unverifiable, never a pass.
- **`findings` gains three checks, each REVIEW:** a `server-only` module
  imported from browser code; browser code reading a variable the browser
  never gets; a public variable whose name says it is a secret.
- The IR gains `directive` on a JS/TS file and `typeOnly` on an import, both
  only when present.

### Data zones: the files a cache holds and the tables the SQL names

The data lens was empty on a project whose components shared a file cache and
a database, and two of them wrote the same cache file in two shapes while a
comment called one of them "the single writer".

- **New command `data-zones`.** It lists:
  - each **file family** under a cache root:
    `path.join(CACHE_DIR(), "company", cn, "accounts", "snapshot.json")`
    becomes `company/{cn}/accounts/snapshot.json`. The path is followed
    through locals and through a helper that writes its own parameter;
  - each **SQL table** a query names, written or read by its clause. A query
    longer than the parser keeps is read again from the source.

  For each write it says the shape written (an array or an object), when a
  literal, a declared type, a function's declared return or an
  `Array.isArray` check says so. For each read it says the shape expected,
  from a cast or a use.
- **Three checks, in `findings` too:**
  - more than one process writes a zone (REVIEW);
  - its writers disagree on its shape (HIGH);
  - a reader expects a shape some writer does not produce (HIGH).

  `data-zones` exits 1 on a high one.
- **New rule `writers-only`:**
  `{"rule":"writers-only","zone":"company/*/accounts/snapshot.json","files":["app/api/snapshot/route.ts"]}`.
  An unknown zone is unverifiable. Like every new rule, it fails `check` but
  is advice in the hooks until calibrated. A harvested sentence such as "the
  single writer is `POST /api/snapshot`" now suggests it, for the zone the
  code shows a second writer for.
- **The map** draws a box per cache folder and per SQL schema, with an edge
  from each process that writes or reads it. These are plain zone boxes: they
  are not gathered under a store card until a store is declared in the plan or
  the topology. The export writes
  `data-zones.md` (and `data_zones.json` with `--with-ir`).
- Found on the way: an MCP tool named like the function its handler calls
  (`financials` calling `financials()`) linked the call to its own handler, so
  the thread stopped there.

### Paid work through the meter: `runs-through`

A dispatcher charged for paid scripts listed in its own table, and an MCP tool
ran one of those scripts straight through the orchestrator, so no charge was
made.

- **New rule `runs-through`:**
  `{"rule":"runs-through","table":{"file":"bin/tool","name":"METERED"},"through":"bin/tool","as":["tool-metered"]}`.
  - **The protected scripts** are a list (`scripts`) or a literal table's keys.
    A shell array's `["target:rel/script.sh"]=1` entries count, read as
    `rel/script.sh`.
  - **Every chain** of command, tool and HTTP hops into a protected script is
    followed back. It passes when the dispatcher is on it, or when a thread on
    it names the dispatcher by one of the `as` names, as a page does when it
    hands the dispatcher a script.
  - **A chain starts** at the first entry point an outside caller drives, such
    as a route, a page or a tool. A test's hops are not followed.
- **Three verdicts:**
  - a chain whose every hop names its next step is a bypass: violated, with
    the call site;
  - a call that runs an orchestrator without naming which script is a
    possible bypass: unverifiable, never violated;
  - everything else passes.

  Like `writers-only`, it fails `check` and is advice in the hooks until
  calibrated.

### Services and the host report read the record beside the call

- **`services` finds what a call reaches through the project's own code:**
  - a call to the project's HTTP funnel (a function whose body requests the
    URL it is given) is a request, its URL at that parameter;
  - a URL is followed through locals and into the module that exports a
    constant it names;
  - a request through an injected `fetchImpl = fetch`, `http2.connect` or
    undici counts, and so does a shell script's `curl`.

  On the field project the list went from 4 services to 11.
- **`host` attributes a listener by its process, not its port.**
  - A listener whose pm2 or docker process runs another file is not this
    server's.
  - One whose process cannot be read is a REVIEW item, "which process it is
    could not be read", never HIGH.
  - A server whose own app is stopped does not hold the port.
- **`host` says when the stated primary path is stale:** it starts at a
  process nothing on the host runs (only when a process manager was read).
- **A test's own helper is not a funnel.** A mock client under `__tests__/`
  that several tests import was listed as the project's database funnel.
- **On the Overview, zones fold with zones, never with client tools.** A
  store's zones used to share its category's box with the tools ("file store ·
  4"); they now get their own ("file store zones · 4"), and a SQL schema's
  tables are never counted as one more database client.

### What the walk reads, and what cannot start

- **The walk leaves out what git ignores.** This covers nested `.gitignore`
  files and your own excludes, asked of git itself. A folder of copies that a
  mobile build generates is no longer read as source or drawn as entry points.
  What git leaves out is reported with the other skipped folders.
  `VG_NO_GITIGNORE=1` reads it again; outside a git repository nothing changes.
- **An import that names nothing in the tree is reported.** A relative import
  (`./routes/orders`) that no parsed file answers and no file on disk is
  becomes a finding. A JSON or CSS file the parser does not read is not
  missing.
- **A server whose own file has a missing import cannot start.** `exposure`
  says so and ranks it REVIEW; its box on the map reads "cannot start".
- **A Brief line is not made stale by a note.** A note is the person's input
  to one drafting run and is not in later packs, so every line that cited one
  read STALE. A line's other citations still decide.

## 0.47.0 (2026-10-28): private, and the map and plan fixes from the field reviews

### Private: a new name, a licence, two ways to install

- **The package is now `@bjamina/vibegraph`**, private, on GitHub Packages.
  The public `vibegraph-knowledge` gets no further releases.
  **INSTALL.md** says how to install: a release tag over SSH
  (`npm install -g "git+ssh://git@github.com/BjaminA/vibegraph.git#v0.47.0"`),
  or GitHub Packages with a read-only token in `~/.npmrc`.
- **The command is `vibegraph`.** `vgk` and `vibegraph-knowledge` still work.
  Remove the old global package first (`npm uninstall -g vibegraph-knowledge`):
  both install the same command names.
- **Licence:** from this release VibeGraph is proprietary, all rights reserved
  (LICENSE). The public releases up to and including 0.46.0 remain under MIT.
- Hooks and the CLAUDE.md block written by an installed copy call that copy
  directly, as before. Written from an `npx` run, they now say
  `npx --yes @bjamina/vibegraph@<version>`. The cache stays in
  `~/.cache/vibegraph-knowledge`, so nothing is re-provisioned.
- The package no longer ships the pane's test file or the frontends' type
  declarations (110 files).

### Where an HTTP call goes, on the subsystem tier

- **No more "unknown" host.** The subsystem tier named an HTTP call's host
  from the call's preview text, and every call without a URL there went to
  one `external_http:unknown` card. TypeScript and bash calls carry no
  preview, so on a mixed project nearly every call landed on that card. Now:
  - a call that a crossing joins to a route in this project is drawn as a
    call into that route, at the crossing's own confidence;
  - a call whose URL argument starts with a written host goes to that host's
    card; a host written only as a fallback inside the URL
    (`${RELAY ?? "https://relay.example.net"}/hop`) goes there at low
    confidence;
  - every other call is counted on the card it runs from, with its reason:
    the URL is a variable, the base URL is a variable, a same-origin path no
    route here was matched to. The card reads "N http calls to a host the
    code does not say", and its tooltip lists the reasons and the first call
    sites.
- **Behaviour change:** the `external_http:unknown` card and its edges are
  gone. `system.edges` gains `calls` edges with evidence `crossing`, and an
  edge's `confidence` can now be `path+method`, `path` or `ambiguous` as well
  as `high` or `low`. Cache edges, a name match, now say `low`.
- **Fewer false cards.** The cache match reads only a call's name, so a
  comment or string inside an inline function that mentions "cache" no longer
  makes a cache card. In TypeScript and JavaScript, `axios`, `got`,
  `superagent` and `ky` count as HTTP clients only when the file imports
  them, so a local `Set` called `got` is no longer an HTTP call. An HTML
  page's inline scripts are left as they were, since a `<script src>` tag can
  make a client global.
- A crossing now reads a URL argument the parser cut at 80 characters, when
  the cut falls in the query or fragment.
- Not yet: following a variable to the URL it holds. On the project this was
  measured on, 11 of the 37 calls left unresolved are one literal assignment
  away.

### The plan's "a process the plan does not name" cards

- **A card proposes the process the map already describes.** It used the entry
  file's name (`index`) as the id and label, called every process a backend,
  and left the port out. It now proposes the same item `plan observe` does: the
  name a person stated for that box in the architecture (else the map's own
  label), the package as the id when the entry file is `index` or `main`
  (two packages running `src/index.ts` no longer both propose `index`), a
  script another one starts as a `subprocess`, every entry point, and how it
  runs ("listens on 3004", "started by grant.mjs").
- **An agreed OUT line in the plan scope keeps a process off the cards.** A
  line naming its folder or package (`legacy-api`, `services/legacy/`),
  or two words of its name, is enough; the processes it keeps out are listed
  in one information line, not dropped silently. A plan about part of a
  project no longer asks about every service in the rest of it.
- **A card whose process shares no word with the plan's objective says so**,
  as a word-match guess, with the scope line that would keep such cards away.
- **Behaviour change:** these cards are now keyed on the map's box, not the
  entry file, so a moved file keeps its decision. A card you agreed or
  rejected before this release is still remembered. `subprocess` is a new
  process kind in the plan, and `plan observe` reads the stated names too.
- The objective word-match now keeps "iOS" and stems "running" and "runs"
  alike (it had cut them to "runn" and "run", and dropped "ios" whole), which
  the roadmap check's word matches use as well.

### The architecture map: whole keys on edges, whole names on hover, a groups pill

- **Edge chips get room for themselves.** A chip row's budget was the width
  of the edge's protocol label, so the same key read `COMPA…` on an edge
  labelled `files` and in full on another, and the cut characters were gone.
  Labels are still placed exactly as before; a label carrying chips then moves
  along its own line to the widest spot that is clear of cards and other
  labels. On a 1,274-file project's Overview, 22 of 23 edges with keys now show
  one (12 before), and 22 keys show whole (14 before).
- **A chip that still has to be cut keeps its text:** it is elided on screen,
  and its whole text is its tooltip. Every key chip's tooltip is the key, and
  `+N` lists the keys it stands for.
- **A box's name and sublabel show whole on hover** when the card cuts them,
  over the card, so the card's height (which edges are routed around) never
  changes.
- **Ratified groups are one pill**, like the Brief and Roadmap tabs:
  "Groups · ratified" or "Groups · 2 new entry points", in the warning colour
  when the groups drifted a lot. It opens to who ratified them, every drift
  reason and Update groups. A pending proposal, a run in progress, an error
  and "Propose groups" stay in view, since they wait on someone. The drift
  line now counts new entry points, removed boxes, stale names and labels the
  facts no longer support; it used to say "moved" for any of these.
- Fixed on the way: a protocol chip came from the label after the router had
  cut it, so "shape not spelled here" could show as a chip reading `sh…`.
- The exported map (`architecture.html`, the SVG, the Archify file) is laid
  out as before.

## 0.46.0 (2026-10-27): data and cache folders, in the Files panel and on the map

### Data and cache folders, in the Files panel and on the map

- **The Files panel lists the folders the parser does not read**, under
  the code, in a "Data and other folders" section. That covers data,
  caches and assets: every folder with no source file beneath it, plus
  any such folder inside a code folder (`api/static/`). Each shows its file
  count, size and main kinds of file, and opens to its sub-folders; a
  folder of a dozen files or fewer lists them. Only names and sizes are
  read; no file is opened.
- **A file store or cache box on the architecture map shows what it holds.**
  Click it, and the inspector draws its folder as a tree, the top level
  open: each sub-folder with a bar for its share of the size, opening to
  its own sub-folders and files. If the folder isn't inside the project
  (an absolute path, or one the code creates when it runs), it says so.
- Left out: tool and build folders beside code (`node_modules`, `.git`,
  `.venv`, `__pycache__`, `dist`, `build`…, `.vibegraph`), and data files
  sitting beside code. Inside a data folder only the tool folders are left
  out, so a cache's own `out/` shows. Symlinks are not followed, and the walk
  stops at 40,000 entries, saying which folders are only partly counted.

## 0.45.0 (2026-10-27): a builder per roadmap stage, the roadmap on the map, the chat as console

### Each roadmap stage has a builder, and the chat can prepare one

- **Who builds a stage** is shown on its roadmap row: the **Python builder**
  (it writes Python, through the verification floor and a gate per
  increment) or **Claude Code** (the Agent Manager's session, any language).
  The default comes from the code. It is Claude Code when the stage's
  folders hold another language, when it builds a planned frontend, or when
  the project has no Python. Otherwise it is the Python builder. Click the
  chip to pick the other one; your choice is saved on the stage.
- **Behaviour change, Run roadmap:** at a Claude Code stage the run pauses
  and the Agent Manager opens with that stage's task written. You press
  Start. A project with no Python used to fail the stage with "builds
  Python only"; now it is handed over instead.
- **Behaviour change, Accept:** accepting an Agent Manager run that was
  building a stage marks that stage built, so the next stage can run.
- **From the chat:** `vibegraph_roadmap` reads the stages, who builds each
  and why, and the roadmap check's warnings. `vibegraph_build_stage`
  prepares a stage the same way and starts nothing: you press Start or
  Run roadmap.

### The chat's tool calls read like the Agent Manager's timeline

A tool call in the chat now reads as it does in an Agent Manager run: "Edited
api/app.py (+3 −1)" with the file as a link to the code view, "Ran
python train.py · 3 passed" with Claude's own description and the result's
last line, "VibeGraph: explain node …". The card still settles from a
spinner to a check, and the full input and result are a click away. The stage
dialogue's cards read the same way.

### A Claude Code session outside VibeGraph is shown building too

**Behaviour change:** 0.44.0 marked only the builds VibeGraph runs itself. A
Claude Code session with VibeGraph's hooks installed, in a terminal or an
editor, is now marked on the architecture map too, while it builds. The hook
log shows when a turn starts (a prompt), which files it writes, and when it
ends (the stop hook). The session counts once it has written a file in its
turn, so asking a question lights nothing. A turn with no hook line for ten
minutes is taken as over. The card reads "a Claude Code session, through its
hooks". The Agent Manager's own run is not counted twice.

### The roadmap on the architecture map

- **A Roadmap list on the map**, under the Flows list: the roadmap's
  stages in order, each with its status, and how many are built. Choosing a
  stage lights the boxes and edges it builds and dims the rest. If it names
  something the map has no box for, or names nothing, the list says so.
- **View on map** on each roadmap row (beside "builds …") opens the
  architecture map in Overlay with that stage chosen, from any view.
- **A deep link to a stage**: `#go=stage&id=<stage>`,
  `vibegraph-knowledge show stage:<stage>`, MCP `vibegraph_show` and the
  `/vibegraph-control` pane all reach it.

### A plan item says when its quote has moved

A plan item drafted from documents records the quote it rests on and which
source that quote came from. `plan check`, the exported `design.md` and the
Plan panel now read each source again. A quote that is no longer in its
document reads **quote moved**; a source that no longer exists (a deleted
file, a dropped scope line) reads **source gone**. A page handed over by URL,
a file outside the project and the recent commit subjects cannot be read again
the same way, so they are never called stale.

## 0.44.0 (2026-10-27): the plan scope before the roadmap, building it in the setup, the map showing the build

### The architecture map shows what is being built

While VibeGraph builds part of the plan, the architecture map (Real, Plan or
Overlay) shows it as it happens:

- **While a build runs**, each box it is building glows softly with a
  "building" pill, and each planned boundary it is building shows as moving
  dashes. A card at the bottom right says who is building (a roadmap stage, or
  an Agent Manager run in Claude Code, with its stage). It also lists any file
  written that no box on the map holds. Everything stops when the build ends.
- **What counts as building:** a roadmap stage the builder is drafting, and an
  Agent Manager run while Claude Code works. A run marks what its stage
  builds, plus the planned process each file it writes belongs to.
- **As the code lands**, the map re-derives. A box the code added, or a planned
  item the code has just realised, rises in and flashes once. This happens for
  any source of edits, including a Claude Code session in a terminal, which
  gets the flash but not the glow, since VibeGraph cannot see when such a
  session starts or ends.
- With reduced motion on, the marks stay but nothing moves.

### Building it, in the setup

The setup's step list now goes on past "a plan": the architecture (the
planned processes, agreed), the plan scope, the roadmap and the build. The
setup guide, the app's Now line, `vibegraph-knowledge setup` and
`/vibegraph-setup` show the same steps in the same order, each opening the
panel that acts on it.

- **Behaviour change, a project with no code yet:** the setup starts with
  what you want to build, and those steps are counted ("0 of 6 steps done").
  Now says "Describe what you want to build" and opens the describe bar. The
  steps that read the code (specs, groups, the Brief, rules, direction) read
  "later" until there is some.
- **On a codebase** the building steps follow the setup and are not counted.
  Nothing unstarted is asked of you: Now still says to start a task once a
  plan exists. A step you have started (a scope agreed, a roadmap approved)
  shows up as "next".
- A step whose turn has not come reads **later** and says what it waits for.
- The guide's Run drafts the plan scope when that is the next step (one model
  call, said on the button). An offered step's chip opens where it is taken
  up; on a codebase that can open the roadmap panel at its scope card, which
  now has a close button there.

### One answer to "what may a draft quote?"

Each drafter checked its quotes against its own joined text. Now there is one
list of sources (`src/server/sources.ts`): each with an id, a kind, who stated
or ratified it, and its text, and one matcher every quote gate uses.

- **A roadmap stage may quote an agreed plan scope line**, and records where
  each quote came from (`groundedBy`). The roadmap row and the stage dialog
  say so ("From the agreed plan scope (s2): …" instead of always "From your
  description").
- **The roadmap check warns when a stage's quote is no longer in its source**
  (the scope line was dropped, the description rewritten).
- **A plan draft's items record which document each quote is from.**
- The architecture draft and the software spec gate use the same matcher,
  with the same verdicts. One tightening: a quote must sit inside one source;
  a quote that spanned two joined pages passed before.
- **Is this document trustworthy? VibeGraph now asks.** **Behaviour change:**
  a document VibeGraph reads by itself (README, CLAUDE.md, HANDOVER.md,
  docs/) is quoted by a draft only once you say it can be trusted; until then
  the Brief, the plan scope, the architecture proposal, the tool classifier
  and the direction draft leave it out and say so. Your answer is bound to the
  document's content: an edited README is asked about again. Each document is
  asked in the inbox (the viewer, the `/vibegraph-control` pane,
  `vibegraph-knowledge inbox`), and `vibegraph-knowledge sources` lists them
  (`sources trust README.md`, `--all`; refused when Claude Code runs it).
  Answers are kept in `.vibegraph/document-trust.json`, carried by git. A
  document you hand over yourself (`plan draft --from`, a spec's URL) counts by
  that act. Existing projects: confirm your documents once
  (`sources trust --all` after reading the list) to get the old behaviour.

### The plan scope, agreed before the roadmap

**Behaviour change:** a roadmap is now drafted only once the plan scope is
agreed. "Draft roadmap" sits in the scope card and appears when it is;
"Approve & draft" on the architecture gate drafts the scope first.

- **What it is** (`.vibegraph/plan-scope.json`, carried by git like the
  plan): lines of four kinds, IN (what will be built), OUT (what will not),
  DONE WHEN (an end a person or a check can confirm) and ASSUMES (what the work
  rests on that nothing establishes yet).
- **Drafted from what VibeGraph holds**, in one model call: the plan (its
  processes and where they live, boundaries and their keys, stores, zones and
  who may write them), ratified software specs (an operation a spec does not
  list, or one of its unknowns, becomes an ASSUMES line, never an IN line),
  stated rules, stated groups, the topology, the map, the project's docs, the
  description and the ratified Brief. Every line cites what it was shown; a
  citation it was not shown is dropped and the line kept as INFERRED.
- **Every line is a person's to agree**, in the scope card (Agree, Drop, Agree
  all, or add your own, agreed as written) or the inbox, so the viewer, the
  `/vibegraph-control` pane and `vibegraph-knowledge inbox agree plan-scope:s1`
  all decide it, each recording who and through which door.
- **It shapes the roadmap**: the agreed lines go to the roadmap's drafter, and
  the roadmap check warns when a stage builds what an OUT line names and notes
  an IN or DONE WHEN line no stage seems to reach.
- A line goes STALE when what it cites changes; that is said on the line, and
  does not block.
- **From a Claude Code chat:** `vibegraph-knowledge plan scope
  show|draft|agree|drop|add|edit` (`draft` spends tokens; agree and drop are a
  person's, refused when Claude Code runs them; a line Claude adds is a
  proposal); MCP `vibegraph_plan_scope` reads the scope or proposes a line; the
  agreed lines reach a hooked session with the plan, once and again when they
  change; the export writes `plan-scope.md`.

### A roadmap stage says what it builds

A stage carried what to build, what it needs and the quote it came from, and
nothing about where in the code it lands. Now it can name the planned items it
builds (`builds`: process, module, thread, boundary, store or zone, tool ids
from `.vibegraph/plan.json`), and the plan already says where each one's code
lives, so a stage has an AREA (`src/server/stage_area.ts`, PLAN-M-PLANFLOW C3).

- **The drafter** is shown the plan's items with their folders and asked for
  `builds`; an id the plan does not hold is dropped, as an unshown quote is.
- **The roadmap check** flags a stage that names nothing it builds, an id the
  plan no longer holds, or items that say nowhere their code lives.
- **The end of an Agent Manager run of a stage** gains a chip: "inside stage
  X's area: all 4 changed files under services/api/", or the files outside it
  named (not wrong in itself: what to read first), or why there is no area to
  check against.
- **The map** chips each stage on the box of what it builds (a boundary's
  stage on the box at its `from` end); what it cannot draw is counted beside
  the Plan switch.
- The roadmap row says "builds …", and "Build with Claude Code" names the
  items in the task.
- Old roadmaps load unchanged: the field is optional.

### The Agent Manager shows the work as it happens

From a review of driving the same work from a Claude Code conversation and
from the Agent Manager: in the first every step was visible, in the second
tool calls folded into one row and the person asked whether the run had hung.

- **A timeline, one line per step** (`src/webview/hooked/Timeline.tsx`):
  Claude's narration, each command with its own description and its result
  ("Run the record tests · 3 passed"), each file read or edited (with its
  size), its thinking where the CLI sends it, and VibeGraph's own steps in
  their place by time: the snapshot, what each message was sent (contracts,
  rules), each edit's check ("none of the 8 stated rules newly broken", or
  the rule that stopped it), the gate. VibeGraph's steps come from the hook
  log, matched by the session's id (`src/server/hooked_stream.ts`). Compact by
  default; **Detailed** opens each step's input and output; **Raw** shows the
  event as stored. A file opens in the code view, a rule in the Rules panel,
  a thread in the thread view.
- **Is it alive**: "running Bash", "thinking", the time since the last step,
  and after three minutes of nothing a card with the last step and Stop.
- **What Claude was told** at the start of the run is kept with it.
- **The session narrates**: the run's framing asks for one line before each
  phase and a closing account, ending with a `vg-run-summary` block.
- **The end as chips** (`src/server/run_summary.ts`, `hooked/RunSummary.tsx`):
  files (new, edited, deleted, with +/- counts), checks, choices and what was
  left undone, each marked **verified** (VibeGraph checked it: the files, the
  stated rules, a file said to be unchanged), **claimed** (the session's word
  alone: tests, a compiler; VibeGraph does not run the project at the gate)
  or **contradicted** (both said). A choice can be made a planned rule.
- **What the run changed in the plan** (`src/server/run_impact.ts`): the
  roadmap stages it unblocks, and a planned or stated rule whose check can no
  longer be read against what the run built, with checks that would read and
  pass (`src/server/check_candidates.ts`, zero tokens: a method only the
  rule's files call, a package only they import, each dry-run). **Use this
  check** is a person's press; the Rules panel gained `set-check` for it.
- **Earlier runs stay** (`.vibegraph/hooked-runs/`, never committed, the last
  30): a list under the run, each opening read-only.
- **The run no longer blanks while the map refreshes**: it is held outside the
  view (`hooked/runStore.ts`), so a remount or a reload shows it at once, and
  a pass in flight says "Updating the map: the run continues".
- **The closing account is whole**: text was cut at 800 characters and only
  the last 300 events were kept (now 1,500).
- A run starts VibeGraph's MCP server only (`--strict-mcp-config`), not the
  person's own; "What Claude will be told" says so.
- The in-viewer SDK chat reads the project's local settings too, where
  `hook install` puts VibeGraph's hooks.

### Large projects no longer crash the server

Measured on a 1,905-file project: the batch thread extraction's output, one
indented document, passed the longest string Node can hold (536,870,888
characters), and the RangeError thrown in the stream callback killed the
server; the CLI stopped at its own 384 MB cap.

- `extract_thread.py --ndjson` writes one compact thread per line, as each is
  extracted; the server and the CLI read it line by line
  (`src/server/ndjson.ts`).
- Every derived step's output is held as bytes and bounded
  (`src/server/child_output.ts`): past 500 MB the step stops and fails with a
  reason, like any failed step. An input too large to serialise fails its
  step, and an envelope too large to send is said to the page, not thrown.
- A slow send logs where its time went (`[Project] envelope 12.3 s: stores …,
  envelope …, stringify … (N MB), sockets …`).

### Sending the project to the page: 88 s to 3 s

The log line above named the cost at once, on a 740-file copy of this
repository: serialising the whole 128.8 MB envelope took 0.7 s; the other 88 s
went on rebuilding the Direction panel's skill breadth after every pass. The
stack profile under it looked up each boundary's file by scanning every node of
every file, once per boundary. It now uses the contract options' index (the
same answer: the first file owning the id), 78 s to 2 s. Worker spawns, chat
turns and the objective gate read the same profile, so they gain too.

- **After a pass, only what moved is sent** (`src/shared/envelope_delta.ts`):
  the changed files and threads and the threads' order; the page makes the
  envelope whole again (`messaging/envelopeHold.ts`) and asks for the whole
  when it cannot. A file counts as changed when its CONTENT moved: a pass
  re-links every file into new objects, so comparing objects called every
  file changed and the whole envelope went again.
- Measured on the same copy: the boot send 88.9 s to 2.7 s; after a one-file
  edit, the send 101.7 s and 127.7 MB to 2.3 s and 4.0 MB, and the whole pass
  119.7 s to 17.7 s.

## 0.43.0 (2026-10-26): VibeGraph beside the Claude Code chat, the plan workflow from field use, the roadmap checked before approval

### The roadmap, checked before it is approved

A drafted roadmap was approved stage by stage with nothing to say what each
stage leaned on. Now, zero tokens, each stage carries its flags under its
row and the panel sums them up above **Approve roadmap**
(`src/server/roadmap_check.ts`). Most are word-match guesses and say so; none
blocks, and once a roadmap is ratified only the warnings stay on its rows.

- **Language**: the builder writes Python only; a project whose code has no
  Python, or a stage naming another language, is told to build through the
  Agent Manager's Claude Code session.
- **Software specs**: a stage naming a tool with no ratified spec.
- **Rule conflicts**: a stage naming a tool a stated stack policy keeps out.
- **Checkability**: a claim a check cannot confirm as written ("seamless",
  or "byte-identical to" something the check cannot reach).
- **Unused output**: a stage no later stage needs that names nothing a
  person uses.
- **Existing code**: a stage naming a function or file that exists changes
  code, and is asked to say what changes.
- **Rules that apply**, by the functions they name or the words they share.
- **Data safety**: secrets, tokens, payments or personal data being moved,
  with no stated rule naming them, or data moved out of a store that holds
  secrets.
- **Open questions** a stage may rest on.
- **Unexplained dependencies**: a `needs` where neither stage names what
  passes between them.
- **Description coverage**: a sentence of the description no stage builds.
- **Accounts and tools**: what a stage needs to run (an Apple developer
  account, a Stripe key, a Postgres server), and whether the project
  declares the configuration for it.

### The plan workflow: what got in the way in field use

From a review of planning a new app on a project with no Python.

- **The roadmap builder says it builds Python only.** A reply that wrote a
  stage in another language's fence was refused as "no FILE:/APPEND:/REPLACE:
  blocks", which named nothing the person could act on. It now names the
  file and the fence, and says to build that stage through the Agent
  Manager's Claude Code session, which works in any language.
  - It is said before a model call: a project whose code has no Python file
    stops the run at its first stage with the languages it does have (an
    empty project, or one with some Python, still goes to the builder).
  - A failed stage offers **Build with Claude Code**: the Agent Manager opens
    on its Claude Code session with the stage written out as the task, for
    the person to read and start. **Mark built** then says the stage is
    built, so the stages that need it can build next.
- **A stage caught mid-build no longer sticks.** A stage saved as drafting or
  gated when the server stopped stayed that way for good, since nothing
  walks or revises those states. Loading the roadmap now puts such a stage
  back to pending, unless a live run is working on it.
- **The Agent Manager's snapshot leaves out what the project ignores.** It
  counted every folder bar dot, build and dependency folders, so a data
  folder git ignores could put the tree over the 300 MB cap, and the refusal
  named neither the folder nor a way past it. The snapshot now leaves out
  what `.gitignore` names (asked of git, so every rule applies) and what
  `.vibegraphignore` names (`src/server/snapshot_scope.ts`). Over the cap, the
  refusal names the largest folders and the `.vibegraphignore` line that
  leaves one out. The review lists what the snapshot left out, since Reject
  leaves those as they are.
  - The comparison after the run walks the scope the snapshot was taken
    under, so a run that edits `.gitignore` cannot make an ignored folder read
    as added, which Reject would have deleted.
  - A file over 2 MB at the start was read as "added" if the run shrank it,
    and Reject deleted it. It is now left alone; a file the run grew past
    2 MB reads as modified, not deleted.
  - Reject also removes the folders a run created, once they are empty.
- **A decision in the GUI sends only what it changed.** Each Agree, Reject,
  ratify or rule edit re-sent the whole envelope, every file's IR included,
  and each tab then re-laid the project out and asked again for what new
  entry points might have moved: 83 to 154 s per decision on a large
  project, about 60 s of it sending the model to the browser. A broadcast
  that finds the files, threads and facts as they were at the last full
  send now carries only the stated parts whose content changed
  (`project-patch`: the plan, the roadmap, the run, the rules, the map, the
  observations; `src/server/envelope_send.ts`). A tab that connects still
  gets the whole envelope, and the next start shows the last one with the
  last patch over it.
  - The relative copy of each file's IR is made once per parse, not on every
    plan, rules or inbox read.
  - A decision re-applied the stated architecture twice, each a fresh walk
    for deployment files; it is applied once, with the deployment facts read
    once per derive (as they always were meant to be).
- **The Plan panel suggests the objective.** It had to be written cold in the
  GUI, while `plan draft --direction`, which reads the project's README,
  CLAUDE.md, HANDOVER.md, docs/ and recent commit subjects and proposes one,
  was reachable only from a terminal. "Suggest one from the project's
  documents" runs the same draft (one model call, the same quote gate,
  `src/server/plan_direction_run.ts`) as an app task: the objective waits
  under the plan's questions for Adopt, principles arrive as proposals.
  With no plan yet, the press starts one, saved only once the draft lands.
- **Agree all** in the Plan panel agrees every proposal in one revision,
  after one confirmation. A drafted plan arrives as dozens of proposals.
- **A pass says what it is doing after boot too.** The phase ("parsing 412 of
  1,128 files…") reached only the boot screen, so a pass started later by an
  edit or a restart showed "re-linking…" and, while walking and parsing,
  nothing. The toolbar chip now covers the whole pass and shows the phase,
  and a tab that connects mid-pass hears both.
- **The Plan panel says when git will not carry the plan.** A plan made in
  the GUI could live on one machine with nothing saying so. When git
  ignores `.vibegraph/plan.json`, the panel says so with the rule that
  ignores it; when it is not committed yet, it says that. `plan init` and a
  `plan observe` that starts a plan print the same note.
- **`.vibegraphignore`: a leading `/` anchors to the project root**, as in
  `.gitignore`. It was dropped, so `/data/` also hid every `src/data/`.
- **One compass, not two.** Plan and Direction both drew a compass. Direction
  (the toolbar's Skills button, its sheet and the Now strip) now draws a
  signpost, and the toolbar's Describe button a lightbulb, so the drafting
  compass means the plan alone.

### `/vibegraph-control`: VibeGraph beside the Claude Code chat

A Claude Code mod (plugin) that puts VibeGraph in a pane beside the chat:
Claude proposes, the person decides with one press, and the viewer follows
the conversation.

- **`vibegraph-knowledge init --mod [--windows]`** (`scripts/cli/init_mod.mjs`)
  installs it into the project's `.claude/skills/vibegraph-control/`, where
  Claude Code loads plugins, with `hooks/install.ts` naming this machine's
  node and CLI. With `--windows` the command lines go through `wsl.exe`,
  built by the same function as the Windows hooks (whose text is unchanged).
  The folder ignores itself in git. `--remove-mod` is a person's step;
  `doctor` says when the installed pane is from another version.
- **`/vibegraph-control`** opens the pane and tells Claude how to use it.
  - The **Inbox** tab lists each decision waiting for the person with Agree and
    Reject, which only a press can send. A press runs `inbox agree|reject
    --via pane --expect <stamp>` through the pane door, so the record says
    the person decided, through the pane.
  - The **Plan**, **Map** (one lens as an SVG; the boxes and edges as text
    where the surface draws no SVG), **Thread** (its contract) and **Rules**
    tabs show the rest, and **Open in VibeGraph** takes the viewer to the same
    place.
- **`mcp__vibegraph-control__show`** lets Claude show the person what is being
  discussed: the pane switches to it and the viewer follows (`show`).
- **The guard** refuses a tool call that would take a person's step: `inbox
  agree|reject` typed as a command, the pane's marker, or removing Claude's
  marks. The agent doors (`plan edit --as agent`, `constraints add --as
  agent`, `constraint propose`) pass. A speed bump, said as one: a script
  written to disk and run later is not this session's tool call.
- After Claude proposes through the CLI or the MCP tools, the pane catches up.
- Claude Code's plugin API for panes is early access: `claude plugin
  validate` on the folder says what it reads.

Tests: test:mod-install (7), test:mod (4, under `claude plugin test`, with the
CLI stood in for: a press sends exactly the pane door's command line, the show
tool never decides, the guard refuses and passes, Svg only where a surface
draws it).

### The map as one SVG, and a thread's contract alone

What a Claude Code pane can draw is a static SVG and text; the map existed
only as the viewer's canvas and an HTML page drawn by its own script.

- **`architecture [<root>] --svg <lens> [--json]`** (`src/server/arch_svg.ts`):
  the lens as one SVG document, laid out and routed by the same functions as
  the viewer's map and `architecture.html` (the per-lens data is now one
  function, `archLensData`, and the HTML is byte-identical). Self-contained
  (concrete colours, its own background and light-mode style, no script or
  external reference), byte-stable, escaped. Over the pane's 131,072
  characters it leaves out edge labels, then draws the Bird's-eye lens, then
  no picture, saying which; a Markdown list of the boxes and edges always
  comes with it. Reads through the envelope cache and writes nothing.
- **`brief <entry> --contract`** prints the thread's contract alone.

Tests: test:arch-svg (4, snapshot `test/fixtures/arch_svg/views_demo.overview.svg`).

### Deep links into the viewer, and `show`

The viewer read nothing from its URL, and the one push from outside
(`vibegraph_set_selection`) selected a node: nothing could open a thread, a
panel or a map lens for you.

- **One grammar** (`src/shared/go_target.ts`): `thread:<id>`, a panel
  (`inbox`, `plan`, `rules`, `stack`, `agents`, `direction`, `models`,
  `board`), `map[:<lens>[:<box>]]`, `box:<id>`, `rule:<id>`, `brief`,
  `file:<path>`; as a URL fragment, `#go=thread&id=…`. Malformed targets are
  refused, never coerced.
- **The page follows a link** (`src/webview/panels/useGoLinks.ts`): the
  fragment when it loads or changes, the server's `navigate` message, a
  `vg-go` event; routed through the handlers chips already use, and applied
  after the first envelope so the start view does not replace it. A map
  focus may now name a lens.
- **`POST /vg-navigate`** (`src/server/navigate_http.ts`) moves every open
  tab: refused from another web page (403), unless JSON (415), over 4 KB
  (413), malformed (400), or for a thread or file the project lacks (404,
  with the nearest names).
- **`vibegraph-knowledge show <target> [--ensure] [--open]`** and the MCP tool
  **`vibegraph_show`** take the same road; with no tab open, `--open` opens
  the browser on the deep link. `show --list threads|sheets|lenses`.

Tests: test:go-target (4), test:navigate (3, the built server), test:e2e-go-links (2).

### One viewer per project: `view --ensure` and `view --stop`

`view` always started a new server, so anything that opens the viewer for
you (the coming Claude Code pane) would have started one each time.

- **`view [<path>] --ensure [--json]`** (`scripts/cli/view_ensure.mjs`): the
  viewer already serving this project, found by the record a viewer leaves
  beside the project's cache (never in the project) and confirmed by asking
  the port what it serves, or by asking the next 20 ports; else a new one,
  started in the background with its output in `viewer.log` beside the
  record. Prints the URL (with `--json`: url, port, pid, whether it started).
- **`view --stop`** stops only a viewer `--ensure` started that still serves
  this project; one started in a terminal is stopped there.
- The foreground `view` writes the same record while it runs.

Tests: test:view-ensure (3, against the built server).

### A decision pressed in a Claude Code pane, and who decided on every record

The first step of `/vibegraph-control` (a VibeGraph pane beside a Claude Code
chat, where Claude proposes and the person decides with one press).

- **The pane door** (`scripts/cli/actor.mjs`): `inbox agree|reject <id> --via
  pane` with `VG_DECISION_VIA=pane` in the command's environment is a person's
  decision with no terminal attached, which is how the pane runs it. Either
  half alone is refused, and Claude's mark (`CLAUDECODE`,
  `CLAUDE_CODE_ENTRYPOINT`) refuses even both.
- **Decided on what was shown**: every inbox item carries a `stamp`; `--expect
  <stamp>` refuses an item that changed since it was listed. `inbox --json`
  names the person; `--json` on a decision prints the results.
- **Who and the door on every decision**: the command line passed no `who` at
  all, so a rule ratified or a rule change accepted from a terminal recorded
  nobody, and a brief, claim or direction decision recorded "a person". Now
  each record says who and `via` (`pane`, `viewer` or `terminal`): the plan
  changelog, a rule's changes, a scope's and a spec's `ratifiedBy`, the groups'
  `ratified`, a skill's ratifier, the Brief's history, a claim's and a
  direction rule's `decided`. All fields are additive.
- A decision builds the code's map only when its kind needs it (groups,
  regroup, the Brief, sensors, direction).

Tests: test:inbox-door (4, the real CLI with no terminal and no test escape).

## 0.42.0 (2026-10-25): untrusted input by caller, exposure, one finding format, waivers bound to a test

### Test runners that run what VibeGraph does not read

The same review: vitest picked up compiled tests under `build/`, while
VibeGraph's discovery listed only the `src/` ones.

- **`src/server/test_runners.ts`**: per package, vitest and jest are found
  (named in `package.json`, or their config is there) and their globs read
  from the config's literal lists (`test.include` / `test.exclude`, a spread
  of `configDefaults` included; `testMatch` / `testRegex` /
  `testPathIgnorePatterns`), else the runner's documented defaults. Only the
  files the walk did not read are tested against them: the skipped folders
  (`build/`, `dist/`, `out/`, `target/`, `.vibegraphignore`) and the
  deferred files. A list the config computes, a function config or a
  workspace of projects is said, never guessed. Zero tokens; 4 ms on this
  repository's 44 manifests.
- **In the coverage ledger** (`coverage.md`, the export README, the
  architecture page, `coverage`): "vitest in `apps/site/` (its default globs)
  runs 1 file under `apps/site/build/`, a folder the walk skips", so a
  contract's Tested by is not read as the whole of what runs.

Tests: test:test-runners (6, fixture `test/fixtures/coverage/runners_demo`).

### Group labels say what the members do

The same review: a whole web app with several identities was labelled
"runs as $SOME_CONFIG_PATH", the first identity the code showed.

- **`src/shared/arch_fact_label.ts`**: a fact label leads with what its
  members do, from their family (web app, MCP server, HTTP API, scripts, a
  listening script is a server); "runs as" only when every member shows the
  same ONE identity, several are counted ("web app · 2 identities · package
  apps/site"). A variable given by the file that created the identity is how
  it is handed over, not a second one.
- **The regroup** (`arch_regroup.ts`) groups by identity only for a box with
  one; **`plan_observe`** proposes a principal only for one, and notes the
  boxes with several.

Tests: test:arch-regroup (5; the three pinned labels updated with the reason).

### A rule waived at one site, bound to a test

The same review: a library spec's rule said not to depend on an
undocumented option, and a fix depended on it for a defensible reason, with
a test that pins the library's behaviour. The only choices were to drop a
good rule or live with a permanent violation.

- **`constraints waive <id> --at <offender> --reason "…" --test <file>
  [--dep <pkg>,…]`** (`src/server/rule_waivers.ts`,
  `scripts/cli/rule_waive.mjs`): the site must be one `check` names today;
  the waiver stores the person's reason and a pin, the test file's content
  hash and the named dependencies' versions (lockfile, then manifest, then
  `requirements.txt`). Recorded in the rule's history. A person's step;
  `unwaive` is not, because it makes the rule stricter.
- **`check`, the hooks and the Rules panel apply it** (all three read
  `checkStatedRules`; the work-run pre-checks and the in-band MCP edit check
  do not yet, and still report the site): a waived site
  leaves the offenders while its pin holds and the reason says so; when the
  test changes or disappears, or a pinned dependency moves, the site is
  reported again with why, until it is waived again. A waiver never covers
  a site it does not name.

Tests: test:rule-waivers (7, fixture `test/fixtures/rules/waiver_demo`).

### Declared, deployed and running, compared

The same review: the architecture said a process listens on 3542, no deploy
workflow started it, and the host had it bound to every interface. Each fact
was available and each disagreed with another; nothing compared them.

- **`vibegraph-knowledge host`** (`src/server/host_observed.ts`,
  `scripts/cli/host.mjs`) reads the host with read-only status commands
  (`ss -ltnp`, `pm2 jlist`, `systemctl list-units`, `docker ps`), only when
  a person runs it, never in the pipeline or a hook. `--from <dir>` reads
  their saved output, so a host can be compared away from it.
- **Compared with** what the code starts (the listener facts) and what the
  committed deploys start (pm2 and systemctl in workflow steps, ecosystem
  apps, compose services). It finds a listener bound wider than its
  configuration says (HIGH), a process no committed deploy starts, a process
  that has run since before its code last changed, and a declared process
  that is not running (each review).
- The observation is kept in `.vibegraph/host.json`, which git ignores (it is
  runtime data). It is a findings producer (`drift`), so `findings` and the
  prompt hook carry what the host was last seen doing, with when.
  `SECURITY.md` says what the command runs.

Tests: test:host (saved outputs in `test/fixtures/trust/host_outputs`;
nothing in the test runs a host command). test:local-guard's ignore list
gains `host.json`.

### Shared state keyed by the wrong thing

The same review: every signed-in user of a chat shared one server-side
conversation. The handler verified who was calling, one call before it
looked the conversation up in a module-level Map, keyed by a `sessionId` the
client sent, which defaulted to `"default"`. Nothing related a verified
identity to the state a request reads and writes.

- **The check** (`src/server/keyed_state.ts`): shared state (a module-level
  Map, Set, cache or plain object, which outlives a request) read or written
  in a function where a verified identity is in scope, keyed by a constant
  or by what the request sends instead of by that identity. An identity is
  the result of a session read, a token check or the project's own gate
  (`gate…`, `auth()`, `current_user()`, a guard by name). It is a
  cross-tenant leak candidate, HIGH in `findings` and in the prompt hook,
  with the rule that would keep it. It is name-based: a key built from the
  identity a few hops away reads as not.
- **Egress, one more fixed origin**: a URL whose origin is a name the caller
  does not reach (`${API_BASE}/devices/${id}`) cannot be sent elsewhere, so
  it is not an egress finding. The dataflow cache pass is 4.

Tests: test:keyed-state (fixture `test/fixtures/trust/keyed_demo`: the
shared conversation, a map keyed by the identity, a public cache with no
identity, a Python handler). On the bundled examples and fixtures, zero
keyed-state findings, and the one false egress finding is gone.

### One finding format, and risks before descriptions in the hook

The same review: the analyses each produced good facts and the consumers read
them apart. The prompt hook ranked threads by name match and fitted
contracts to a length limit, so a risk could lose to a description. A
contract's untrusted-input section was a list section the fitter could drop
whole.

- **One record** (`src/shared/findings.ts`): a subject (file, node, the
  threads it is on), a severity, a title, evidence lines, and the rule a
  person could state to keep it. Producers so far: untrusted input reaching a
  sink, a server exposed and unguarded, and a route or tool no test reaches
  (info). `scripts/findings.mjs` gathers them; `vibegraph-knowledge findings`
  prints them (exit 1 on a high one).
- **The prompt hook sends open findings first**: for the threads a prompt
  names and the threads those reach, worst first, once per session (again
  after a compaction), before any contract text. A keyword guess gets none.
- **A contract's untrusted-input section is never cut** for the inline
  limit, like its header and closing block.

Tests: test:findings (the adapters, the hook's order and once-per-session,
the fitter). test:hooks unchanged.

### A tool the model chooses is still a known set

The same review: the only "a thread calls an MCP tool" hop on a real
codebase was a unit test naming one tool literally. The chat, where the
model picks the tool, the presets that take a tool's name from a config, and
the batch runs were all unlinked as runtime dispatch.

- **Dispatch over a known set** (`src/server/tool_dispatch.ts`): a `callTool`
  whose name is not a literal becomes a `tool` hop to every tool it may
  reach, marked `dispatch`. `model` when the name is the model's choice
  (`toolCall.function.name`): every tool on the server the client connects
  to, "the model may call any of these". `config` when the name is a property
  of a config entry (`stage.tool`): the literal values that property takes in
  the project's literal tables. `computed` otherwise.
- **Which server**: the one the client's stdio transport starts. Its `args`
  name a script, built output is matched to its source
  (`server/build/index.js` → `server/src/index.ts`), and the registrations
  are read in that file and everything it imports. When that is not
  resolved, the note says whether the project has one MCP server or several.
- Each target is a real edge, not a resolution gap; the thread contract reads
  `ANY OF (the model chooses): …`.

Tests: test:tool-dispatch (fixture `test/fixtures/trust/dispatch_demo`).

### Who can reach each server, and what guards it

The same review: an MCP server's HTTP transport defaulted to every interface,
opened CORS to any origin and had no authentication, and VibeGraph said only
that the process "listens". Nothing recorded who can reach a listener, what
runs before its handlers, or what those handlers reach.

- **Listener facts** (`src/server/listeners.ts`): each server a program starts
  (Express, Fastify, Node's `http`, Hono, Bun; Flask, uvicorn, aiohttp,
  `http.server`, FastMCP over HTTP), where it binds, the middleware it mounts
  in order, its routes, CORS, an MCP HTTP transport, and what the threads
  through its file reach (a database, a subprocess, the filesystem, the
  network). The host comes from the listen call, followed through the
  resolver to every value the code and the deploys give. When no host is
  given it is the framework's documented default: Node binds every interface.
- **What guards a route**: a guard mounted before it, one in its handler list,
  one called in its body, or a decorator (`@login_required`). A guard is
  recognised by name, by a ratified spec's `guards: ["auth"]`, or by a stated
  calls-through rule's guard, which is how a project names its own gate.
- **One check** (`src/server/exposure.ts`): a server exposed beyond loopback,
  whose handlers reach something privileged, with no authentication guard
  before them. It is HIGH when no route is guarded and review when some are,
  and when the code's default host and the deploy's disagree it says so.
  `vibegraph-knowledge exposure` (exit 1 on a high finding), `exposure.md` in
  the export, and the `/vibegraph-security` skill points at both.

Tests: test:exposure (fixture `test/fixtures/trust/exposure_demo`: an MCP
transport whose host depends on the deploy, a server guarded globally, one
guarded on some routes, one on loopback, Flask with and without a login
decorator, a project gate only a stated rule names).

### What value a configured name has: one resolver

The same review: a server's launch command, its bind host and its port all
came from the environment. VibeGraph read the env files and deploy workflows
but never put their values back into the code facts. So the code's
`0.0.0.0` default, which disagreed with the `127.0.0.1` a deploy step wrote
into `.env`, went unnoticed, and launches whose program only configuration
names stayed "the code does not say".

- **The resolver** (`src/shared/bindings.ts`): a name's possible values,
  each with where it comes from: the code's default at each read, and every
  declaration that sets it. When they disagree, that is said: which one a
  running process gets depends on what its deploy sets.
- **Each frontend records a literal default** (`envReads.default`,
  field-additive in the IR schema): `|| "0.0.0.0"`, `?? 3542`,
  `getenv("PORT", "8080")`, `${HOST:-localhost}`.
- **Declarations keep a value, narrowly** (`src/server/env_declarations.ts`
  `keptValue`): only for a key that says where something runs or connects (a
  host, a port, a URL, a command), only a literal, with a URL's credentials
  cut out, never a secret-shaped key or a token-shaped value. A `.env` file
  is still never read. A heredoc a deploy step writes into a file
  (`cat > server/.env <<EOF`) is read as that file's declarations, where its
  lines had read as step variables.
- **Consumers**: `configuration.md` lists the values and the disagreements; a
  launch whose program comes from the environment is resolved from its
  configuration (`from: "configured"`), and one nothing committed sets says
  which name the deploy decides.

Tests: test:bindings (fixture `test/fixtures/trust/config_demo`; no `.env*`
file in it). test:configuration-coverage's "names only" now reads "a value
only for a where-key", with the reason. The bash and polyglot snapshots
regenerated: five `default` fields, nothing else.

### Where it does harm: sinks by role, and specs that add them

The same review: the untrusted-input pass knew a shell, SQL text and eval. A
tool handing a model-chosen URL to `fetch` (it can reach the LAN, or carry
data out in the query string) and markdown that loads every image it names
were invisible, and the library specs that knew which argument does what were
not connected to the pass.

- **The role table** (`src/shared/sink_roles.ts`): one vocabulary of what an
  argument does when it arrives (`sql-text`, `shell-command`, `exec-args`,
  `eval`, `egress-url`, `fs-path`, `render-markup`, `redirect-location`,
  `state-key`), and rows for the calls, assignment targets
  (`el.innerHTML = …`) and components (a markdown component's children) that
  play each. New findings: the URL of an outbound request, a filesystem path,
  markup a browser renders, a redirect's location. Each finding carries its
  role.
- **Cleaned for a role, not in general**: `path.basename` and
  `secure_filename` make a value safe to open and do nothing for a shell;
  `DOMPurify.sanitize` makes it safe to render. A URL whose origin the code
  writes (`"https://api.example.com/…" + id`) cannot be sent elsewhere, so it
  is not an egress finding; a redirect to a literal on-site path is safe too.
  A markdown component with an `img` override or a URL transform is safe.
- **A model's reply is a source** (`choices[0].message.content`,
  `output_text`, `content[0].text`): it carries whatever the model was given
  to read.
- **A source written in the sink's own argument** is found
  (`redirect(request.args.get("to"))`), in a function that holds no other
  tainted name. Before, only a value assigned to a name first was followed.
- **Second-order input is named** beside a finding: when the sink's value is
  also read from a database row or an API response, the finding says from
  where. A finding had named a command-line argument as the source of a
  value that was really a field of an API response.
- **Specs add rows.** A software spec's operation may say which argument plays
  which role (`args`), that it registers a callback a caller fills
  (`callback`), and what calling it guards (`guards`). The drafting prompt
  asks for them, and the validator checks them. A ratified spec's operations
  become rows of both tables (`src/server/software_roles.ts`), matched by
  method name in a file that imports the spec's package; a draft adds none.
- **Spec checks aimed at `*.query` are no longer dropped.** The gate compared
  a target's last segment with whole operation names (`Client.query`); it
  compares method names now.
- Inline callbacks that share one flattened scope are labelled together,
  where the first registration's name had been given to all of them.

Tests: test:sink-roles (fixture `test/fixtures/trust/sinks_demo`, TypeScript
and Python, every role with its safe counterpart; a spec's rows on a library
no table knows). test:dataflow and the TypeScript snapshot suites unchanged.

### Who calls it: untrusted input by caller, not by framework pattern

A field review of an MCP server found that `dataflow` saw nothing on the
server's tools: the free-SQL tool passed the SQL a model wrote straight to
`client.query`, the clearest SQL-text sink in the codebase, and was not a
finding. Two causes. A tool handler's arguments are destructured
(`async ({ sql }) => …`), and the pass read a destructured parameter as no
name at all. And sources were a fixed list of framework patterns, so a
model's arguments, a socket's message or a queue's message were not sources
unless their text happened to match one.

- **The caller-trust table** (`src/shared/caller_trust.ts`): each row is a
  kind of entry point, callback registration or decorated function, with who
  calls it, whether that caller is trusted, which parameters carry its
  input, and the documentation it rests on. A model is an untrusted caller:
  any text it has read can steer its arguments. Rows cover MCP tools (both
  SDKs' spellings), routes (named and inline) and middleware, Workers
  (`fetch`, `queue`, `email`; a scheduled tick is trusted), WebSocket and
  Socket.IO messages, `postMessage`, Slack, Discord and Telegram bots, AMQP,
  Kafka, SQS and BullMQ consumers, AI SDK, OpenAI Agents, LangChain and
  Anthropic tool helpers, click and typer commands, and Python's
  `@mcp.tool()`, `@tool`, `@function_tool`, Celery tasks, Slack and Discord
  handlers. A callback row counts only when its file imports the module the
  row names. Value patterns live in the same table, now with argparse's
  `parse_args()` and a chat completion's `tool_call.function.arguments`.
- **Every finding names its caller** ("sent by a language model"). A command
  line is the operator's, said as such: trusted while only a person runs it.
- **Destructured and typed parameters** bind every name they hold
  (`{ sql }: { sql: string }`), across calls too (`paramNames`).
- **The TypeScript IR keeps what a callback receives.** A registering call
  records its inline callbacks' parameters (`callbackParams`), and a
  function-valued property of an argument object (`tool({ execute })`) is a
  function of its own (`callbackOf`). The second produced no node at all
  before, neither the function nor its calls. Both fields are additive; no
  snapshot moved. Reachability treats such a function as used.

Tests: test:caller-trust (fixture `test/fixtures/trust/callers_demo`: eleven
callers in TypeScript and Python, and an in-process event, a `Map.get` and a
cron tick that must not count). test:dataflow unchanged.

### Three fixes from a field review on a monorepo

- **No full pass after a decision.** The file watcher asked only
  `.vibegraphignore` and a file's kind, so the `architecture.html` VibeGraph
  rewrites under `.vibegraph/knowledge/` after each ratification read as a
  changed page, and the viewer re-ran a full pass (minutes on a large
  project). A `.js` under `node_modules/` or in build output did the same.
  A change is now the project's only where the walk would read it
  (`walkVisits` in `src/server/source_walk.ts`, the walk's own rule). A
  decision made in the viewer also no longer sends the whole envelope twice
  (the 700 ms poll on the stores saw its own write).
- **Git paths in a monorepo.** `git status --porcelain` and `git show
  --name-status` print paths from the repository root, while VibeGraph keys
  files from the project root. In a project that is a folder of its
  repository, `affected --uncommitted` read every changed file as "not
  parsed", and the post-edit hook chose its files from the same delta.
  `scripts/git_paths.mjs` re-roots every git delta. A file outside the
  project is counted and left out, and `affected` says how many.
- **Decisions git does not carry.** A project that ignores all of
  `.vibegraph/` keeps its ratified rules, specs, groups and Brief on one
  machine: a pull request cannot carry them and `check` in CI has nothing to
  check. `doctor`, `init`, `check` and the setup guide now name the stated
  files git ignores (with the rule that ignores them) or has never seen
  (`src/server/stated_files.ts`, the list a hooked run snapshots).

Tests: test:watch-scope (the built server; red on the prior commit for all
three kinds of write), test:git-paths, test:decision-sharing.

### A tab that outlives its server, and a Brief that went round in a loop

Reported from use: VibeGraph started on a new codebase, and the tab already
open showed the previous codebase's Brief; briefing then went round in a loop.
The page's socket reconnects by itself to whatever server holds the port, and
the Brief card asked for its state once, when it mounted. So the map moved to
the new project and the card kept the old one. Its "Draft it" (drawn from the
old project) ran the new project's groups proposal instead. After that, every
"Draft it" was refused because the proposed groups waited, and the button
stayed on offer.

- **Each connection names its project** (`src/server/server_hello.ts`). A tab
  that reconnects to a server holding another project reloads, because every
  panel's state belongs to the project the page was loaded for. A reconnect
  to the same project holds what was pressed while away until the server
  answers. The panels that ask for their state only once (the Brief card, the
  investigation board, the project direction) ask again, and forget any wait
  on a reply that went to the old socket. The bridge moved to
  `src/webview/bridge.ts`, re-exported from `types.ts`.
- **A draft press names the step its button showed.** The server refuses one
  whose step has moved ("Draft it" when the groups come first, or "Propose
  groups first" when they are settled or waiting) and sends the card its state
  again (`stepMoved` in `src/server/brief_groups_first.ts`). The setup run and
  the CLI name no step and are not checked.
- **While proposed groups wait, the card offers no draft that can only be
  refused**: it offers "Draft now, skipping the groups" beside the note saying
  where the groups are decided. The card now sits below the proposal bar,
  which publishes its edge as `--vg-proposal-bar-bottom`; an open card had
  covered the bar's summary.

Tests: test:e2e-brief-reconnect (its own servers on one port: project A briefed,
B started in its place, then B restarted mid-draft; red on the prior commit at
the reload), test:brief-groups-first (`stepMoved`).

## 0.41.0 (2026-10-23): rules checked against the code, what was not read, services from evidence

### Every written rule accounted for, and ratified rules that survive a re-init

Rules a person wrote down were dropped by ranking, caps and filters, and
nobody was told: a "Rules" section of CLAUDE.md weighed what a docstring
weighed, a draft round always showed the same top 25 sentences, re-running
the setup forgot ratified rules, and `loadConstraints` dropped an entry it
could not read in silence.

- **Tiers** (`src/server/rule_sources.ts`): a rule section of CLAUDE.md or
  AGENTS.md is read first and never cut by the score threshold; then the rest
  of the prose; then module headers and docstrings.
- **The rule-coverage ledger** (`src/server/rule_ledger.ts`,
  `constraints ledger`): every rule sentence of a tier-one section gets an
  outcome: ratified as cN, proposed as cN, merged into cM, shown to the next
  draft, queued behind a round's cap, or out of reach (it names nothing
  parsed; such sentences were dropped before anyone saw them). A sentence a
  docstring repeats is named once, with where else it is written. The setup's
  rules step says it in one line.
- **Caps queue instead of discarding**: a draft round is shown the 25
  sentences no rule covers yet, so the next round reaches the next ones.
- **Folders and packages qualify**: a dotted package (`app.net`) is its folder,
  and a folder is an allow-list in a suggested check ("only `lib/db/` imports
  `sqlite3`" gets `import-only` on that folder); the dossier now shows the
  model the check a harvested sentence fits.
- **Re-initialisation**: each save keeps the ratified rules in the project's
  cache folder (`src/server/rule_backup.ts`; a hand-kept copy beside
  constraints.json is read too), and `constraints restore` offers back the
  ones constraints.json no longer holds (`--all` / `--take` to put them back;
  a person's step). With no rules and some to restore, the setup asks for that
  first.
- **What could not be read is named**: `droppedConstraints` lists each entry
  this version could not read, with why; `check`, the ledger and the setup
  say so (the file keeps them, as before).

Tests: test:rule-ledger (6, `test/fixtures/rules/written_demo` in Python and
TypeScript: five written rules, one folder-level, one naming nothing parsed,
one repeating a docstring).

### One place for everything kept outside the project, and hooks that carry it

The envelope cache, the server's cache and the Python dependencies each had
their own precedence, and the Claude version check wrote to a hard-coded
`~/.cache`; hooks pinned only the Python, so keeping the cache inside a
project meant editing every hook command by hand, and re-running the setup
undid the edits. One resolver now (`resolvePaths` in `scripts/cache_dir.mjs`),
with one precedence: the project's `.vibegraph/config.json` `cacheDir`, then
`VG_CACHE_DIR`, then `$XDG_CACHE_HOME/vibegraph-knowledge`, then
`~/.cache/vibegraph-knowledge`. It returns the envelopes, the server cache,
the Python dependencies (`VIBEGRAPH_KNOWLEDGE_HOME` still wins) and the Claude
version file, and every caller uses it. A directory `VG_CACHE_DIR` names keeps
the layout it always had, so no cache, hook record or lesson moves. Installed
hooks pin every one of these variables that is set, and a re-install keeps
what an earlier one pinned; `doctor` prints the effective paths and where the
cache root came from. Tests: test:resolve-paths (4: with `VG_CACHE_DIR` set,
setup, hook install and the Claude check write nothing under `~/.cache`, and a
re-install from a shell without it keeps it in every hook).

### A failed model call says why, and what fixes it

An expired Claude login made several setup steps fail one after another with
"the model returned nothing — claude exited 1: Failed to authenticate…", and
the fix was offered on some paths only. One table
(`src/shared/model_failure.ts`) classifies a failure from what the CLI said,
on stderr or in its JSON `is_error` result, into a kind with its remedy:
**auth** (log in again with `/login`, or set `CLAUDE_CODE_OAUTH_TOKEN`),
**not-installed**, **rate-limit**, **timeout**, **bad-output** and **exit**.
The server's runner records it once (`src/server/model_failure_state.ts`),
and every caller that reported "the model returned nothing" (classify, the
software spec, the groups, the Brief, rules, node scope) now says the kind
and the fix; the command line's spawn uses the same table. Before a setup run
that spends, one short model call checks the model works: if it fails, the
steps that need the model are held back and listed once with the reason,
instead of each failing, and the steps that need none (the direction census)
still run. Tests: test:model-failure (5, with a stub `claude` whose login has
expired).

### Variables a platform sets are not undeclared configuration

The environment census listed `GITHUB_ACTIONS`, set by GitHub's runner,
beside genuinely undeclared project variables, so a rule that every variable
read is declared could never pass. A data table of platform-provided names
(`src/shared/platform_env.ts`: GitHub Actions, any CI runner's `CI`, GitLab,
CircleCI, Travis, Buildkite, Cloudflare Pages, Vercel, Netlify, Fly.io,
Render, Railway, Cloud Run, Kubernetes, Claude Code; each row from the
platform's own list, and it can grow) marks a variable "provided by
<platform>" and keeps it out of `undeclared` everywhere the census is read:
`configuration.md`, each contract's "Configured by" line, the GUI's insight
chips and the Configuration lens. A credential (`_TOKEN`, `_KEY`, `_SECRET`,
`_PASSWORD`) is never platform-provided, whatever its prefix. Tests:
test:platform-env (3, `test/fixtures/env/platform_demo` in Python and
TypeScript: only `MY_API_KEY` is undeclared).

### A funnel rule is checked by what the funnel calls

A funnel's `wraps` listed every wrappable tool its file imported, cut to the
top-level package, so a module importing `http` for a cookie jar and making
its requests with `urllib.request.urlopen` read "wrapping http, urllib", and a
model checking "all HTTP goes through the funnel" could pick `import-only
http`: a check that passes whatever bypasses the funnel.

- **What the funnel calls** (`src/server/funnel_calls.ts`): `wraps` now holds
  the tools the funnel makes calls through that leave the project (a call the
  parser stamps with an effect; constructing an object is not one), and a new
  `calls` field holds each by full dotted name, read through the file's
  imports (`src/shared/call_names.ts`: `urlopen` after `from urllib.request
  import urlopen` is `urllib.request.urlopen`). A funnel whose calls no rule
  reads keeps what it imports, as before.
- **The default check, derived** (`src/server/funnel_checks.ts`): for a
  standard-library namespace, `callers-only` on each function that leaves
  (`urllib.parse` elsewhere is not a bypass); for any other package,
  `import-only` (a funnel often constructs a client and calls the instance, so
  importing the package anywhere else is the bypass). The funnel and any
  stated exception are allowed. The drafting gate gives a rule resting on a
  funnel this check when it has none, and replaces a trivial one; the prose
  harvest suggests it.
- **A trivial check is said**: a check on a tool the funnel imports but makes
  no call through is flagged on every `check` (`trivial` on the row) and on
  the rule's card, "Checked, but this check cannot catch a bypass", never
  counted as enforcement.
- External call facts carry the full name, so `callers-only` on
  `urllib.request.urlopen` matches however the import was spelled.

Tests: test:funnel-checks (6, `test/fixtures/funnel/funnel_demo` in Python and
TypeScript: each funnel imports two libraries and calls one function of one;
the derived check passes, then fails once a second module calls it);
test:rule-draft's dossier line now names what the funnel calls.

### Services behind programs, constants and deploy files, and names they must support

The boundary model ended at the first library call: `subprocess.run([binary,
…])` left through `subprocess`, a URL held in a constant was "unknown", and
deploy configs were not read, so the service behind a command-line client
vanished and a model filled the gap from the docs, sometimes on the wrong box.

- **The program a launch runs** (`src/server/process_launches.ts`, followed by
  `src/server/launch_args.ts`): a Python or TypeScript launch's first argument
  resolved from a literal, a constant, an env default
  (`os.environ.get("X", "gh")`, `process.env.X ?? "gh"`), a `which()` lookup,
  a parameter to the calls that fill it (`def sh(args)` called as
  `sh(["gh", …])`), an attribute to the construction that sets it
  (`self.binary`), or a factory to what it returns; three hops at most, and
  anything else is listed as unresolved with its text. The stack index records
  the program at the launching call (evidence `exec`) and the boundary leaves
  through it, not through `subprocess`; a helper whose callers run different
  programs decides nothing at its own launch, and each caller carries its
  program. An unknown program is still a program ("runs pagemaker"). `git`,
  `gh` and the platform CLIs gained roles in the shell's table.
- **Deploy files and workflows read as facts** (`infra_manifests.ts`): wrangler,
  Vercel, Netlify, Fly (and what each names), every workflow step, `run: |`
  blocks included. The architecture proposal can cite them. The manifest walk
  now honours `.vibegraphignore` (an archived copy's deploy files were read as
  current), and the inventory reads each deploy file and workflow whole, so
  the prompt's 400-fact cap can no longer drop a platform.
- **The service inventory** (`src/server/service_inventory.ts`, data in
  `src/shared/service_tables.ts`): every service with its evidence and what it
  is reached through, from programs, hosts a request names (directly or
  through a constant or env default), credentials a vendor's SDK reads, and
  deploy files and workflows. A host no table knows is listed as the host.
  `vibegraph-knowledge services`; the export writes `services.md`.
- **A name must be supported** (`arch_propose.ts`): the proposal prompt lists
  the services and what each is reached through, and a display name that
  names a service or program its node has no evidence for is refused with the
  reason ("names GitHub, which no evidence reaches through urllib").

Tests: test:service-inventory (6, `test/fixtures/services/svc_demo` in Python,
TypeScript and bash).

### VibeGraph says what it did not read, and reads JavaScript the evidence names

A file type outside the language table disappeared without a word: a page
whose whole app is one inline script, or the Worker that serves a site, was
never parsed while the output still read as complete. Three changes:

- **One walk** (`src/server/source_walk.ts`) for the server, the CLI and the
  envelope cache, which each had their own. It returns the files to parse and
  a **coverage ledger** (`src/shared/coverage_ledger.ts`) of every file it
  saw: read (with why, for a `.js` or a page), read and failed, not read with
  why, code no frontend reads (SQL, notebooks, Dockerfiles, workflows, other
  languages), folders skipped, and documents, data and assets.
- **`.js`/`.jsx` read on evidence** (`src/server/source_admission.ts`), never
  by extension alone: named by a run or deploy config (wrangler, Procfile,
  Vercel, Netlify, Fly, pm2, a workflow `run:`), by `package.json`
  (main, module, browser, bin, exports, scripts), imported by a parsed file
  or loaded by a page, a Worker (`export default { fetch }`), or a `#!` node
  script. Minified, bundled, vendored and compiled-from-`.ts` files stay out
  whatever names them. A web frontend nothing names (the system tier's
  text-scanned case) stays out too.
- **A page's inline scripts are parsed** (`scripts/frontends/inline_scripts.mjs`)
  as one module, everything else blanked with line breaks kept, so every
  node's line is its line in the page; the IR carries `embedded` (schema'd,
  field-additive). A page is read, never edited. A Worker's handlers
  (`defaultExportMember`, field-additive) and a page are entry points.

Where it shows: `vibegraph-knowledge coverage` with no files prints the
ledger; the export writes `coverage.md` and puts "Not analysed: N files, M
lines" on the README and `architecture.md`; the map legend says it; the setup
gains an optional first step, "What VibeGraph did not read". A project with
no admissible `.js` and no page sees the same IR as before. Also:
`test:lang-audit` had been red since two genuinely Python-only rules arrived
(Python module resolution, Python package manifests); they are now
allowlisted with their reason. Tests: test:coverage-ledger (8, a synthetic
Python and JavaScript site in `test/fixtures/coverage/site_demo`);
test:languages updated (`languageForPath` names the frontend that reads an
admitted `.js`; the walk still never reads one by extension).

### A drafted rule's claims about the code are checked before it is stored

A model drafting rules from the architecture wrote what the code does as
prose, and the gate stored it unread: "the nightly job runs only these two
scripts" for a script that runs more, "writes only the `codes` field" for a
function that also writes others, "this folder never touches the
network" over a folder with one networked module. A rule now carries typed
**claims** beside its sentence (`src/shared/rule_claim_types.ts`): runs-only,
writes-only, imports-only, never-calls, reaches. Each is decided against the
code before the rule is stored (`src/server/rule_claims.ts`, the gate in
`src/server/rule_draft_claims.ts`):

- **verified**: kept as a check clause `{rule: "claim", …}`, so `check`, the
  hooks and the Rules panel decide it again after every edit;
- **contradicted, with what the code shows**: the rule's sentence is
  rewritten from the code, and the clause keeps what the model said (`was`),
  shown on the card as "Corrected from the code: Claude said …; the code
  shows …";
- **contradicted over a folder**: the scope narrows to the files that keep
  it, and the files that break it are named;
- **contradicted, with nothing the code can correct**: the rule is refused;
- **unverifiable**: the rule stays prose and the card says what could not be
  decided. It is refused when its own reason names a file its claim leaves
  out.

A sentence that says what the code does ("only", "never") with no claim and
no check is labelled "nothing checked it against the code". Rules already
stored are unchanged; the next draft gets the new prompt.

To read what a function writes, a Python assignment to a subscript
(`record["sources"] = …`, whose `name` is "?") now carries its target's
source text as `targetText` (field-additive, no version bump; node ids
unchanged; four snapshots regenerated, only the new field). Tests:
test:rule-claims (17, synthetic Python and TypeScript projects in
`test/fixtures/claims/`).

### A ratified software spec outranks a model's classification

A package's role decides whether it is a box on the architecture map and of
what kind, so it shapes the groups proposed around it. A ratified spec only
filled packages nothing else had named, so a `classify` answer (a model's,
unreviewed, which the setup runs first) kept its role after a person
ratified a spec saying otherwise. The order is now: a role a person stated
(a stack policy) > a ratified spec > the orchestrator's > a model's
classification (`src/server/stack.ts`). Tests: test:software (+2 checks, red
on the old order).

### A rule in plain words

The Rules panel's WHY showed the drafting gate's note ("proposed from the
architecture (claude:default); rests on crossing:1, crossing:3, …"), while a
drafted rule's real reason sat at the end of its text as "(why: …)". Each
card now reads (`src/shared/rule_readable.ts`; the stored rule is unchanged,
so a hooked Claude Code session still gets the reason with the rule):

- **why**: the reason, taken from the rule's "(why: …)", which leaves the
  title and the rule's text.
- **checked**: whether VibeGraph checks it, in words: "Not checked
  automatically: VibeGraph's map of the code has no definition of `X` and no
  call to it, so a check could only ever say it cannot tell. Claude Code is
  told the rule; no edit is blocked by it."; "Checked, and the code breaks it
  today: …"; nothing when its check row already says.
- **from**: the one sentence of the quoted source that the rule is about,
  without markdown, never the whole line or comment.
- In the fold ("Source, scope and history"): **source** ("Proposed by Claude
  from the project's architecture; you ratified it"), the scope, and
  **based on**, the facts it rests on in words ("3 hops between processes,
  tools.x, the module the calls go through") with the drafting model.
- A check proposed for a stated rule gives its reason the same way.

Tests: test:rule-readable (4, new), test:e2e-rule-draft (a drafted rule's
why, from, source and based-on in words; the undecidable one's "Not checked
automatically").

## 0.40.0 (2026-10-22): pick the setup's steps and run them; specs from private packages

### The setup guide: pick the steps, then one Run

"Run the next step", "Run all" and their confirmation are gone. Every step
Claude can take now starts selected, its chip highlighted; clicking the chip
takes the step out or puts it back (the plan, and the hooks, which are
installed from a terminal, are never in the run). What each selected step
will do is listed under it, including the docs link a spec is read from, and
the GitHub login tick box sits under the software step. One **Run** button
says how many steps and model calls it is, and takes them in the setup's
order, one at a time, streaming each in the working card. A step that waits
for you ("waiting for you") opens where it is decided from its status chip;
the hooks' chip shows the command. The run takes the selected steps
(`setup-run` `steps`; `runSetup({ steps })`), and none selected is refused.

Tests: test:setup-run (the selection run in the setup's order; none
selected), test:e2e-setup-welcome (every runnable step selected, the plan and
the hooks never; a chip out and back in, Run's count following it; Run with
the rules left out runs the rest and never the rules; a waiting step's chip
opens the Brief card).

### Specs from private packages: the installed README, and your GitHub login when you grant it

On a real project the setup's spec step failed with "could not read
https://github.com/<org>/<repo>: HTTP 404". The package was private, its
`repository` named a folder of a monorepo whose root has no README, and the
README it was installed with sat in `node_modules` the whole time.

- **The README installed with the package comes first** as a spec's docs:
  the version the project uses, read from disk (no network, no login).
  Only a `node_modules/<package>/README*` path the setup found is read this
  way; nothing else on disk.
- **A repository link names the package's folder** (`repository.directory`),
  and GitHub links are read through GitHub's API as raw text: a repository's
  README, a folder's README, or the file a link names.
- **Your GitHub login, only where you grant it.** A private repository answers
  404 without it. Claude Code reads one because it runs `gh` or `git` as you;
  VibeGraph never uses your login unasked. Grant it per owner, per project:
  the tick box in Run all's confirmation, the "Use my GitHub login … and try
  again" button on the step that needed it, or `vibegraph-knowledge setup
  grant github <owner>` (a person's step: refused from Claude Code; `setup
  revoke github <owner>` takes it back). The grant is kept under
  `~/.cache/vibegraph-knowledge`, never in the project. The token is read from
  `GITHUB_TOKEN` / `GH_TOKEN` or `gh auth token` when a granted owner's
  repository is read, goes only to `api.github.com`, and is never stored,
  logged or given to a model. `setup` lists the grant command beside a
  candidate whose docs are on GitHub.
- **An expired Claude login says what to do**: "log Claude Code in again:
  run `claude` in a terminal and type /login", naming the CLI VibeGraph runs
  (it can be another install than your editor's).

Tests: test:github-docs (6, new: links, a public read with no login asked
for, a private one naming the grant it needs and then read with it, the
token sent only to api.github.com, a monorepo package's installed README
read from disk and nothing else, the grant refused from Claude Code),
test:find-claude (+1). Checked on the reporting project: its package's
installed README is found and read (10 KB), its repository link now names
the folder, and with a grant your `gh` login reaches the private repository.

## 0.39.1 (2026-10-21): groups are proposed one way

### Groups are proposed one way, wherever you ask

Run all grouped a real project worse than the map's "Propose groups". They
were two different calls: the map's is the architecture proposal (the derived
map, the deployment files, the docs and the plan, with `match` rules a later
box joins a group by), while Run all, the Brief card's "Propose groups first"
and `brief codebase` used the Brief's own groups section, one line of
instruction with members and no rules.

- **Every path now proposes groups through the architecture proposal**
  (`arch_propose.ts`): the map's button, the setup's Run all, the Brief
  card's "Propose groups first" and `brief codebase` with no settled groups
  (which now prints the proposal and says `architecture --ratify | --reject`).
  The proposal waits in the map's proposal bar; the Brief waits for it.
- A Brief's own groups section (`brief codebase --only groups`) is unchanged
  and is still decided through the Brief.
- The Brief card hears when a groups proposal lands or is decided on the map
  or in the Inbox; it kept saying "no groups are settled".
- The setup's commands for a pending groups proposal are `architecture` and
  `architecture --ratify`.
- The wait message said "a proposed architecture wait for a person".

Tests: test:brief-groups-first (the groups-first draft is the architecture
proposal prompt, its rule kept, the Brief waits, `architecture --ratify`
settles it; a Brief's groups section still ratifies through the Brief),
test:e2e-brief (Propose groups first: the map's proposal bar, ratified on the
map, then the Brief). Checked zero-token on a copy of the reporting project:
the groups-first dry run is the architecture proposal prompt, with its
deployment facts and doc lines.

## 0.39.0 (2026-10-21): the setup runs from the app

### The setup runs from the app: "Run the next step" and "Run all"

The setup guide's "Go to the next step" opened the Plan panel for the
software step, where nothing could classify a package or draft a spec: those
were the map's Tools lens and the command line. A step Claude takes is now
RUN from the guide; only a person's decision opens a panel.

- **Run the next step** runs the setup's next step when it is Claude's.
  **Run all (N)** runs every step Claude can take now, in the setup's order:
  classify the packages no table knows, a spec for each software candidate
  from the docs link the setup found, propose the groups, write the Brief
  (once the groups are ratified), propose rules, and read the direction (no
  model call). Both list every model call first and run only on "Run them".
- **The run reads the setup again after each step** (`src/server/setup_run.ts`),
  so a classification that makes a package a candidate brings its spec into
  the same run. No action runs twice in one run, and none of a person's
  steps is ever taken: it ends saying what ran, what failed and why, and what
  waits for you and where.
- **One task the app follows** ("setup", tasks/guiTasks.ts): the working card
  in the guide, the bubble over the chat button, and it carries on with the
  guide closed.
- **A spec from its docs, in the app.** `software add`'s read, gate and save
  moved to `src/server/software_add.ts`, which the CLI now calls too, so the
  two cannot disagree about what a draft keeps. The app reads only the
  http(s) docs link the setup found on the server; a client never names a
  URL or a path.
- **"Go to the next step" goes to the setup's own step.** It followed the
  app's overall Next, which is the Inbox whenever a decision waits there (a
  groups proposal is one), so a groups proposal opened the Inbox, not the
  Brief card.
- The sidebar's Next for a software step Claude runs opens the setup guide.

Tests: test:setup-run (4, new: what can run now and what waits, a run that
reads the state after each action and never repeats one, one step only and
nothing to run, a spec read only from an http(s) link), test:e2e-setup-welcome
(Run all through a stub model that answers nothing: the census runs, the
model steps fail with their reason, the result lists what waits; the first
step offered as a run, cancelled without spending; a groups proposal opens
the Brief card), test:software (the CLI's add through the shared gate).

## 0.38.0 (2026-10-21): the plan comes after the setup

### The plan comes after the setup

The setup asked for "the objective and the project's principles" (a plan) as
its fifth step, and drew it amber, "waiting for you", on a project with no
plan, where nothing waited. On a codebase that exists the plan repeated what
the other steps give: the ratified Brief already says what the system is for
and reaches every session at its start, and the rules and the direction are
its axioms, read from the code and checked. A plan is the next piece of work.

- **The setup is now** software specs, architecture groups, the Brief, rules,
  direction (optional), hooks: five counted steps, where it was six.
- **A plan for what you build next** follows the setup and is not counted in
  it. It reads "optional" until a plan is started, "waiting" only when a
  proposal in it waits for you, and "done" once the plan has an objective
  (principles are the plan's own business now). The sidebar's Next offers it
  only once nothing in the setup is left, then "Start a task with Claude
  Code".
- `vibegraph-knowledge setup` prints it under "After the setup, not counted
  in it" (`[then]` when it is offered); the app's setup guide shows it below
  the same line, dashed; `/vibegraph-setup` no longer lists `plan draft
  --direction` among the paid steps it asks about up front, and offers the
  plan once, after the setup. An installed skill reads as out of date until
  `init --skill` refreshes it.

Tests: test:setup (+1: the plan offered only once every setup step is done,
then "start a task"), test:now-state, test:setup-welcome,
test:e2e-setup-welcome (the plan under its own line, optional), test:e2e-now
(2 of 5).

## 0.37.1 (2026-10-21): the setup offered to a project with its hooks installed

### The setup offered to a project with its hooks installed

- **Installed hooks no longer count as the setup started.** A project whose
  `.vibegraph` had been deleted to start again was never offered the setup,
  because `init --hooks` had been run on it earlier. Installing the hooks is
  often the first thing run on a project and says nothing about its groups,
  Brief or rules, so the offer now ignores them.
- **The side panel's setup line is a button that looks like one:** "Setup
  guide · N of M steps done", drawn as a chip beside the rules and direction
  chips. It was muted underlined text and easy to miss.

Tests: test:setup-welcome (installed hooks now leave a project new),
test:e2e-setup-welcome (+1: the popup opens on a project with its hooks
installed; red on 0.37.0), test:e2e-now (the button's text).

## 0.37.0 (2026-10-21): the setup offered to a new project, Claude's work seen while it runs, the Brief review fixed

### A new project is offered the setup

- **The app spots a project nobody has set up.** Pointed at a project with
  no groups, Brief, plan, setup or direction file, no software spec, no
  stated rule and no hooks (`src/server/setup_welcome.ts`), it opens a guide
  (`src/webview/setup/SetupGuide.tsx`) listing the setup's steps in the
  order `vibegraph-knowledge setup` and `/vibegraph-setup` use, each with its
  state, whether it asks Claude and whether you decide it. **Start the
  setup** goes where the next step is decided (a panel, or the Brief card on
  the map). **Set up from Claude Code** shows `npx vibegraph-knowledge init
  --skill`, `/vibegraph-setup` and the hooks command, each copyable. **Not
  now** sets the offer aside for this project, kept per person under
  `~/.cache` and never in the project; starting the setup sets it aside too.
  `VG_WELCOME=off` switches the offer off.
- **The sidebar's setup line opens the guide** at any time: "setup: N of M
  steps done" is now a button.
- **Opening the map from another view lost its request.** The task bubble's
  Open, for a Brief or groups task that finished while you were on another
  view, switched to the map and sent its request in the same moment, before
  the map existed to hear it: the map opened on whatever it showed last and
  the Brief card stayed shut. The request now waits until the map and its
  card mount (`requestMapOpen`, `src/webview/tasks/guiTasks.ts`).

Tests: test:setup-welcome (3, new: what counts as a new project, the offer
set aside per person and never in the project, the steps on the now-state),
test:e2e-setup-welcome (3, new: the offer, Not now across a reload, the
sidebar line, Start to a panel, and Start to the map from the thread list,
verified red without the kept request); test:now-state updated for the new
fields. The browser suites run with the offer off (`VG_WELCOME=off` in
playwright.config.ts), since every bare fixture is a new project.

### Claude's work in the app: seen while it runs, kept when a panel closes

- **One working state everywhere.** Drafting the Brief, proposing groups and
  proposing rules show the same card while the model works: the drafting
  glow and marching border, a shimmer on the title, the time it has run,
  and what it is doing now. The server streams the model's reply
  (`stream-json`, `src/server/llm_stream.ts`) into steps such as "the model
  is …", "thinking", "writing the reply: 2,400 characters" and "checking
  the reply against the facts". Only these app tasks stream; every other
  model call is unchanged. Reduced motion holds the card still.
- **A task runs to its end whatever its panel does.** The server owns each
  one (`src/server/gui_tasks.ts`, one of a kind at a time) and every client
  hears it. A panel that closes and reopens shows the task still running,
  or its result; the Rules panel's "Propose rules" no longer looks lost
  after the panel is closed.
- **A bubble over the chat button** shows a running task and, when it ends,
  what it found. Open takes you to where it is decided; ✕ dismisses it.
- **Proposed groups are shown as they arrive.** The Brief's groups-first
  step stored its group changes with the Brief, and the map drew none of
  them. They are now drawn dashed as they would be once ratified (the
  ratification's own function, on the copy the app is sent, never on an
  export), the proposal bar says so, and the boxes they hold are lit. An
  architecture proposal's groups are lit the same way.
- **Rules are not cut.** The panels clamped every bullet at two lines and a
  rule's header at 90 characters; the inspector cut a rule at 40 and the
  inbox at 140. Each now shows its whole text.

Tests: test:gui-tasks (4, new: the task registry, the stream read into
steps, the Brief's groups drawn before they are decided), test:e2e-rule-draft
(the panel closed mid-run, the bubble from running to done, the result in the
reopened panel, the rule's text uncut), test:e2e-brief (the groups dashed and
lit before ratifying), test:e2e-gui-design (its two-line clamp check is now a
no-cut check). One real call fed through the stream reader found that a
model's thinking can arrive without text; it now stays "thinking".

### The Brief review: judged against the whole map, and the topology before the plan

From a field report: after a re-brief in the app, nine claims read "rests on
the plan only … the code shows no such call", seven of them false, while
`brief codebase show` on the same Brief flagged three.

- **A thin map no longer passes for the map.** The app's model is derived
  after each pass from the threads, the stack index and the crossings. When
  thread extraction failed, the threads became an empty list. A failed
  stack index or zone pass was likewise swallowed. The model then held the
  store links the plan and topology declare, but none from the code. The
  Brief review was judged against that, and it was written over the
  exported `architecture.vibegraph.json` (5 links where the export held 55).
  - A failed extraction now keeps the previous threads.
  - Every failed pass is stamped on the model as `incomplete`, with the
    reason; so is a model with entry points and no threads.
  - An incomplete model is never written over the exported map (the server
    logs why).
  - The review says what it checked against: "checked against 60 store
    operations on the map: 60 read from the code". When the map is
    incomplete it says so, in amber, with the reason.
- **The project's topology outranks the plan.** A claim the topology
  declares as a feed was reported as resting on the plan only whenever the
  plan declared it too, because the plan's steps are read first and the
  first declaration won. A feed is now preferred, and is worded as evidence:
  "a feed chosen at run time, which the static reading cannot follow". A
  negative claim, and a main job left unstated, now name the source that
  declares them (the code, a recorded run, a ratified claim, the topology or
  the plan).
- **The card while a model call runs.** Drafting or re-briefing now shows
  what is running and for how long, in place of the disabled buttons. "All
  11 still true" read like a status of the draft; it now says what it does:
  "Mark the 11 stale lines still true".

Tests: test:brief-checks (+2: a topology-declared watch the plan also
declares is not "plan only"; the review's basis), test:system-map (+1: a
model with a failed pass says so and is not written over the export), all
three red on the prior commit; test:e2e-brief checks the basis line.

### The map fits the plan when you switch to it

Switching the architecture map from Real to Plan kept the Real map's pan and
zoom, keyed by lens alone. The plan alone is laid out in its own coordinates,
so on the Overview lens its tool column landed off the right edge, half cut.
The kept viewport is now shared only by views drawn in the same coordinates:
Real and Overlay keep your place, as before; Plan is fitted. test:e2e-plan
checks every planned card is fully in view after the switch (red on the prior
code: a card 78% in view).

### The pictures in the README and guides, current again

- Every screenshot is regenerated from the current app. The Arch and Diagram
  pictures, last taken in August with the old toolbar, are now generated too
  (on `examples/pump-wear`), and a new one shows the side editor.
- The generator copies only tracked files, so local state (a roadmap, manual
  seeds, untracked work) can no longer appear in a published picture. Two of
  its steps had stopped working: the Plan panel now closes as a sheet, and an
  Agent Manager run waits for Finish.
- The first command in the README and one in `CLI.md` ended their lines with
  `$ref` where the shell continuation `\` belonged.

## 0.36.0 (2026-10-21): rules proposed and measured, the setup in one order, hooks in under half the time

0.35.0 was cut in the repository but never published to npm, so on npm 0.36.0
follows 0.34.3 and carries both sets of changes.

### M1 — a rule's scope, picked from grouped, coloured chips

On a large project the "state a rule" form showed every tool the stack index
knows as one flat wall of grey chips (100+), threads were not offered at all,
and files were typed by hand. The scope is now picked from groups read from
facts the envelope already carries — a group with no facts is not drawn:

- **Architecture** — the map's processes (each scopes by its entry points) and
  the groups a person stated;
- **Threads** — entry points by kind and framework (routes per framework, MCP
  tools, programs, tests, public API);
- **Scripts** — shell, package and command scripts, and folders holding two or
  more of them;
- **Protocols** — tools a boundary leaves through, by role (HTTP, databases,
  model APIs, platform SDKs, MCP, queues, cloud, remote access) — role before
  origin, so `sqlite3` and `fetch` are a database and an HTTP client although
  they ship with the language;
- **Code** — the project's own funnel modules and its folders;
- **Libraries** and **Runtime** — folded.

Each chip is a toggle in its kind's colours (the kind table: processes teal,
stores blue, external services orange, modules purple, paths grey) with the
number of threads it alone reaches; a search box filters across groups; the
picked chips sit above the groups; and a live line says how many threads the
scope reaches — computed with the server's own routing predicate, now one
function in `src/shared/scope_route.ts` that `routeConstraints` delegates to.
The typed field stays, as an addition to what is picked. Docked panels (the
default since 0.35.0) lay their section nav out as a row on top: the 200px
column left a 520px sheet's content ~260px wide.

Tests: test:rule-scope-groups (6 — each chip's count equals the server's
routing for that scope), test:e2e-rule-scope (the groups, colours, search, the
live reach and the stored scope on the fleet example); test:e2e-stack's
prefill assertion follows the picked chip.

### M2 — "Propose rules from the architecture"

A button in the Rules panel and `constraints draft` — the ONE token-spending
step for rules (one model call per press; its usage says so). The harvest and
the direction census stay zero-token; they are inputs here.

- **What the model is shown** (`src/server/rule_draft.ts`, deterministic,
  capped, ~3,000 tokens on the fleet example): the architecture's processes and
  stated groups, the tools by role and which threads leave through each, the
  project's own funnels, the hops between processes, the configuration that
  fails silently when unset, the unguarded data flows, the top harvested
  sentences, the census's proposals and the plan — each fact with an id — plus
  the rules already stated (not to restate) and the scope vocabulary in the
  project's own spellings.
- **The gate** (`src/server/rule_draft_gate.ts`): a rule must cite fact ids it
  was shown or it is refused and listed "without evidence"; scope tokens the
  project does not spell are dropped, and a scope left naming nothing refuses
  the rule; a check is tidied (an empty list means absent), validated, then RUN
  against the code — VIOLATED is kept and labelled, UNVERIFIABLE is removed and
  said; a restatement of a stated rule (by text, or by the same check in any key
  order) is refused. Survivors are stored **agent-stated** with the facts in
  their note and a harvested sentence as their `cite`, and wait in "Awaiting
  you"; a rule's card now shows the sentence it was read from.
- `--dry-run` spawns nothing; `--reply <file>` gates a saved reply; `--prompt`
  shows what the model is shown.

**Live run** on the fleet example (`reviews/m-rules/DRAFT.md`): 105 s, $0.39,
12 rules proposed and stored, none restating the six stated ones, three
`import-only` checks passing; read by hand, seven real, four for a person's
judgement, one a change request. The run found three things now fixed: an
empty `forbid: []` refused a payload check (the prompt's own example showed
both lists), a payload check aimed at a route path rather than a function, and
the note cutting off the reason a check was removed.

Tests: test:rule-draft (5: the dossier pinned; the gate on a stub reply with
one good rule, one fabricated cite, one restatement, one undecidable check and
one scope naming nothing; a saved reply; key order; empty lists),
test:e2e-rule-draft (button → estimate → proposals awaiting you with their
evidence → refusals shown → Ratify).

### M3 — rule writing measured, and what the measurement fixed

Three writers (`/vibegraph-rules` from the prose, `constraints draft` from the
architecture, both) on three trees (the fleet example with its rules removed,
the same with its prose hints removed, the review's five shapes), scored by a
new `scripts/dev/score_rules.mjs` against gold rules and a bypass tree of
planted breaks (`reviews/m-rules/REPORT.md`). Every writer found the rules the
prose states; the architecture alone found 3 of 6 on the blind tree — the three
it missed are the reasons only a person holds. Fixed from the numbers:

- **`import-only` reported false violations on any project with a manifest.**
  `package.json` (or `requirements.txt`, `Cargo.toml`) was counted as importing
  every package it declares, so "openai is imported only in model/client.ts"
  read VIOLATED on code that kept it — in a verb that blocks edits, and in the
  map stack policies read. Import facts now come from parsed source files only.
- **The harvest suggests the scope a rule governs** (a funnel → every thread
  using it or its tool; a route → every entry serving it; a function → its file)
  and a funnel's import-only check. A prohibition with no check widens to the
  area a violation could be written in — it must be delivered before the edit —
  narrowed to the area the sentence names. Suggested scopes went from 0.35 to
  0.53 routing overlap with a person's. `constraints harvest` prints them;
  `/vibegraph-rules` uses them and writes "reason not stated" rather than
  inventing one.
- **A check for a stated rule that has none** can be proposed: the draft prompt
  marks such rules, the reply may carry `checks`, and a restatement that brings
  a check becomes a proposal on the stated rule instead of a refusal. Live: three
  checks proposed in one pass, one of them the gold rule's own.
- **`constraints draft` (and the button) refuse while 12 or more proposals
  already wait for a person** — one live tree reached thirty. `--force` overrides.

Tests: test:rule-harvest (+1), test:rule-draft (+3), test:constraint-grammar
(+1, on a real envelope with a manifest).

### M4 — the hooks with code, examined

`vibegraph-knowledge hook log [--session <id> | --list] [--json]` prints what
each real hook firing did: event, milliseconds, whether it parsed, the threads
a prompt routed to and how each matched (node id, file, symbol, a keyword guess,
a planned thread), what was newly sent, what the inline limit deferred or cut,
and the findings an edit introduced. It is kept under `~/.cache`, never the
prompt and never a command line. Then 13 live Sonnet sessions on three trees
(the fleet example blind with M3's rules, the ops fixture, the MCP TypeScript
SDK replaying a real fix), recorded in `reviews/m-rules/HOOKS.md`. Fixed from
what the log showed:

- **A wrong guess no longer fills the context.** On the SDK, a keyword guess
  built from words inside identifiers the prompt named ("key" from
  `TRACERESPONSE_META_KEY`) sent an unrelated example's contract, 9,415 chars.
  A backticked "`number`" matched 22 threads that only call `z.number()`.
  - The remit index now splits names into segments only for the project's own
    code; a library call keeps its whole name.
  - The words inside named code no longer feed the keyword guess.
  - A keyword guess sends its rules and the command that prints its contract,
    never the contract itself. A prompt that names the code still gets it.
- **The first shell command of a session is free.** The baseline records the
  source stamp, so a first `git status` no longer runs a full check.
- **A violation the tree already had is not "introduced" by an edit that moves
  its line.** A finding's identity no longer includes line numbers, which four
  checks print.
- **A rule stated across `wsl.exe` is recorded as a model's.** There a
  Windows-side Claude carries no mark and no terminal, and `constraints add`,
  plan edits, spec edits, claims and rule changes recorded "human". Recording
  now follows the same rule as refusing: a person needs a terminal, or
  `VG_PERSON_NO_TTY=1` in their own script.
- **`layer` read a package's own subpath as a violation.** "May import only
  `@acme/core`" failed on `@acme/core/internal` once the resolver found its
  file. An import written as a package name is now that package.

Measured, not fixed: a real edit on the 1,161-file SDK costs 9 to 10.6 s of
hook time, made of link, re-extraction and cache I/O. The cold first session
start took 30 s, against the 60 s hook timeout.

Tests: test:hook-log (4, new), test:hooks (+2), test:remit (+1),
test:field-hooks (+1), test:plan-layers (+1).

### The Direction page: two switches on every rule

One drop-down for the whole page decided what the hooks sent. It sat under
"Generic direction" but also governed the project's own rules, its options
described a mechanism ("only a rule's why"), and "nothing" was just the
default. Now every generic skill and every agreed project rule carries the
same two switches:

- **Tell Claude up front.** Its rules arrive once per session, with the first
  prompt that reaches a thread they apply to. A generic skill told up front also
  reaches the chat panel, work-run workers and thread agents in full; one not
  told up front no longer does.
- **Explain when an edit breaks it.** When an edit trips the check a rule is
  tied to, the rule and its reason arrive beside the finding. A rule that
  nothing checks shows this switch disabled, with the reason.

Both off means not used. A short explanation heads the page, and each skill
lists its rules. A switch flips the moment it is pressed. It used to wait for
the server, which rebuilt every skill's measured breadth on each toggle, so the
catalogue is now rebuilt only when the threads change. The breadth is
re-sent after each derive; the panel showed "breadth unmeasured" when it
opened before the first derive finished.

Existing files keep their behaviour: `.vibegraph/skills.json`'s `hooks` mode is
read as each skill's starting switches (`headlines` both, `on-violation`
explain only, `off` neither) and stays the default for project rules agreed
later. The CLI follows: `direction set <skill|dN> --up-front on|off
--when-broken on|off`. `direction hooks <mode>` remains and sets every skill
and agreed rule at once. `direction` and `direction project` show each item's
switches.

Tests: test:direction (+1), test:generic-skills (+1), test:project-direction
(+1), test:e2e-skills-inject (the switches flip within 250 ms, persist and
survive a reload), test:e2e-project-direction (+1), test:e2e-skills-chip.

### `setup`: the whole setup, in one order

`vibegraph-knowledge setup` says where a project stands and gives the exact
commands for the next step. It spends no tokens and changes nothing. The order
is fixed and read from the project's files:

1. **Software specs** for the tools the code leaves the project through. A
   candidate is a third-party package the code calls (not only imports) whose
   role makes it a boundary: a platform SDK, a database, a cache, a queue, a
   cloud or remote service, a model API or an agent protocol. A called package
   no table knows is classified first (`classify --apply`), because its role
   decides whether it needs a spec at all. Packages of one npm scope are one
   candidate. A shell command no table knows is listed but never holds the
   step open. A package used in an ordinary way is set aside with a reason,
   using `setup skip software <name> --why "…"`.
2. **Architecture groups**, which the Brief proposes first.
3. **The Brief.**
4. **Rules**, harvested, drafted and ratified.
5. **The objective and the project's principles.**
6. **Direction**, which is optional.
7. **Hooks**, installed and seen to fire.

Each command says who may run it (you, Claude, or either) and whether it spends
tokens. Specs come first because the Brief, the plan draft and the rule draft
read them.

- **`/vibegraph-setup`**, a new task skill, walks a Claude Code session through
  it. Claude runs the zero-token steps, asks once before the first step that
  spends tokens, and never takes a person's step. It pushes back on axioms
  that cannot be wrong.
- **`plan draft --direction` also reads what a person ratified.** That is the
  Brief and the architecture groups, as quotable documents beside the prose. It
  asks for an objective in one concrete line, and principles concrete enough to
  be wrong ("state of the art" is not one).
- **The app's "Next" line follows the same order**, after decisions waiting for
  you and stale Brief lines. The strip shows the setup's progress. The order of
  that line changes: groups and the Brief now come before the objective, and
  direction is suggested only when it has something waiting.
- **`init` ends by pointing at `setup`.**
- **`cacheDirFor` moved to `scripts/cache_dir.mjs`** and is re-exported from
  where it was. The server's CommonJS bundle can read it without the parse
  pipeline, whose top-level `await` CommonJS cannot carry.

Tests: test:setup (5, new; fixture `test/fixtures/setup/setup_demo`),
test:now-state (the new order), test:plan-direction (+1), test:e2e-now,
test:task-skills.

### `setup`, run live: what the first real project fixed

`/vibegraph-setup` was run end to end with real Claude Code sessions on a
public Next.js chat app (154 files, 24 threads). Every fix is general, with a
test of its own.

- **Not knowing a package is not a reason to write its spec.** Six of the
  first eight candidates were UI libraries no table knew. They are now
  classified first, and only boundary roles become candidates (above).
- **Docs sources, in order:** the installed package's manifest; a line of the
  project's docs that names the package exactly or says it is docs; the
  package's published README, at the version the manifest declares (jsDelivr
  for npm, PyPI for Python); and only then a line that merely mentions the
  name. The live run drafted the `postgres` driver from the README's link to
  its hosting provider, and 20 of the 57 items had no quote.
- **A thin draft says so.** When a quarter or more of a spec's items have no
  quote in its documents, `software add` prints a THIN SOURCE line, and
  `setup` lists the draft with a re-draft command before the ratify one. A
  3 KB README left 18 of 58 items unquoted; the specs drawn from full READMEs
  had 1–2.
- **A refused reply is kept.** It is saved under the cache with the command
  that re-runs it with `--reply`, at no cost. The live run paid for one
  draft twice.
- **One reader for a model's JSON** (`src/server/json_reply.ts`). Ten parsers
  took the first ``` fence in a reply. A spec reply quotes documentation full
  of fences, so a sound reply was refused with "Unexpected token '*'". The
  reader finds every top-level `{…}`/`[…]` with brackets counted outside JSON
  strings, and takes the largest. When that one does not parse, the reply is
  refused; a fragment inside it is never accepted as the whole. Software
  specs, plan drafts, the Brief, rule drafts, classification, architecture
  proposals, node scope, gap explanations, the roadmap and system drafts, and
  example inputs all read through it.
- **A funnel's users are the files that use what it wraps.** The direction
  census proposed "Reach fetch through lib.utils: 52 files use fetch through
  lib/utils.ts". Those 52 files imported the module for its class-name helper,
  and only four took the fetch wrapper. Stack tools gain `users`
  (`src/server/funnel_users.ts`): importers that take a binding whose body
  uses the wrapped tool. That covers a call the index keyed, a call through
  the file's own import of the tool, another wrapping binding (to a fixpoint),
  and a wrapper passed as a value (`memo(PureArtifact)`). A namespace import
  with no resolved call into one is not counted. `files` is unchanged. On the
  live app, the false rule is gone; the census proposes the real one:
  drizzle and postgres through `lib/db/queries.ts`, used by all 14 files.
- **A manifest line is not a direct use.** The census listed `package.json`
  among the files that "reach drizzle-orm directly".
- **The table knew `drizzle`, not `drizzle-orm`** (the ORM's package), so it
  never matched. Added beside it: `postgres`, `kysely`, `sequelize`, `mysql`,
  `sqlite3`, `@libsql/client`, `@neondatabase/serverless`, `@vercel/postgres`,
  `@planetscale/database` (db) and `@upstash/redis`, `@vercel/kv` (cache).
- **An installed skill names the exact command that installed it**, at its
  version, never `@latest`. The first session fetched whatever npm had.
- **`--help` after a command** prints that command's usage.
- **The setup skill runs model steps in the foreground.** It uses the longest
  timeout and never ends its turn while one runs: the first session sent one
  to the background and lost it.
- **`setup` prints each command as the command that ran it**, ready to paste.
  A session handed the person "replace `vibegraph-knowledge` with the full
  node command". The skill's note now gives an example
  (`vibegraph-knowledge setup` means `<cli> setup`), because "use that command
  with the same arguments" was read as `<cli> vibegraph-knowledge setup`. The
  CLI now drops its own name given as the first argument; it is never a
  command, and the person's-step refusal still sees the real one.
- **A direction proposal is read against the code as it is now.** The census
  stores what it found, and a proposal stored before the funnel fix still said
  "52 files" and was offered for agreement. Agreeing now re-runs the census
  (zero tokens), from the CLI, the Direction panel and the inbox, and refuses
  a proposal whose facts have moved or gone, saying what the code shows now.
  `direction project` marks such a rule NOW, and `setup` puts `direction
  project census` before the agree command. Dropping is always allowed.
- **An installed skill an older version wrote is named.** A session followed a
  skill installed before a fix, read the old note, and made the mistake the fix
  was for. An installed skill is a copy and nothing said it was old. `setup` now
  opens with a note naming each project or user skill that differs from what
  this version installs, compared without the pinned command and version, and
  gives the `init --skill` command that refreshes it. The setup skill says to
  refresh first.
- **A `process` group holds the project's own code.** A Brief proposed
  "In-process client libraries (drizzle-orm, fetch)" as a process. Both
  proposal gates (the Brief's groups and `architecture --propose`) now refuse
  a process group with no cluster or dispatcher box, and say why: a library
  loaded in process belongs in the group of the process that loads it, and a
  service the code reaches is a zone or trust group. Both prompts say it too.
- **Groups ratified through the Brief are ratified.** The Brief wrote them to
  `architecture.json` as stated groups but set no `ratified` stamp, so every
  check for ratified groups said no. Right after a person ratified them,
  `setup` said "no groups yet", drift had no baseline, a re-propose was not
  gated, and `plan draft --direction` did not quote them. Ratifying the groups
  now stamps them and records the drift baseline, from the CLI, the Brief card
  and the inbox. A store an earlier version wrote this way is recognised from
  its "from the brief" notes.
- **A census funnel rule passes the code as it is.** "Reach drizzle-orm
  through lib/db/queries.ts" came with an `import-only` check that allowed
  only the funnel, while `schema.ts` imports the ORM by design, and the census
  named it in the same rule. The check now allows the files that reach the
  tool directly today and catches a new one. A tool a stated rule already
  limits with `import-only` is not proposed again: the census had restated two
  drafted rules. Every caller reads the plan and the stated rules through one
  `censusAt`.
- **With no plan, the objective step is a person's.** `setup` offered Claude
  `plan draft --direction`, which needs a plan, and starting one is a person's
  step, so a session tried `plan init "placeholder"`. `setup` now puts `plan
  observe` and `plan init` first, and the draft refusal names both. With a
  plan already started, the person's command is `plan edit set-objective`,
  not `plan init`.
- **`plan draft` keeps what it can.** One principle the plan's validator
  refused (`"check": null`, then one over the one-line cap) refused the whole
  draft, "nothing written". The session paid for four drafts to land one, and
  went reading VibeGraph's own source to find out why. `null` on an optional
  field now means "none". An item the plan refuses is dropped and named by
  what it says, and the rest land in one revision. A reply nothing survives is
  kept, with the `--reply` command that re-reads it at no cost.
- **What a prompt gets first is the task's own thread.** In the first hooked
  session, the prompt hook put the whole plan (seven principles with their
  reasons) and the AI SDK's spec in ahead of the routed threads. Those threads
  were what the inline limit cut: "Also matched, not sent". The routed threads
  now come first. The plan takes what is left, with room always kept for its
  objective line; when the full plan does not fit, that line and a pointer go,
  and a later prompt sends the plan. Software specs are budgeted too: one the
  code calls before one it only imports, and one that does not fit is named,
  not cut mid-text. They follow only the threads actually given, never a
  keyword guess or a deferred thread.
- **The CLAUDE.md block names the command that installed it**, as the skills
  do. A hooked session ran `npx vibegraph-knowledge check`, npm's published
  version, older than the one that set the project up, and read its false
  violations on `package.json` as "pre-existing".
- **Stating the objective answers "What is this project for?"** The question
  `plan observe` opens stayed open and was counted on every prompt. A
  proposed objective is still closed by its own adoption, and `setup` now
  points at `inbox agree objective:<id>`, which adopts it and closes it in one
  step, instead of retyping it with `set-objective`.
- **A path with a framework's folder names routes.** A prompt naming
  `app/(chat)/api/vote/route.ts` matched only `api/vote/route.ts`, which no
  file is, so the thread it named was never routed. Five threads that merely
  pass through `lib/db/queries.ts` were routed instead. Path segments now
  accept Next.js `(group)`, `[id]`, `[...slug]` and `@slot`, and SvelteKit
  `+page`; the file part may hold dots (`a.test.ts`); a parenthesis from the
  prose around a path is not part of it. The tail of a path matches when
  exactly one file ends with it, as a bare basename did, and a camelCase
  name written with its arguments is code.
- **`<command> --help` works for an aliased command** (`constraints` /
  `constraint`); it printed the whole usage.
- **A Brief draft with no data claims** is told so, not that it was "written
  before claims were checked". That message is now kept for drafts that
  really are older.

Tests: test:funnel-users (5, fixture `test/fixtures/stack/funnel_users_demo`),
test:json-reply (4), test:software-add (3), test:setup (+6),
test:project-direction (+2), test:arch-propose (+1), test:brief-checks (+2),
test:brief-groups-first (+1), test:plan-direction (+1), test:prompt-priority
(3, new), test:cli-init (+1), test:remit (+1), test:now-state, test:stack.

### The thread view stays a thread view

- **A zoom never changes view.** On a big thread the view would sometimes
  jump to the System view and show the thread-interaction cards, one per
  entry point. M-ZOOM made the band below the overview zoom leave the thread
  for the system plane, and fits the view made on its own could cross it. The
  worst was switching to **All**: it counted every node it revealed as "the
  thread grew" and flew the view out to fit them all. The crossing is gone,
  both ways. A level switch or an opened nest is no longer read as growth:
  only a re-extract is, and only its drawn new nodes are fitted. The
  "keep zooming out for the system view" hint goes with it.
- **The thread-interaction view is removed.** The architecture map's lenses
  answer the same questions better. The System view has two modes,
  Subsystems and Architecture, and a remembered thread mode opens the map.
  The thread call graph behind it (`deriveThreadCalls`) stays: the contracts,
  the export, `plan_work` and the system map read it.
- **Threads open at Secondary.** The default level is Secondary (was
  Primary). **All** lasts for the thread in front of you; it is no longer
  remembered, so one inspection no longer opens every later thread with
  thousands of nodes. A level stored as All before this is ignored.

Tests: test:e2e-big-thread (+1: switch to Secondary, back to All, wheel to
the zoom floor, and the thread stays; red on the prior commit, the view gone
into the System view), test:e2e-thread-rank (All is not remembered),
test:lod (no zoom changes view), test:thread-interaction (the graph only);
test:e2e-zoom, system-thread-interaction and w4-thread-hue removed with the
view they drove.

### The side editor: a function is a view of its file

- **The red underlines come from the whole file.** The editor was handed a
  function's lines on their own, as an anonymous snippet, so every name
  imported above the function read "Cannot find name", and JSX in a `.tsx`
  read as an error. The editor's model is now the whole file at its own
  path. A function view hides the lines outside the function and keeps the
  cursor and any selection inside it (Ctrl+End, Ctrl+A), and it numbers the
  lines as the file does. Save still sends just the function through the CST
  rewriter. The TypeScript service also stops reporting what it cannot see
  from one file: modules, Node and test-runner typings, the JSX runtime.
  Real errors in the file are still reported.
- **The breadcrumb is the file's hierarchy:** project › file › Class ›
  function. Click the file to open all of it; click the function to go back.
  An unsaved edit still asks first.
- **The chat beneath the code resizes.** Drag the line between them, or
  focus it and use the arrow keys. The height is remembered, and the code
  keeps room for at least its header and a few lines.

Tests: test:e2e-editor-file-view (new: the file's line numbers, no error
markers on the function, Ctrl+End stays in the view, Cancel restores it,
the breadcrumb both ways, the splitter by mouse, by keys and across a
reload). On the prior commit, the same function showed "Cannot find name
'queryUsers'". The save-error spec caught Ctrl+End escaping into the hidden
lines before the clamp existed.

### The hooks after an edit: 10 s to 4 s on a large tree

M4 measured 9 to 10.6 s of hook time per edit on the MCP TypeScript SDK (743
parsed files, 862 threads) and left it open. A CPU profile of the real
post-edit hook found the time in work repeated per item, not in the work
itself:

- **The injection index rescanned every file per interface.** Finding the
  classes that implement an interface by their members walked every node of
  every file once per interface: 1.2 s of a 1.45 s link. The candidate classes
  are now listed once. Link: 1.45 s to 0.21 s.
- **Attribution scanned every tool's evidence for every boundary.** The
  call-site rule is now a lookup built once per stack index
  (`src/shared/stack_sites.ts`), keeping the scan's first-match order.
- **The crossing index matched each literal against every path, once per
  thread.** Paths are indexed by suffix once, and each file's nodes that can
  name a script are found once rather than for every thread that reaches the
  file. Discovery uses the same index.
- **The checks built a crossing index they never read.** The contract
  options built it eagerly, while a rule check needs it only for attribution.
  It is built on first use, and a caller that already has one passes it in:
  the prompt hook was building two. Rule check: 1.79 s to 0.38 s.
- **The cache rewrote 150 MB after every edit.** The envelope and the parse
  map were two whole files, stringified and written again on each edit (0.75
  s), and the incremental path read back 56 MB of linked IR it then rebuilt.
  The cache now keeps one file per parsed IR, linked IR and thread, each named
  by the hash of its text, under a small manifest
  (`scripts/envelope_store.mjs`). An edit writes its parse, the linked files
  whose links moved and the threads it re-extracted. The previous threads are
  read only when some can be reused. A missing piece costs a rebuild, never a
  partial envelope. A version-1 cache is rebuilt once and its two files
  removed. Cache write: 0.75 s to 0.06 s. Peak memory: 1.0 GB to 0.52 GB.

Measured on the SDK by alternating `HEAD` and this change, each with its own
cache, five edits each:

| | before | after |
|---|---|---|
| post-edit hook, median wall time | 10.2 s | 4.3 s |
| prompt hook with nothing moved, median | 6.2 s | 2.7 s |

Every derived structure is unchanged, checked by hash on the SDK and on a
1,816-file copy of this repository's own code: linked files, threads, entry
points, symbol index, crossings, stack index, injections, contracts and check
results.

Still to pay: the Python extraction receives every linked file to re-extract
the threads that walk the edited one (about 1 s), a checkout's Node start-up
costs 0.6 s, and the Python probe 0.15 to 0.25 s on every hook call.

Tests: test:envelope-cache (+4: the stored envelope reads back byte for byte
with no orphaned blob, an edit writes only what it changed, a missing blob
rebuilds, a version-1 cache is replaced), test:flow (the suffix index answers
as the scan did), test:stack-attribution (first match in index order).

## 0.35.0 — 2026-10-18 — the field review: rules from the prose, declared means deployed, panels beside the graph

### From a field review on a large project

A team ran 0.34.3 on a ~1,200-file production codebase and judged each output
by one test: would it have found a real bug we hit? Four changes came out of it.

- **"Declared" means "set by something that reaches a host".** The day's outage
  was a variable the code read and no deploy wrote. `configuration.md` already
  listed it, as one of 224 "declared nowhere", alphabetical, three lines below
  a CI secret that was fine, because declarations came only from
  `.env.example` and compose files. Declarations now also come from GitHub
  workflows (`env:` keys, saying whether each is a secret or a var; `envs:`
  passthrough lists; run steps that write a variable onward: `>> .env`, `-e` /
  `--env` / `--build-arg`, or a helper given a name and its own value), plus
  Dockerfile `ENV`/`ARG`, systemd `Environment=`, pm2 `env` blocks and k8s
  `env:` lists (`src/server/env_declarations.ts`; names only, never a value).
  The unset list is **ranked by what an unset value does**:
  - fails silently: an empty value split into a list, or a negated read
    gating an early return;
  - no default;
  - fails loudly: it raises or exits;
  - has a default.

  The parsers record this per read in a new optional `fallback` / `use` pair
  on `envReads` (JS/TS, Python, bash). Build-time names (`NEXT_PUBLIC_`,
  `VITE_` …) are marked as needing a rebuild. Deploy targets of one kind (two
  deploy workflows, two compose files) are compared: "set on one, missing on
  the other". A thread contract's Configured-by line says "fails silently
  when unset". Python no longer counts `os.environ["X"] = v` as a read.
- **Tool classifications are not rules.** All 22 of the project's constraints
  were `describe` policies from `classify` ("clsx is classified as frontend"),
  and every hooked session was told "Stated rules (22) — from the people who
  run this code". A classification still names the tool's role in the stack
  index and the system spec. It is now out of `check`, the session-start and
  per-prompt rule lines, rule counts, skill and Brief rule blocks, and the main
  list in `constraints.md`. It is shown in its own short section, in the Rules
  panel's new Tool classifications section and in `constraints list`, and
  agent-written ones are one Inbox line instead of one decision each. The
  session-start list also says how many rules an agent stated. **A ratified
  skill on a thread that had a classification routed to it reads stale once;
  Re-affirm re-stamps it.**
- **`check` says when nothing was checked.** With no rule that has a checkable
  half it printed "0 checked … → exit 0", which read as a pass. It now prints
  `NOTHING WAS CHECKED — this is not a pass` and **exits 3**, as it does when
  there are no rules at all. Exit 0 means at least one rule was checked and
  passed.
- **A guard-named call is a guard.** `security.md`'s one "unguarded" shell
  finding was a script whose `guard_rel_script "$REL"` ran 44 lines before
  its exec. Such a finding now reads "review: a check is called on it first …
  verify it rejects what it should". That applies when a call is written at or
  before the sink, to a function named `guard*`, `validate*`, `verify*`,
  `assert*`, `require*`, `check_*` or `is_valid*` / `is_safe*` / `is_allowed*`,
  and it takes the value or a value it was built from. Not `ensure_*` (it
  creates), not JS `require`, never a call that is itself a sink. A check
  written after the run guards nothing. Findings are grouped by file.

- **The rules in the prose.** The project's real operator rules — a file that
  must be a root-owned copy, an ACL that is first-match by rowid, a `pm2
  instances: 1` that is a correctness setting, a payload key that must never be
  sent, a database that must have no user grants — sat in its CLAUDE.md and
  module headers while its constraints held none of them. Three parts, in the
  three strata:
  - *derived, zero tokens:* `constraints harvest` lists rule-shaped sentences
    (must, never, only, "the one", "leaves through", "is inert", "first-match",
    "correctness" …) from CLAUDE.md, AGENTS.md, READMEs, docs, module headers
    and docstrings that name something the IR knows — a file, a function, a
    tool, a route, an environment variable, a payload key the code sends, or a
    file-shaped path under a known folder that does not exist yet — ranked by
    anchors, marker strength and location, and marked down for narrative (a
    date, a past-tense record, a release-note heading), a parenthetical aside,
    a test file or an `examples/` path. It never writes a rule. Where the shape
    is unambiguous it suggests a grammar check (`--check …`).
  - *proposed:* the `/vibegraph-rules` task skill (installed by `init --skill`,
    `--skills rules`) has the session's Claude read each candidate in context
    and state the real ones with `constraints add … --cite file:line` — inside
    Claude Code they land agent-stated and wait in the Rules panel and Inbox.
    `--cite` is a gate: the quoted sentence must be in that file near that
    line, or the rule is refused; the rule carries `cite` and every prompt
    block says `— from file:line`.
  - *stated:* a person ratifies, as before. The session-start hook says how
    many candidates there are, once, while no person has stated a rule.

  Measured, not assumed: on the fleet example all six stated rules surface
  from its README at the default threshold (and two from module headers), the
  behaviour-describing docstrings do not; on a fixture built from the review's
  five shapes, five of five. Five outside projects (Python, TypeScript, bash)
  taught four general rules now in the ranker: release notes under any file
  name are records; test files and sample code rank low; a marker inside a
  parenthetical aside describes rather than rules; "in order to" is not an
  ordering rule. Named limit: a documentation sentence describing a library's
  behaviour ("`X` never enumerates the directory") is rule-shaped and only a
  reader can tell it from a rule — the list is ranked and read, never applied.

Tests: test:configuration-deploy (5), test:rule-surfaces (5), test:rule-harvest
(8), test:cli-check (+1), test:dataflow (+1); the bash and polyglot snapshots
gained only the new `fallback` field.

### The GUI pass: where the project stands, panels beside the graph

A review of the app found its knowledge shown as lists behind a row of
buttons: nothing said what state the project was in or what to do next,
every panel covered the graph, and a proposal looked the same as a decision.

- **Panels open docked beside the graph** by default; the dock button still
  centres one, and a viewer's choice is remembered. `VG_SHEET_DOCK=centre`
  restores the centred sheet as the default (the Playwright suites pin it).
- **"Now"**, at the foot of the side panel: the objective, what waits for you,
  stale Brief lines, open questions, the stated rules and the project's
  direction, each opening the panel that acts on it, and ONE next step chosen
  by a fixed order (a waiting decision, then a stale Brief, then no objective,
  no rules, no agreed direction, then "start a task") — computed by
  `src/server/now_state.ts` (WS `now-get`), never a model's summary. It sits in
  the side panel because over the canvas it covered the controls each view
  keeps on its bottom edge (the map's "start here" story, found by
  test:e2e-arch-map).
- **Live counts on the panel tabs:** Inbox (decisions waiting), Plan (plan and
  objective proposals), Direction (proposed rules), beside the Rules count.
- **A proposal looks like one:** an item waiting for a person — a proposed plan
  item, an agent-stated rule, a rule change, a decidable Inbox item — is drawn
  with a dashed border in the proposed accent; an agent's change to an AGREED
  plan item shows each field as agreed and as proposed, above the fold.
- **The chat on the style rules:** lucide icons for the thread and context
  pills (were ⑂ / ◈ / × glyphs), a steady caret (the blinking one was an
  infinite animation), a readable empty state, type and spacing on the scale,
  shadow and motion from tokens.
- **No "Draft roadmap" on a project with code:** the empty-roadmap prompt
  belongs to building from empty; a project with entry points sees it only once
  a roadmap exists or is drafting.
- Found on the way: test:e2e-plan-questions had been red since 0.28.0 — it
  called a person's CLI step without the no-terminal opt-in (fixed in the test).

Tests: test:now-state (the next-step order, walked on an empty project),
test:e2e-now (the block, the docked panel it opens, the counts after a census).

### The project's own direction, read from its code

Direction was six skills shipped with VibeGraph: a project could not add its
own, two of the six fire on nearly every thread, and the plan's principles
reached no session but the hooks. Now a project has its own direction, read
from what its code already does.

- **The census** (`src/server/project_direction.ts`, zero tokens) proposes:
  - *funnels* — a tool the project reaches through a module of its own (the
    stack index's funnel), when most of its use already goes through it:
    "Reach sqlite3 through telemetry.storage (telemetry/storage.py), not
    directly — 5 files use sqlite3 through it; none reach it directly",
    checked by `import-only` (a language global such as `fetch` is never
    imported, so that rule says it is not checked rather than pass on nothing);
  - *guarded zones* — a data zone whose every write runs behind one check
    (the write guards): "Every write to partner_status is decided by
    verify(…) — 1 only when it holds, 1 only when it fails";
  - *the plan's agreed principles*, with their checks.
- **A person decides.** Proposals wait in the Direction panel's new "This
  project's direction" section (Read from the code · Agree · Drop) and in the
  Inbox. A dropped rule is never proposed again. An agreed rule whose facts
  moved is flagged ("the facts it was read from moved") — its wording is never
  changed under the agreement. `.vibegraph/direction.json`; CLI `direction
  project [census | agree <id> | drop <id>]` (agree and drop are a person's
  step).
- **Delivered like the generic direction**, under the same hooks mode: an
  agreed rule arrives once per session with the first thread whose files it is
  about; one with a check is checked after every edit AS ADVICE — a violation
  the session did not start with brings the rule and its why, never a block (a
  rule that must block is a stated rule). The Agent Manager's framing counts
  the agreed rules; "What Claude will be told" shows them.
- `hooks.mjs`: the inline-cap helper moved to `hook_text.mjs` (the file is at
  490 lines, under the rule again).

Tests: test:project-direction (4: the census on the brief fixture and the fleet
example, merging, the plan principle and the Inbox, the real hooks),
test:e2e-project-direction.

### The Agent Manager is a conversation

A review found the Agent Manager's default run was one `claude -p` call with
the raw task: when Claude needed a decision the run simply ended, the hooks'
"name it again to receive the rest" could never be acted on, and nothing told
the session the project's objective or which VibeGraph tools exist.

- **One session, many messages.** The run keeps Claude Code open
  (stream-json in, as the chat does). Each turn ends with "waiting for you":
  reply (Ctrl+Enter), or **Finish and review** — the evidence is collected as
  before. Stop works mid-turn or while waiting. The limit is 2 hours, waiting
  included.
- **Claude can ask.** The framing asks it to put each decision that is the
  person's on a line starting `QUESTION:` and end its turn; the panel shows it
  as an amber "Claude asks you" card and the reply box says "Answer Claude's
  question…". The answer goes to the same session.
- **The framing** (`src/server/hooked_framing.ts`, appended to Claude Code's
  system prompt): how the run works (hooks, blocks, never edit `.vibegraph/` to
  pass a rule), the project now (objective, how many stated rules, what waits
  for a person and not to decide it, the open plan questions to say if answered,
  enabled direction), and which VibeGraph tools to reach for when (thread brief,
  contract, coverage, blast radius, dataflow, plan, direction, investigation).
  The panel shows the same facts before you start: "What Claude will be told".
- **Guardrails.** The MCP tools that spend tokens or start other agents
  (propose architecture, scope a node, spawn a thread agent, start a work run,
  draft or sweep skills, generate a README, explain a node) are denied to the
  run. A cost cap (`VG_RUN_COST_CAP`, default $10) stops further replies; the
  status line shows the cost so far against it.
- **The timeline reads as a conversation:** your messages, Claude's replies,
  its questions, folded runs of tool calls, blocks and errors, each arriving
  with the node-enter motion.

Also found: the orchestrated (legacy) e2e had been red since prompts over
24 KB moved to stdin — its stub read a flag's value as the prompt. The stub
reads stdin now.

Tests: test:hooked-run (the question parse, the framing), test:e2e-hooked-run
(a whole conversation: the question card, the answer to the same session, an
edit from the answered turn, finish, review).

### Fixes from a review of the Agent Manager and direction

- **The Agent Manager shows an edit block again.** The panel looked for "breaks
  a stated rule"; since 2026-10-01 the post-edit hook says "introduced a break
  of a stated rule", so a blocked edit never reached the timeline (the e2e had
  been red). Both wordings match now.
- **A run cannot quietly loosen a stated rule.** What the project states under
  `.vibegraph/` (rules, plan, architecture, skills, Brief, specs, thread skills,
  topology sources) is now part of the run's snapshot: a change to it is listed
  in the evidence ("what the project states — a person's decision"), the rule
  checks are made against the rules as they stood when the run began, rules
  the run added, removed or changed are named, and Reject puts it all back.
  Nothing blocks the write (a `.vibegraph/` write guard was declined earlier);
  it can no longer pass unseen.
- **After `/compact` or `/clear`, everything is sent again.** The hooks forgot
  what the contracts and rules had sent, but kept the records for direction,
  architecture and the Brief, so those never came back.
- **A thread held back for room no longer loses the direction record** for
  the rest of that prompt.
- **The app re-reads `.vibegraph/skills.json` when it changes**, so
  `direction enable` from the CLI shows without a restart.

Tests: test:hooked-run, test:direction, test:e2e-hooked-run.

### The Brief sees the check a write sits behind

A field Brief never said its decisions are verified. A drill reproduced it
(`test/fixtures/brief/exchange_demo`, `reviews/brief-intent/BASELINE.md`):
with the intent only in the plan and the code, 0 of 3 drafts said it — and one
said why: no fact showed the verification step. The guard was in the code
(`if (!verify(decision)) continue;` before the write); the facts listed write
sites, never the check in front of them.

- **The parsers record an `if` that always leaves its block** — field-additive
  `exits` on `if_stmt` (TS/JS `return | continue | break | throw`, Python
  `return | continue | break | raise`). `continue`, `break` and `throw` emit no
  node, so this was the only way to see the guard. IR snapshots regenerated
  (the new field only).
- **What a write runs behind** (`src/server/write_guards.ts`): from the IR, the
  if-arm around a statement and every earlier exiting `if` in its block, kept
  when the test calls something (a check, not a null test); `!check(x)` /
  `not check(x)` read as the check failing. An exit inside a flattened callback
  guards only the rest of that callback.
- **The Brief facts list each guarded zone write as [enforce]**: "partner
  exchange writes partner_status only when verify(decision) holds — in
  publishVerified". The map's zone references now carry the write call's IR
  node.
- **Measured:** errors per draft (verification, publish only what verifies,
  quarantine, restore, inverted, omitted as secondary) 3.7 → 0.7 on the drill's
  fixture; verification and the restore stated 0/3 → 3/3. The scorer is
  `scripts/dev/score_brief_intent.mjs`.

Tests: test:write-guards (4); test:ir, test:jsts-ir, test:polyglot snapshots.

## 0.34.3 — 2026-10-14 — the plan's boxes hold while a change is pending; questions close on evidence

From the same field review, re-run on 0.34.2:

- **A pending change no longer drops a box.** While an agent's change to an
  agreed process waits for a person, the map draws the process as it was last
  agreed (`agreedAs`); before, it fell back to the code-only boxes until
  someone re-agreed.
- **A question something assumes can be closed on its evidence.** A person
  closing a question whose latest evidence is CONFIRMED settles it: the items
  resting on it stop assuming it, and the resolved record says so. Otherwise
  the refusal says what is missing (no evidence, refuted, not run yet) — it
  used to say "record its evidence" even when the evidence was there.
- **A stale box name is flagged.** Ratifying records each box's entry points;
  a ratified name on a box whose entry points have since left is drift
  ("the name … was given when it held 6 entry points; it now holds smoke") and
  asks for an update. Recorded from the next ratification on.
- **A box lists a file once** when it is seeded on both its module and its
  `main`.
- **"Placed by its folder"** replaces "located, not anchored" on a box the plan
  places by its `at` only — plan check calls it realised; a library needs no
  entry point.
- **Brief staleness says what changed:** the was / now texts show the part that
  differs, in whole words, not a prefix cut before the change; a citation of a
  declared feed's edge (`…:feed:N`) that has folded into the code's own edge is
  not stale.
- **The Brief facts list every gate** of a declared tree (`topology:dt:<id>:gates`:
  id, kind, who answers, the question) — the tree's line kept six of twenty.
- **The review sheet no longer contradicts itself:** a process's main job is
  stated by a line that cites the box's edge to that zone, or names the box
  and the zone, even when the line carries other claims.

Tests: test:plan-boxes (11), test:plan-assumptions, test:brief, test:processes,
test:system-views.

## 0.34.2 — 2026-10-14 — the access grid opens whole; chips in the Stack panel

- **Fix: the access grid showed as an empty strip with scrollbars.** On a
  store with more write grants than the map draws, the Resources lens opens the
  access grid first (0.34.1) — but the grid was rendered inside the lens bar,
  whose `backdrop-filter` makes it the containing block of a fixed child, so
  the overlay was squeezed into the bar's height. It renders on the page now
  (a portal), full size, and closes to its button.
- **No legacy "Open a Python file" start screen.** Before the project
  arrives the canvas says "Reading the project…"; the Code button's hint no
  longer names Python.
- **The Stack panel uses the kind chips** every other panel uses: each tool
  (a project funnel as a module, a library as external), what a funnel wraps,
  the files it is evidenced in (click to open), and each policy's rule (click
  to open the Rules panel).

Tests: test:e2e-stack (the chips), test:e2e-topology-scale (the grid opens
first, whole).

## 0.34.1 — 2026-10-12 — the map's boxes follow the agreed plan

From the same field review, re-run on 0.34.0:

- **Boxes follow the agreed plan.** The map clusters entry points by how they
  are launched (framework family, package), so a partner exchange and the
  admin tools sat in one shared scripts box although the agreed plan names
  each as its own process. Now, where a derived box holds the entry points of
  more than one AGREED plan process (or of one and of none), or one process's
  entry points sit in several boxes, that process gets its own box,
  `cluster:plan:<id>`, labelled as the plan names it
  (`src/server/arch_plan_split.ts`). Only the entry points a process LISTS
  move: a process placed by its `at` alone is located, not anchored, and
  moves nothing; nor does a proposed process. A box the plan does not
  divide keeps its id, so stored names and groups still find it. **Behaviour
  change:** box ids change where the plan divides a box; a ratified group
  that named the old box shows as drift.
- **Drift counts more.** A new entry point is drift even when it lands in an
  existing box, and a box the agreed plan made that no group holds is
  substantial — the map asks for an update.
- **`--seed-plan` and the Plan overlay** find a stack tool the plan names by
  another name (a store reached through its client packages), from the
  packages `plan check` found it reached through.
- **The state machine is drawn once.** A derived machine with the declared
  machine's transitions folds into it; its box says "declared and derived"
  and names where the code reads it. The declaration says who applies it.
- **Gate cards** no longer repeat the question in their rows.
- **No wall of grants.** Above 48 write edges the Resources lens says each
  principal's writes on its card ("may write 30 zones — select to draw
  them"), and the access grid opens first.
- **The Brief is not blocked by a pending groups proposal** when groups are
  already settled: it is drafted through the settled groups, says so, and the
  pending proposal waits beside it (a full draft no longer drops it).
- **The Brief facts** list where the code calls a ratified software spec's
  operations as [use] evidence (a signature check's key lookup, a document
  write), tests left out; and a feed the project's own topology declares is
  no longer flagged as "rests on the plan only".
- **TypeScript:** a field or constructor parameter property with no
  annotation but a `new K()` default is typed `K`, as TypeScript infers it, so
  `this.codec.encode(…)` links (under the existing rule: only when no
  project class extends K). A gateway's thread now reaches the codec it
  constructs.
- `fast-xml-parser`, `xml2js`, `xmllint-wasm` are `utility` (in-process).

Tests: test:plan-boxes (7), test:e2e-topology (the gate panel's rows).

## 0.34.0 — 2026-10-12 — the Brief stays current; decisions and access read as such

A field Brief showed two lines STALE though nothing they said had changed. Two
citation kinds were too fragile: a `file:line` was checked only against the
lines printed in that run's facts pack (which keeps only the top-ranked ones),
so a line that moved, or fell out of the ranking, read "no longer among the
facts"; and a plan citation hashed the item's status, so agreed → proposed
staled every line citing it.

- **Anchored citations.** A `file:line` is anchored when it is written: to the
  innermost function or class around it (its structural id and a hash of its
  source), or, at module level and in docs, to the line's own text. Staleness
  asks the anchor — that function changed or is gone, that line is no longer in
  the file — never where it sits or whether it made today's pack. Lines written
  before this are re-read from the file, not judged by the pack.
- **Plan citations** ignore the item's status; its wording still counts.
- **Still true** (card, or `brief codebase reaffirm [--line …]`): a person says
  a stale line holds; its citations are stamped against the code as it is now.
  Zero tokens.
- **Scoped re-brief**: re-briefing stale lines sends only what they rest on
  (their boxes, the boxes next to them, what they cite) — not the project.
- **The hooks**: session start marks a line whose anchored code changed; after
  an edit, a note names the Brief lines the edit touches (a thread behind the
  line's boxes walks the file, or a function it cites is in it) — once a line.
- **Sync** (a switch on the Brief card, or `brief codebase sync on|off`): when
  the code a ratified line cites changes, the running app re-drafts just the
  stale lines — one scoped call, after a quiet minute, at most one per 10
  minutes — and keeps them PROPOSED for you. Off by default; a person's switch.

Tests: test:brief-sync (8); the Brief card e2e toggles sync.

### Fix: "Re-brief" failed with `spawn ENAMETOOLONG`

A re-brief's prompt was passed to `claude -p` on the command line, which
Windows caps at 32,767 characters for the whole line. Every model call the app
or the CLI starts now sends a prompt over 24 KB on stdin
(`src/server/reasoning_tools.ts`). Tests: test:reasoning-spawn (a ~300 KB
prompt).

### The Decisions and Resources lenses read as decisions and access

From a field review on a shared-store project (54 zones, 641 grants, one tree
of 20 gates, a state machine of 11 phases):

- **No phantom readers.** A role list that refers to another list
  (`read: FOLDER`, `[...ALL, ...BOARDS]`) is expanded; a reference that cannot
  be resolved is unknown, never a role named after the list (`FOLDER` had
  become a reader of every record zone). When a project's generator declares
  grants, the code-derived grants are not merged in.
- **One tree, drawn as a tree.** A derived tree sharing the declared tree's
  gates is the same tree: drawn once, its box saying "declared and derived".
  The Decisions lens lays out its own way: state machines first as a row of
  phases, each tree from its root (depth to the right, yes before no, outcomes
  as leaves), the evidence's families and zones on the right.
- **A gate card says how it is decided.** Its question; whether it is a
  person's judgement or a check on recorded evidence, and who answers it; the
  function evaluating it; where it is declared; each zone it reads and who may
  write that zone; its evidence fields; yes → / no → with the outcome; where
  the answer is recorded. The topology schema gains `answeredBy`, `kind`,
  `records` on a decision node and `refusedWhen` on a transition. Decision and
  topology edges say what they are (yes, no, reads, write) instead of "shape
  not spelled here". A phase card lists its ways on: who asks, what is needed,
  when it is refused.
- **Zones fold into groups.** Zones one family pattern expands to
  (`record_{Type}`), or sharing a name prefix, are one card when three or
  more: it says what all of them share ("writable by …", "readable by every
  principal") and its edges are one per principal and access, counted.
  Selecting the group, or a zone in it, opens it. **Behaviour change:** a
  large store now opens folded.
- **Access grid** (Resources lens): who may write (W) or read (R) each zone, a
  principal per row and a zone group per column, collapsed to "W n · R m"; a
  click opens a group.
- **Every feed's fate is said.** `topology run` ends with one line per
  declared feed: drawn (N edges the code does not show), already shown by the
  code, no box for its process (anchor the plan process), no zone holds its
  family, or STALE. A feed may cite a whole file.
- **The Brief says what is decided.** The facts count each state machine's
  transitions and phases, and each tree's gates (how many are a person's
  judgement), outcomes and who answers; the function a declaration names as
  evaluating a gate or applying a machine is an [enforce] item at its
  definition; a planned module's facts say which third-party tools its files
  use and which boxes reach it (so translation is credited to the codec, not
  the gateway that calls it). The review sheet counts "says who reads or
  writes in prose only" once, instead of a warning on every such line.

Tests: test:topology-review (6), test:e2e-topology (the gate panel and the
access grid), test:e2e-topology-scale (rewritten for the folded store),
test:decision-tables.

## 0.33.2 — 2026-10-12 — a ratified scope's description sits in Process

- A ratified scope's description now sits in the box inspector's **Process**
  section, under the process words — it says what the box does — instead of at
  the foot of the card below the payload notes. Marked "scoped" (and STALE
  when the code it was drawn from changed); the note at the foot keeps who
  scoped it and when. Tests: test:e2e-node-scope.

## 0.33.1 — 2026-10-12 — model calls that only reason can no longer run anything

**Safety fix.** The Brief card, Scope this node, the Classify button, Explain
this gap, Propose groups, READMEs, skills, Intent, compose, changeset,
build-plan and system drafts, and synthesised example inputs all start
`claude -p` in the project's own folder with permissions skipped. Most denied
only file edits — Bash was still allowed (two denied nothing at all), so on a
project that drives machinery a model could, unasked, have run a script that
moves it. Every one of them now denies file edits, Bash and the sub-agent tools
(`src/server/reasoning_tools.ts`, one list; the CLI's `classify`, `brief` and
`architecture` use the same list — they denied Bash but not sub-agents).
Building the map never ran anything and still does not.

Left as they are, on purpose: the chat and the hooked Agent Manager run
(sessions a person drives), a work run's worker (edits through the chokepoint,
in a run a person starts) and its reviewer (may run a packet's checks).

Tests: the Brief and architecture stubs refuse a spawn that could run Bash or
sub-agents, so e2e-brief, e2e-arch-map, e2e-arch-drift, arch-propose and
arch-artifacts fail if any of those paths regresses.

## 0.33.0 — 2026-10-12 — the run floor no longer assumes an unknown library is harmless; hardware is a role

**Safety fix.** Before run-to-here executes anything, the floor scans every call
on the path and refuses (or asks consent for) whatever reaches outside the
program. Its last rule treated a dotted call on ANY imported module as a
harmless builtin, so `serial.Serial("/dev/ttyUSB0").write(b"go")`,
`paho.mqtt.publish.single("plant/valve", "open")` and
`socket.create_connection(...)` scanned pure and would have run without asking
— the run's sandbox copies files, not a serial port, a broker or a network.

- A dotted call on an imported module is now decided by that module: the
  project's own as before; the standard library allowed except modules that
  reach outside the process (socket, ssl, http, urllib, smtplib, ctypes,
  subprocess, multiprocessing, sqlite3, …); a third-party library allowed only
  when its role is known to stay in-process (tensor, data, utility — from the
  stack tables or a person's statement; a model's `classify` proposal never
  loosens the floor). Anything else is refused and named for consent, at
  import time as well as in the function. An unclassified library fails safe.
- `from m import f as g` keeps its alias in the Python IR (the linker already
  expected it): `g()` links, and the floor knows what `g.write()` reaches.

Tests: test:scan-effects (19, four new — red on the previous commit); the
run-to-here suites, both pump examples and the run e2e specs unchanged.

**What the unclassified boxes are.** A field map of a RevPi / EtherCAT project
read "unclassified" for every hardware library — no role existed for hardware.

- Role `device` (hardware I/O): pyserial, pysoem, pyvisa, revpimodio2, RPi.GPIO,
  gpiozero, smbus, spidev, pymodbus, python-can, pyusb, nidaqmx; serialport,
  onoff, johnny-five in JS; `piTest`, `i2cget|set` in bash. A device box on the
  map says its wire (serial, EtherCAT, VISA, Modbus, I2C, GPIO, …) in a category
  of its own; a module wrapping one is a funnel. Also: paho / mqtt / mosquitto
  are queues, yaml a utility, sudo a process; definitions for the common ones.
- A standard-library box says "standard library", never "unclassified".
- **Found on the way:** a box named "node" was the standard library's
  `fileURLToPath`. A call's file was looked up by its node id, and the FIRST
  file holding that id won — two files with a module-level `EXAMPLES` swapped
  imports, and `node:url` was read as an unknown tool. A call's file is now the
  step it hangs off.
- **Classify on the map**: the Tools lens offers "Classify N unclassified tools"
  — the estimate first, then one model call through the same functions as
  `vibegraph-knowledge classify --apply`. Answers are stored agent-stated: they
  show as a model's, wait in the inbox for a person, and never loosen the run
  floor.

- **And a flake that was a bug:** the map cleared an open trace (a story, a
  route, a reach) whenever the same layout arrived again — a background
  re-derive after a ratify was enough, and e2e-arch-map failed 1 run in 2 for
  it (3 of 6 before, 6 of 6 pass after). A trace now ends only when what is
  drawn changes.

Tests: test:device-role (5); e2e-arch-map 6/6 on repeat.

## 0.32.0 — 2026-10-09 — the Brief reads the system through its groups, and names what it runs on

A field brief got the shape of a system right (dispatcher → script → cached
output) and missed what made it noteworthy: commands run on a remote host
through a policy-gated platform, under each caller's own identity, with a free
and a paid tier. Each miss had a cause in what the Brief was given.

- **Groups first.** A full draft with no settled groups proposes the GROUPS
  alone (which boxes deploy together, which trust zone they share) and waits
  for a person; once they are ratified the brief is drafted without a groups
  section, and a stated group is a citable statement (`group:<id>`) — for
  where a box runs, never as a mechanism. They had been listed as "not
  evidence" even when a person had ratified them. `--skip-groups` (and Skip
  groups on the card) keeps the one-call draft.
- **What each tool IS.** A tool box's definition, from the vendor's docs
  (the stack taxonomy's tool notes), is in the facts as `tool-def:<package>`,
  and a line about how the system reaches another host names the tool, never
  only "a client".
- **Checks said as checks.** A new feature word, `checked`: a property the
  project's own test, probe or script checks, citing it — tested, not enforced.
  A policy check that is only `[verify]` evidence used to be dropped. And a
  method word, `dispatches`: sends named work to run on another process or host.
- **Invoked-name variants.** A script that behaves by the name it is run as
  (`case "${0##*/}" in tool-public) … tool-metered) …`) answers to each of
  those names; a literal naming one (`"tool-metered"`, or a path ending in it)
  is a command hop to that script with `invokedAs`, the map edge says
  `as tool-metered`, and so does the Brief's edge line. The bash IR keeps a
  case's arm patterns (`casePatterns`) and a composite TS return its string
  literals — both field-additive.

Tests: test:brief-groups-first (5), test:invoked-variants (4); the Brief card
e2e walks groups → ratify → brief.

## 0.31.0 — 2026-10-09 — what the code decides at run time: a ladder of evidence

Some facts a static reading cannot see: which request channels a service finds
by listing them, a feed over a family, names from configuration. A model
guessing them would put plausible guesses on the map as facts. Instead each
fact says how it is known — **derived** from the code, **declared** by the
project, **observed** in a recorded run, **inferred** from cited lines and
ratified by a person — cheapest and most trustworthy first. No hook ever spends
tokens or decides anything.

- **Rung 1 — the shape of run-time names (zero tokens).** Which names exist may
  be decided at run time; their shape is static. A function returning a
  collection built from one template carries that template as its element
  pattern, through a local, a linked method call, a caller's argument, a
  closure, and into a `.map` / `for … of` callback; an operation's receiver
  (`(await reg.meta(b)).watch(…)`) names the resource before its literal
  arguments. A funnel whose callers name different families is charged at each
  call site, never one family for all; a test is not a caller that disagrees;
  a name may be the zone's own (one channel per zone).
- **Plan-to-box matching.** A planned process is the boxes its named entry
  points run (anchored), else its folder's one box (located — a weaker match,
  said), else **ambiguous**: no box is charged its planned steps, and the sheet
  says to anchor it. `architecture.md` marks a stated group label the facts no
  longer support **LABEL STALE**.
- **Rung 3 in session — claims (zero tokens).** `claim propose --subject <box>
  --verb … --object <zone> --cite <file:line>…` — open to an agent: every cited
  line must exist in a file the subject's threads reach, and the map must not
  contradict it. Stored PROPOSED · inferred with a hash per cited line (a change
  makes it STALE); `claim agree|reject` and the inbox are a person's. Agreed, it
  answers the facts gap, is an `inferred` edge on the map and an inferred
  operation in the Brief's facts. A prompt routed to a box with an open gap gets
  one line naming it and the command — once a session, never crowding out what
  did fit. Session start shows each Brief line's evidence kinds.
- **Rung 2 — declared feeds (zero tokens).** The topology may declare `feeds`
  (`{process, watches|reads|writes, via}`): shown as declared, answering the plan
  step; STALE when a function named in `via` is no longer defined.
- **Rung 4 — recorded runs (a person opts in).** `trace enable|disable|forbid`,
  `trace run -- <cmd>`, `trace status`. The recorder (loaded by `NODE_OPTIONS`;
  for processes Claude Code starts, set in `.claude/settings.local.json`) writes
  per operation only the process, the verb and the zone — never a value, key or
  name — to `.vibegraph/traces/` (git-ignored). A run confirms what the code
  shows ("observed in N recorded runs") and adds what it does not (an `observed`
  edge). Limit, stated: an operation through a plain exported function, or an
  object no wrapped method hands out, is not seen.
- **"Explain this gap" (the one step that spends tokens).** `claim gaps`, `claim
  explain <n> [--estimate]`, or Explain beside a gap on the Brief card: one call
  shown the gap and the call sites the box's threads reach; its claim must cite
  a chain of lines it was shown, then goes through `claim propose`'s checks.
- Also: `inbox` crashed on a plan change that adds a field.
- Found by closing a real project's gaps: a function that maps a name through a
  table and joins the parts (`documentIdFor(path)`) was read as returning a
  COLLECTION, which hid the name it carries — an element pattern now needs the
  template to BE an element, and a joined list is a string; a name now routes
  through an unknown ONE-argument function (a mapping of one name) — an
  identifier argument as well as a call; a function of several combines them. And a planned process anchored to several boxes does a
  step when ANY of them does — a gateway's ingest script was charged with the
  requests its server writes; a step none does is one gap, not one per box.

Tests: test:shape-tracking (4), test:plan-matching (3), test:claims (5),
test:feeds (3), test:recorded-runs (5), test:gap-explain (3).

## 0.30.0 — 2026-10-08 — the Brief checks itself: what changed, what the evidence is, what the map says

A field review of the first Brief found it read well and still described the
core loosely, and that nine lines read STALE straight after drafting. Each fix
is one rule in one place (`src/server/brief_checks.ts`): drafting refuses a
line it names, and the review sheet shows the same findings on any brief,
including one ratified before these checks existed.

- **STALE means what it says (B7).** A citation is hashed from exactly what it
  cites: a rule's text, check and scope; a source line and its neighbours; an
  edge's ends and operation (moving code is not a change). The code a cited
  rule guards is hashed apart, so the card says which changed — "rule c13
  changed — its text, check or scope (was: …)" or "the code rule:c10 guards
  changed: approve (…)". A source that cannot be read is not known, never
  changed: the nine false markers came from the server's map copy losing the
  parsed code it was built from (fixed, `model_source.ts`). A brief ratified
  on 0.29.x is checked against how that version hashed it, so the upgrade
  stales nothing. Every `file:line` the facts print is citable — the prompt and
  the allow-list are one source.
- **Evidence has a role (B8).** Each cited item is enforce (where a rule is
  applied: a function a stated rule guards, a declared grant, a grant or admin
  call), verify (a test, probe, demo or refused attempt), use, declare, doc or
  note. A Method line resting only on tests, rules, the plan or docs is
  refused; a mechanism word (`enforces`, `partitions`, …) with no enforce
  citation is flagged. A mechanism is never described by its test.
- **Data claims are checked (B9).** A line that says who writes, reads,
  watches, creates or owns a zone carries the claim as a fact — checked
  against the map's zone edges, the plan's flows (a feed over a declared
  family the code cannot show is "declared, not seen in the code") and the
  zone's partitions (`request_{Role}` has no single owner). Contradicted
  refuses the line; plan-only and unverifiable are shown.
- **Main jobs (B10).** Each process's main job is where its part starts in the
  plan's flows (else what it does most); a line naming a secondary job as the
  process's work is flagged, and a main job no line states is on the sheet.
- **Absolutes (B11).** only / never / no / none / nothing / without / all /
  every / always need a stated rule that says them, or a `not` claim the map
  confirms. A project adds its own in `.vibegraph/brief-vocabulary.json`
  (`absolutes`).
- **Coverage (B12).** Every rule a person stated, and the salient mechanisms
  (ranked by how many rules name a file and how many threads reach it), is
  cited or named in `omitted`. Doc lines are ranked by how much they talk about
  this code, a tool's own feedback and reference folders left out
  (`excludeDocs` for more).
- **The review sheet and notes (B13).** Before Ratify the card, `brief
  codebase show` and the inbox show each line's warnings, citations by role,
  what no line covers and the facts gaps; the button says "Ratify 15 lines, 2
  with warnings". **Brief again with notes** (`--note "…"`, repeatable, or the
  card) sends the person's corrections as stated input; a note no line cites
  and `omitted` does not answer is reported.

Measured on a throwaway copy of the repository that reported it: one STALE
line where there were nine (a citation written by 0.29.0, said as such);
editing a rule's text stales exactly the lines citing it; a brief again with
three notes rewrote the four wrong lines correctly, covered the missing core,
and its sheet showed five warnings, each true.

Tests: test:brief (8), test:brief-checks (7, fixture
`test/brief_checks_setup.mjs` on views_demo), test:e2e-brief (the sheet, the
Ratify label, notes).

## 0.29.1 — 2026-10-08 — panels in the app's colours; the inbox as chips, decisions at once

- **One surface.** The panel sheet (Inbox, Plan, Rules, Stack, Agent
  Manager, …) is no longer tinted per panel: it is the app's own surface, the
  panel told apart by its title and icon. The selected tab and section are a
  neutral highlight; the toolbar's buttons no longer fill with an accent when
  chosen. Inside a panel only the chips, the verdict pills and the operation
  words carry colour: the sheet redefines the accent tokens as neutral (one
  rule in `styles/kinds.css`, not an edit per panel) and gives the real ones
  back inside those bubbles, so prose, banners, borders and status icons are
  neutral. Errors stay red.
- **The inbox as chips.** Every inbox item is the panels' one item frame: its
  subject as a chip read off its id, each detail line a labelled bullet
  (`says`, `changes`, `effect`, `evidence`, `do`) with its file paths and box
  ids as chips; a proposed item sent whole reads as its fields, not JSON
  (`src/shared/inbox_view.ts`, so a new kind of item needs one table row).
- **Agree / Reject answer the click.** The item leaves the list at once and
  comes back with the reason if the server refused it; before, the buttons
  stayed disabled until a reply that, on a refusal, never cleared them. The
  server reconciles the plan once per plan state instead of three or four
  times a click (`src/server/reconcile_memo.ts`; ~400 ms each on a 116-file
  repository), which the Plan panel's Agree shares.

Tests: test:inbox-view (4); test:e2e-gui-design (the panels now share one
surface; a person's CLI step in it sets `VG_PERSON_NO_TTY`, which 0.28's
no-terminal guard requires); test:e2e-inbox (the subject chip).

## 0.29.0 — 2026-10-08

The Brief, the map facts it rests on, and zones named by the store the project
says they belong to.

### One store, not two: zones named by what the project says

The code knows only that a family is written THROUGH a client package, so the
map named its one derived store after that package: a zone the plan did not
group read "zone of @vendor/client-sdk" beside the plan's own store, and one
store showed as two. A zone's store is now read from the project, strongest
first, never guessed (`src/server/store_naming.ts`):

1. the declared topology places the family in a zone → that zone;
2. exactly one planned store is `reachedThrough` the client → that store, and
   the zone says it is one the code uses and the plan does not name (the map
   notes list them);
3. a RATIFIED software spec lists the client among its packages → the spec's
   tool (a draft names nothing);
4. otherwise the zone stays under the client, read as "the store behind
   <client> (unnamed)", with a note saying what would name it.

Two planned stores reached through one client is ambiguous: neither is chosen,
and the note says so. A spec is needed only for a store-like package that no
plan or declared topology names. Tests: test:store-naming (4).

### The Brief: a cited account of the system, on the map

One model call writes what the system is for (**Function**, ≤ 3 lines), how
it holds together (**Method**, ≤ 6) and its **Key features** (≤ 6), and
proposes group changes, box names, scopes for boxes the facts say nothing
about, and a start-here path. Nothing of it survives that the facts it was
shown do not support, and none of it is used until a person ratifies it.

- **Shown, then checked.** The prompt carries the derived map, the declared
  topology, the plan, the stated rules, the software specs and the project's
  docs, each fact under an id. A citation to an id that was not shown is
  dropped; a line left with none is kept as INFERRED and shown faded. A box's
  own id is no evidence for its name. Every line must use a word from a fixed
  vocabulary (`decides`, `partitions`, `audit-trail`, …; a project may add
  words in `.vibegraph/brief-vocabulary.json`, never redefine one). A line
  past a count limit is refused, never silently dropped; a line over 200
  characters is cut at a word and ends "…". A ratified group label the facts
  no longer support (a port, a list of names) is shown as a fact a rename can
  cite. What the checks refused and what the model left out are listed.
- **Ratified by section.** `brief codebase ratify|reject [spec|groups|scopes|path]`
  (names are decided with groups), the Brief card on the map or the Inbox. A person's step,
  refused from inside Claude Code. Groups, names, scopes and the path go into
  `.vibegraph/architecture.json`; the spec into `.vibegraph/brief.json`.
- **Stale, not wrong.** Each citation's content is hashed. When a cited line
  changes, the Brief line that rests on it reads STALE (card, `brief codebase
  show`, Inbox). A stated rule is hashed with the source of the functions its
  check names (by structural id, not line), so an edit to the function a
  `callers-only` rule guards stales a line resting on that rule, and moving
  code does not.
  `brief codebase --stale` re-briefs only those lines (`--estimate` with it
  says what that costs), and ratifying replaces exactly them.
- **Where it reaches.** `architecture.md` in the export opens with the
  ratified Brief. A hooked session starts with the Function and Method lines,
  and a prompt routed to a box's threads gets the Method lines naming that
  box, once per session. On the map, the card is pinned top-left and a line
  lights the boxes it names.
- **Cost first.** `brief codebase --estimate` (and the card's first click)
  says the calls and tokens before anything is spent; `--dry-run` prints the
  prompt; `--reply <file>` validates a saved reply with no model call.
- Also: the classifier sends a prompt over 24 KB on stdin, not argv.

Tests: test:brief (8), test:e2e-brief (1).

### The map's facts, before a Claude layer goes on top

A field review of 0.28.0 on a multi-process TypeScript repository listed
what the map gets wrong before anything model-written can cite it. Checked
against a throwaway copy of that repository, and pinned by
`test/fixtures/system/starters_demo` (test:field-map).

- **What the code does to each declared zone.** The declared topology's
  zones (the Resources lens, `topology.md`) said who MAY write them, never
  which processes DO: a zone the state service writes read "in: — · out: —".
  Each declared zone now carries the derived reads and writes, matched by name
  or by the families it holds (a per-person zone through its
  `request_{Role}__{Person}` pattern): "the code: written by …; read by …".
- **Start here walks the store.** The story's steps follow edges a thread
  takes, and the store-zone edges carried no threads, so no write or read was
  ever a step. A process's beats now come writes first, then reads and
  watches, then calls; a call nobody has given a role comes last instead of
  standing for the core.
- **Starters by path, all of them.** "started by server.ts" when three files
  have that name now names each starter's path. A starter that spawns through
  its own helper (`run(script)`) is listed too; such a helper does not make a
  one-shot script a process box. Two process files with one name in one
  package are two boxes (they had merged, the second overwriting the first's
  starters).
- **A plan name only on a box it is.** A planned process names a box only
  when it accounts for every entry point there. Otherwise the box keeps its
  name and says "contains the plan's …" (one planned item had named a box of
  18 scripts).
- **Stale labels are drift.** A ratified group label that lists names (2+ of
  them the declared principals or the identities `topology live` saw) while
  more exist, or names a port no member process shows, is substantial drift
  with the reason.
- **Zone counts explained.** A `{Placeholder}` zone is a name pattern, not a
  zone: the store card reads "51 zones + 1 name pattern", and its notes break
  the zones down by kind (21 `request_*`, 15 `record_*`, …).
- **One spawn's keys on one edge.** A script path several files end with is
  settled by the call's `cwd` (a literal, or a name bound to one, resolved
  against the file's folder for `import.meta.url` / `__dirname`). A hop that
  stays ambiguous no longer copies the call's keys onto every candidate.
- **Bird's-eye:** a web app's derived Browser box is its outside caller; the
  generic "Outside callers" box beside it is no longer drawn twice.

Not reproduced: "the System view is blank until a thread is selected" — on
Linux and with Windows Node against a copy, the map opens on the project
with its boxes in view, whatever lens was last used.

## 0.28.0 — 2026-10-07

### From a field session: a Python tool set, refactored with the hooks on

A maintainer's write-up of one working session on a real repository (about 25
standard-library command-line tools, a Windows-side Claude Code against a WSL
checkout) listed 30 problems. Each fix below has a fixture; most were
re-checked on a throwaway copy of that repository (deleted afterwards).

**The viewer on Windows with WSL**
- **A watch that fails never stops the server.** Recursive watch, then a
  guarded per-file watch, then polling, then off (`src/server/watch_project.ts`).
  On a `\\wsl.localhost\…` path it polls and says why. Before, one EISDIR from
  the per-file fallback exited the server before it listened.
- **The URL opened is the one bound.** The server prints `Open: http://127.0.0.1:<port>`
  after it listens, and `view` opens exactly that. It used to open `localhost`,
  which hangs under WSL's mirrored networking, and it built the URL before a
  busy port moved the server on, so `--open` showed another project.
- **A busy port says what holds it:** `Port 4200 is another VibeGraph 0.28.0
  serving /path; trying 4201` (new `GET /vg-about`).
- **Versions.** `view` prints its version. Each write to plan.json,
  constraints.json or architecture.json stamps `.vibegraph/writer.json` with the
  newest version that wrote it, and an older version warns at start-up. `view`
  and `init` warn when a local and a global install disagree. Node below 20 now
  stops the CLI with the reason.
- **The boot screen says what the first pass is doing,** with counts:
  `parsing 248 of 248 files — a large tree…`, then `tracing threads from N
  entry points`.

**Python layouts**
- **A thin script is an entry point.** `from pkg.cli import main` then
  `sys.exit(main())` seeds at `pkg/cli.py:main`, labelled with the script, and
  `coverage` counts the script as reached. A `__main__` call that resolves to
  nothing still gives an entry, on the module, naming what it could not find.
- **Sibling modules imported by bare name link.** `import envfile` in `tools/`
  (Python puts the script's folder first on the path) already became
  `tools.envfile`, but `envfile.load()` never matched it. Aliased project
  imports (`import pkg.helpers as h`) had the same gap.
- **`from m import *` and `globals().update(vars(m))`** bind every
  module-level name of a project module, including the filtered-comprehension
  form. The parser used to drop star imports entirely. `coverage` says when a
  file binds names at run time.
- **A project folder is never a third-party tool.** Methods called on project
  classes (inherited ones too, `parser.feed()` on an `HTMLParser` subclass) are
  attributed to the project module; the stack index carries `projectModules`.

**Reachability**
- **"Never named" reads the source**, not just 80-character previews, so
  functions named in a long dispatch table are named. Comments and docstrings
  don't count as uses.
- **Framework callbacks** are their own reason: `handle_*` on HTMLParser,
  `visit_*` on NodeVisitor, `do_GET`, `emit`, dunders. They are no longer dead
  code.

**Rules**
- **A rule names one definition.** `callers-only` / `calls-through` targets take
  `file.py:fn`, `pkg.module.fn` or a bare name. A bare name with several
  definitions is UNVERIFIABLE as ambiguous, with the spellings to use; it is
  never merged. A call counts only when it is bound to that definition.
  Before, another file's same-named function produced false offenders.
- **`import-only`** takes a module's plain name (`envfile`) and otherwise
  suggests spellings ("did you mean …"). A rule on a module that exists and
  that nothing imports now PASSES ("satisfied"); it used to read UNVERIFIABLE,
  which exits 2.
- **`constraints add` runs the check first.** UNVERIFIABLE is refused unless
  `--force`; `--dry-run` shows the verdict and stores nothing; a rule the code
  already breaks is stored, with a note.
- **Folders of old copies** (versioned names, archive-style folder names, deeper
  mirrors of live files) are named at boot, in the export and in `check`, with
  the `.vibegraphignore` line. Their offenders are marked "historical copy".

**Hooks and the person gate**
- **A person's step also needs a terminal.** CLAUDECODE does not cross
  `wsl.exe`, so a Windows-side Claude's commands inside WSL looked like a
  person's. Person-only steps (plan agree, constraints ratify, …) are now
  refused when no terminal is attached; `VG_PERSON_NO_TTY=1` is the escape for
  a person's own script. `doctor` and `hook install --target wsl` say how to
  carry CLAUDECODE through WSLENV.
- **Edits through Claude Code's PowerShell tool are checked**: the post-edit
  matcher includes `PowerShell`.
- **`doctor`** names a hook whose Node or CLI path no longer exists (an nvm
  upgrade) and reports when each hook last fired. `hook install` warns when the
  Node it records is nvm's. The docs say hooks start "from the next session, or
  when Claude Code reloads its settings".
- **Less noise.** The prompt hook needs two distinctive words, or every word
  of a seed's name. Everyday words ("line", "keep", "date") route nothing, and
  test threads only come up for a prompt about tests. More than 8 affected
  tests are summarised by file. `hook run` always prints what it did.

**Plan and inbox**
- An open question that an agreed module or a promoted rule may already answer
  is marked "possibly answered by …", by location: a rule naming a new
  top-level folder answers "at the repository root".
- `inbox` lists without parsing (0.4 s on the field repository); `--sensors`
  runs the code-reading checks.

**Not done, with reasons:** streaming the parser's output (output size still
counts against the 384 MB buffer; ignoring is the fix today); naming an
external program run by path (`shutil.which("x")` stored on `self`, then
passed to `subprocess.run`) needs value flow through an attribute, which
VibeGraph does not guess; and a mixed-up loop effect (a pure helper charged
with a same-named function's file-system call) did not reproduce, so the
case is pinned by a fixture and nothing changed. The release-side item (wait
until npm serves a new version before announcing it) belongs to the publish
step.

Tests: test:serve-watch (5), test:python-layouts (12), test:field-hooks (6),
test:writer-stamp (3), test:historical-copies (2), test:plan-answered (2);
fixture `test/fixtures/python_layout/scripts_demo`.

## 0.27.8 — 2026-10-07

### Arrows say what they carry

Asked for: arrows in the code view and the thread view that mean more. A call
arrow said what went in (its arguments) and nothing about what came back, and
nothing showed one call's result being handed to the next.

- **The IR records every name an unpacking binds.** `a, b = f()` was an
  assignment named `?`; it now carries `targets: ["a", "b"]` (Python tuples
  and lists, `*rest` starred; TS/JS object and array destructuring, shorthand,
  renames, defaults, rest). Additive — `name` and node ids are unchanged, no
  snapshot moved.
- **What comes back.** A call edge reads `(args) → names`. In the code view a
  call into another file's stub gains an amber `→ names` line; in the thread
  view the edge label does the same. One rule, `src/shared/call_flow.ts`,
  serves both views.
- **Data-flow lines.** Within one function, a later call whose arguments read
  a name an earlier call's result was bound to gets a dashed amber line from
  producer to consumer, labelled with the names (`load ⇢ run_training` via
  `train_x, train_y`). The latest earlier binding wins (a rebinding takes the
  flow); `x.shape` reads `x`; strings and keyword names do not count. They are
  drawn over the layout and never move a card; in the thread view they appear
  only between drawn nodes, so the Primary rank stays quiet. Named limit: by
  name, not by value — no aliasing, containers or attribute stores.
- Tests: `test:call-flow` (5), `test:code-layout` (data-flow edge from the
  stub), `test:e2e-thread-dataflow` (fixture `test/fixtures/threads/
  dataflow_demo`: four lines with their names, the call edge's
  `("data.csv") → xs, ys`, amber labels). A label that finds no clear spot is
  still not drawn; every thread edge now carries its full text as
  `data-edge-carries`.

## 0.27.7 — 2026-10-07

### Cards fit their content

Reported: in the file view's card mode, cards stretched sideways with dead
space. Measured on the pump-wear example, a median of 109px of nothing per
card — a 108px right reserve every card kept for the hover action strip,
240px minimum widths, and import / call / return text counted at 7px a
character when it paints at 6–6.7.

- **The action strip rises above the card on hover** (a child of the card,
  so moving onto it keeps the card hovered) instead of being given 108px of
  every card; a card keeps a 16px right margin (`--node-action-reserve` and
  buildLayout's `ACTION_RESERVE`, one value).
- **Sized from the fonts painted:** import, return, raise and call cards
  measure their small label and their 11px / 10px text; an `except` block
  measures its label; the minimum widths come down (a short card is no longer
  held at 240px).
- **Long text wraps onto a new line in the card** (cap 560px, was 1000), and
  a card whose text wraps is as wide as its longest WRAPPED line — a long
  token moved whole to the next line no longer leaves the card at the cap.
- Median dead space a card: 109px → 26–37px (the margin and the arrow tips
  included). `test:e2e-big` gains `fileview-tight-cards.spec.ts`: the median
  card ends within 48px of its text, no leaf card carries more than 130px,
  and the strip on hover sits above its card.

## 0.27.6 — 2026-10-07

### The file view's code mode reads as the code's story

Asked: arrange a file's functions, objects and calls to tell the story left
to right — what runs first, what it calls, what it passes. The order was
already roughly right (call depth as columns), but nothing said why: the call
lines were off by default, a callee sat top-aligned with its caller wherever
the call was, and the story stopped at the file's edge. Now, all from the IR:

- **What runs first leads.** Module-level code that runs (`if __name__ ==
  "__main__":`, a bare call) is badged "runs first", and its group is laid
  out first; the card view gets the same ordering.
- **Every call is its own line**, drawn by default in code mode, leaving from
  the line that makes it and ending at what it calls, labelled with what it
  passes — the call's arguments (`model, train_x, train_y`).
- **Level with the call:** a callee sits with its header on the line that
  calls it, in call order, so the lines run straight across.
- **The story does not stop at the file's edge:** a call into another file
  ends at a stub beside its line — `load()` · `data.py` — in a lane of its
  own right of the caller, clear of the rows where its in-file calls leave.
- Edge labels render on the file canvas at all (its default edge had dropped
  them).
- The semantic-zoom e2e now pins 0.27.2's rule that a zoomed-out chip grows
  only into the room reserved for it (it asserted the old unbounded growth).

## 0.27.5 — 2026-10-07

### `view` loads in seconds, and re-reads only what changed

Reported on a 58-file Python project in WSL: `view` took minutes to show
anything. Measured: the server was up in 3.6 s, but every start and every
external save (another session was editing four files) ran the WHOLE pipeline
— all files re-parsed, all 1,180 threads re-extracted, 24–41 s a pass — and
the first draw waited for two of them.

- **The server's pipeline cache** (`src/server/pipeline_cache.ts`, the CLI
  envelope cache's rules): a file is parsed again only when its CONTENT
  changed; a thread is extracted again only when its seed or a file it walks
  changed after linking (every thread when a module path or a method moved);
  a new path, a changed parse-context file or a new tool parses everything.
  Kept in memory and under `~/.cache/vibegraph-knowledge/server/`, so a
  restart starts warm. Content hashes rather than git: an uncommitted edit is
  exactly what the watcher reports.
- **The last run's map at once:** a tab opened while the server starts is
  sent the previous run's project immediately (the "re-linking…" pulse is
  on), and the fresh one when the pass ends.
- **Each pass says where its time went:** `[Project] full pass 7.6 s — parse
  0.9, link 0.9, …` with why it parsed or extracted what it did;
  `VG_TRACE_WATCH=1` names the file that set off each re-parse.
- Measured (a copy of the project): a cold pass 26.7 s; a restart with
  nothing changed 9–11 s, with the map on screen at 3.8 s; one file edited
  while running 7.6 s (that file parsed in 0.9 s, no thread re-extracted).
  The e2e suites start every run on a fresh cache (`playwright.config.ts`).
- Still large: the project message is 32 MB for 1,180 threads; sending only
  what changed is the next step.

### `plan review --agree all`

`--agree` / `--reject` take `all` and a whole section (`processes:*`), beside
`section:id` lists; what the other flag names explicitly stays its own
(`--agree all --reject stack:yjs`).

## 0.27.4 — 2026-10-07

### One answer to "which machine is this"; skipping what is not live code

From running `view` in WSL (a Python project) and on Windows (a TypeScript project):

- **`src/server/host_os.ts`** decides what differs by machine — Windows, WSL,
  Linux, macOS — and every OS-dependent choice asks it:
  - **the browser:** on WSL, the Windows browser through interop (`wslview`,
    then `rundll32.exe`, then `powershell.exe`), started from a Windows folder;
    `xdg-open` in WSL usually opened nothing. On Windows, `rundll32`, so a `&`
    in the URL is never parsed by `cmd`;
  - **Claude:** on WSL a Linux Claude (e.g. `~/.local/bin/claude`) is used
    before a Windows one on the PATH (`/mnt/c/…`), which stays the last resort;
  - **Python:** the server spawns the interpreter `view` resolved (`python3`,
    else `python`, else `VG_PYTHON`) instead of the bare name `python3`
    everywhere — a Windows install with only `python.exe` works.
  `view` prints the host, Node and Python it runs with.
- **The CLI warns** (never stops) when Node is older than 20, and when the
  Windows install of the package is being run from inside WSL through `/mnt/c`
  — the cause of a slow `view` on the system's Node 18.
- **`.vibegraphignore`** at the project root: folders and files the project
  says not to read (a name anywhere, a root path, a glob; `VG_IGNORE` for one
  run). Every walker honours it — the parse, the envelope cache, the server
  and its watcher, the hooks, the system tier — and what it skipped is
  reported with the build folders already reported.
- **A parse too big for its buffer no longer fails in silence.** The output
  limit is 384 MB (was 64), and past it the error says how big and names
  `.vibegraphignore`; before, "parse_cst.py failed:" with an empty message.
  Measured on a copy of a project with 188 archived copies of its Python: the
  export now completes either way — 11 minutes and 10,198 thread contracts with
  `_archive/` read; 32 seconds and 1,178 without it. The export README says
  why each folder was not read (compiled output, or named in the file).
- **`view` no longer reinstalls black on every start.** The "one time"
  install probed only the environment libcst was found in, never the folder
  black had been installed into, so pip ran at each launch; it is now found
  there (129 ms).

## 0.27.3 — 2026-10-07

### Scrollbars

Every scrolling panel (the threads column, the side panels, the sheets) now
draws a slim rounded pill instead of the browser's default bar: muted at rest,
brighter and a little wider under the cursor, the thread accent while dragged,
floating in a clear track. Colours are tokens, so the light theme follows;
Firefox gets the closest it draws (thin, same colours). The code editor's
scrollbar uses the same three states.

## 0.27.2 — 2026-10-07

### Zoomed out, a container chip stays in its room

Reported with a screenshot: in a test with a loop over files holding a loop
over an awaited plan, the outer `FOR` chip's second line slid under the inner
chip, and the inner chip sat on the first card. Boxes are spaced for a chip
at 11px; below full zoom the chip's font grew with zoom-out (up to 64px)
inside the same width, so it wrapped taller than the room it was given. Now,
below full zoom, a chip is one line ending in "…", grown only until that line
fills its reserved height; the whole label stays its title and its tooltip.
The chip's width cap includes its padding (`border-box`), so a one-line chip
never runs past its container. `test:e2e-chip-long` now checks both shapes at
the overview tier too, with a fixture of the reported shape (red on 0.27.1:
chips on chips and on cards).

## 0.27.1 — 2026-10-07

### Finding Claude on every platform

Reported from Windows: "claude CLI not on PATH — Install Claude Code" while
`claude` worked in PowerShell, and Chat, Analyze, Intent, READMEs and `scope`
all failed. Four copies of the lookup split `VG_CLAUDE_BIN` on spaces and
started the bare word `claude` with no shell — which on Windows finds only a
real `.exe`, never npm's `claude.cmd` — and searched PATH alone.

- **One resolver** (`src/server/find_claude.ts`), used by every Claude call:
  the one-shot spawns and tier routing, the GUI chat, `classify` / `scope` /
  `architecture --propose`, and the startup check. A test fails if any other
  file reads `VG_CLAUDE_BIN` or starts `claude` itself.
- **Order:** `VG_CLAUDE_BIN` (a path used whole, a JSON array, or a quoted
  command line), the new per-user `config set claude.bin`, PATH searched as
  the OS does (npm's Windows wrapper followed to the package's `claude.exe`,
  or its JS entry run with this Node), then the install places — native
  installer, npm's global folder, Homebrew, `~/.claude/local`, the editor
  extension's bundled binary (newest, labelled). `VG_CLAUDE_ARGS` adds
  arguments; a pinned `--model` is read from the parsed arguments.
- **Never through a shell:** a prompt with `& % ^ "` reaches Claude as
  written.
- **`doctor`** says which Claude was found, how, and its version (`--version`
  once, cached by mtime). When none is found, the message lists every place
  tried and both fixes, instead of "install".
- **The classifier** (`classify`, `scope`, architecture proposals) no longer
  passes `--dangerously-skip-permissions`: it allows read-only tools and keeps
  the deny list, so your own permission policy still applies.
- **Behaviour change:** a bare `node` in `VG_CLAUDE_BIN` now means the Node
  running VibeGraph; a relative script path is resolved where it was set.
- Verified on Windows with npm-only Claude Code (only `claude`, `.cmd` and
  `.ps1` on PATH): it resolves to the package's `claude.exe`.
- Found on the way, not fixed: `test:e2e-hooked-run`'s blocking case fails on
  this machine at 0.26.0 too (the run completes without the post-edit block);
  it predates this change.

## 0.27.0 — 2026-10-06

From a field review of 0.25/0.26 on a finished project (the direction
review): the map drew wrong facts, and the plan did not follow the project.
Worked as the review's modules, cheapest and most misleading first.

### Refused attempts are not writes; keys only from the payload (M5, M7)

- **Attempts** (`src/server/attempts.ts`). A live check or probe that tries
  writes the platform must refuse was drawn as those processes writing. A
  write is now an ATTEMPT when it sits — directly, or through its enclosing
  function at every call site — inside an attempt wrapper: a call named like
  one (`attempt`, `expectRefused`, `assert.rejects`, `….rejects`) or a project
  function shaped like one (its `try` calls one of its parameters and its
  `catch` returns), with the text around it expecting a refusal; or when its
  file is declared negative (`"negative": [globs]` in
  `.vibegraph/operations.json`). A site expected ALLOWED (a control) stays a
  write. An attempt is drawn red and dashed, is its own operation in
  In → Process → Out, and never makes a box "write".
- **Keys from the call that crosses, only.** A zone edge's keys come from
  the store call's own node (by id and line), never from a call on the same
  line (`results.push({ check, expect, got })`); a constructor's options
  (`new Client({ readOnly })`) are not a payload; a hop's keys come from its
  own call even when sibling calls share a structural id (crossings now
  record their `line`).
- **Two false data operations gone:** a call that wraps another operation on
  the same zone is the container, not the operation; a string / array
  built-in on a parameter (`b.replace(…)`) is never a write.

### Runtime processes, not packages; runs-as from evidence (M3, M4)

- **A process is a box** (`arch_model.ts`). An entry point whose file
  listens, or that another project file starts with a local spawn / fork /
  exec, is its own box (`cluster:process:<root>:<file>`, `runtime: {how,
  by}`) instead of a member of its package's cluster; the one-shot scripts
  and CLIs of the package stay together. A file with routes is already its
  framework's API box. A shell script running another script is a step of a
  one-shot job, not a process start; a platform's remote command
  (`stream.exec`) is not a local start; an ambiguous hop (one literal,
  several parsed files) is evidence for none. Bird's-eye never folds a
  process into its package.
- **Who it runs as, from the code** (`arch_identity.ts`, `identity` on the
  box): an identity-shaped env var it — or a module it imports — reads
  (`…_PERSON`, `…_USER`, `…_ROLE`, `…_ACCOUNT`, credentials, and a
  `…CONFIG_PATH` when it holds a platform / database / cloud client); one its
  starter passes in the spawn's `env`; an identity its starter creates for
  the run (`createRunIdentity`, `createAccount`, …). Strongest first. No
  evidence, no badge.
- **The plan names, never asserts.** A plan process with `entryPoints` is
  ANCHORED to the box running them; one placed only by `at` is LOCATED, not
  anchored (said on the box) and gets no runs-as badge from the plan. An
  anchored process shows the plan's principal only when the code shows an
  identity source — and an identity created per run wins over the plan's
  name, with the disagreement in its notes.
- **A writer must hold a client for the store.** Logic shared with the real
  writer, run by a process with no edge to the store's client tool (an
  offline tool given an in-memory store), is not drawn writing the store;
  the count is in the notes.
- **Decision structures sit where they run:** placed by the threads that run
  their evaluating functions, or that run steps in their file, a running
  process outranking a library or CLI that shares the logic.

### One decision inbox, terminal and GUI alike (M11)

The review's finding: decisions were made in the terminal and person-only
steps (refused under Claude Code, rightly) piled up where nobody looked.

- **`vibegraph-knowledge inbox`** (`src/server/inbox.ts`) lists every step
  waiting for a person — plan proposals, a proposed objective, changes to
  rules, rules an agent stated, an architecture groups proposal, scopes,
  skill and software-spec drafts, and open questions at the cap — each with a
  stable id and its evidence; exit 1 while any waits. `inbox agree|reject
  <id>…` (or `--kind <kind>`) decides through each store's own operation; a
  person's step, refused under Claude Code.
- **The Stop hook ends each Claude turn with one line** when something waits
  ("5 decisions await the person (…): `vibegraph-knowledge inbox` in a
  terminal outside Claude Code, or the Inbox in the viewer. Do not decide
  them yourself"), and the session-start orientation says the same (it
  replaces the plan-only "Review backlog" line).
- **The Inbox panel** — a toolbar button with the count (shown while
  something waits), the same list grouped by kind, Agree / Reject.
- Found on the way: the panels-below-toolbar e2e had been red since the
  0.22.0 PanelSheet (it searched for a right-edge box and closed through the
  scrim); it now measures the sheet — a modal stacks above the toolbar, a
  docked sheet starts below it.

### Decisions in the plan; the plan follows the project (M1, M9, M10)

The review's finding: the important decisions were made in the terminal and
recorded everywhere except the plan — in a question's own text ("Likely not
needed: …", "ANSWERED: …"), a handover note, commit subjects, the code — so
the map kept drawing a store the project had decided against.

- **A decisions ledger** (`plan.decisions`, `src/server/plan_decisions.ts`).
  A decision says what was decided, where it came from (`open:q11`,
  `commit:<sha>`, `doc:<file>:<line>`, `sensor:<key>`) and the plan edits it
  implies (`effects`, the ordinary ops). An agent's decision waits PROPOSED;
  a person agrees it once and its effects apply together — and a decision
  from a question closes that question with it. New ops: `decide`,
  `supersede`, `agree-decision`, `reject-decision`.
- **Supersede** is first-class: the item is `dropped` with `supersededBy`
  and `supersededWhy`, leaves every map and the "planned, not built" chip,
  and stays on the record (`plan show` → "Superseded"; the hooked session's
  plan says "Superseded — do not build"). An agent's supersede becomes a
  proposed decision.
- **Drift sensors** (`src/server/plan_sensors.ts`; zero tokens; they WRITE
  NOTHING): an item resting on a question that says it is not needed → a
  supersede; an open question that begins ANSWERED → a decision that closes
  it; a running process no planned process covers → add it; a process that
  creates its own identity per run with no principal for it → add one; a
  planned process placed only by `at` while the code runs one of that name
  elsewhere → anchor it; an item still unbuilt 30 revisions on while half
  the processes are built → supersede, or keep; a commit subject or a line
  of `HANDOVER.md` / `DECISIONS.md` / `docs/decisions.md` that records a
  decision → record it (one that says "q10 answered" is folded into q10's
  finding as more evidence). Each finding is an inbox item with its
  evidence and effects; agreeing records the decision and applies them,
  rejecting records the "no", so it does not come back. Groups that drifted
  from the code and stale scopes are listed as things to look at.
- `inbox` now parses the project to run the sensors that read the map
  (`--quick` skips that); the Stop hook's count includes the ledger and the
  sensors that need no map.
- Measured on the reviewed project (a /tmp copy): q11 → supersede the query
  projector and its store; q8, q9, q10, q13 answered, each with its commit;
  a process's per-run identity → a principal; the three runtime boxes no
  ratified group holds → "groups have drifted".

### Store names built at run time; live next to declared (M6, M8)

- **Names followed further** (zero tokens). A hole filled by a loop variable
  over a literal table (`for (const [key, part] of PARTS) … entityPath(id,
  part)`) is every value of the table — one data operation per family; a
  plain function around a parameter (`/labels/${docIdFor(p)}`) is still that
  parameter's hole; `this.#m()` links to the class's own private method (a JS
  private method cannot be overridden); an object assigned after a typed
  declaration (`let ops: Ops | undefined; … ops = { save: … }`) implements
  the port. On the reviewed project (a /tmp copy) the gateway now reads
  status, provenance, labels and every entity part and writes requests, and
  ingest writes the parts and their labels — from the code alone.
- **Stated where nothing can follow** (`src/server/registered_access.ts`).
  `.vibegraph/operations.json` takes `paths` (a helper → its family) and
  `access` (the operation at a file:line, with a one-line why). Each such
  operation says STATED on its edge with the reason; without the file nothing
  is guessed; an unknown family is reported, not drawn. The reviewed
  project's flow studio — watching a list its deployment model builds at run
  time — is drawn this way.
- **Live next to declared** (`src/shared/live_inventory.ts`,
  `src/server/topology_live.ts`). `topology live` also takes an INVENTORY —
  any JSON listing named resources (a platform's own listing tool) — or
  `--from <file>`; zones match by name only. The CLI, `topology show` and the
  store card read "N declared · M provisioned · K live identities", with the
  never-provisioned zones and the undeclared live resources listed.
- **A catalogue word is not a writer**: `owner-of-entry`, `any-writer` and
  the like are dropped from a store's writer count.

### A direction from nothing; groups re-formed from facts (M2, M12)

- **`plan observe`** (`src/server/plan_observe.ts`, zero tokens): the
  direction the code already takes — each process (a running one by its
  entry file, the rest by package; names shared by several get their package
  prefix), who it runs as (one principal per identity the code shows), the
  stores and zones it touches — as plan items an agent would propose, each
  `groundedIn` the fact. With no plan it starts one (a person's step: refused
  under Claude Code) whose objective says it is not stated, and asks for it.
  On the reviewed project (a /tmp copy, plan removed) it finds the decider
  (its own identity per run), the gateway (its partner identity), the flow
  studio, the app server and the admin tools.
- **`plan draft --direction`** (spends tokens, opt-in): the project's own
  prose — README, CLAUDE.md, HANDOVER.md, docs/**.md, recent commit
  subjects — goes to the draft, which may now answer `objective` (a
  "Proposed objective" question a person adopts; the citation is not carried
  into the objective) and `name` (a label for an observed process) beside its
  items; every line passes the same quote gate, an unquoted one is INFERRED.
- **`architecture --regroup`** (`src/server/arch_regroup.ts`, zero tokens):
  groups re-formed by the identity the code runs each process as (and its
  port — `runtime.port`, read off the process's own `listen` call), then by
  package. A label says only what every member shares and is REBUILT from the
  members on every derive (`labelFrom: "facts"`,
  `src/shared/arch_fact_label.ts`). Pending in replace mode: ratifying
  replaces the groups it was formed against. The inbox offers it when the
  groups drifted.
- **Bird's-eye** folds a generic transport library (`@grpc/grpc-js`,
  `fetch` — role http-client, not essential): it says how a process talks,
  not to whom. Overview and Tools still draw it. The reviewed project's Real
  Bird's-eye: 16 boxes → 14.

## 0.26.0 — 2026-10-06

### In → process → out for every box (part 1 of 3: the facts and the words)

From a field note: a box's card said what it IS (a role, its funnel, call
sites) and never what data reaches it, what it does with it, or who takes
what it produces.

- **One vocabulary** (`src/shared/operations.json`): 13 processing words —
  serves, renders, calls, runs, routes, reads, writes, watches, stores,
  queues, decides, validates, transforms — each with a definition, an icon,
  a colour token and the IR evidence that implies it. A project may ADD words
  in `.vibegraph/operations.json` (a redefinition is refused with its reason).
- **`src/shared/node_io.ts`**, zero tokens: a box's In and Out rows follow the
  DATA (a read brings data back to the caller), each with the keys the call
  spells, the stated and planned rules on that edge, and through a store the
  path on — who takes what it wrote, who wrote what it reads. Its process is
  the vocabulary's words whose evidence is on it, each citing that evidence.
  What the IR cannot see is said ("no reader of this is seen in the code").
- Zone edges now carry the payload of the access call (`writeDoc("status",
  id, { phase })` → keys `phase`).
- `architecture.md` gains **What each box does (in → process → out)**.

### In → process → out on screen (part 2 of 3)

- **The inspector is an In → Process → Out card.** Click a box: **In** lists
  who sends it data (a store's reads included, since a read brings data
  back), each with its operation, the keys as JSON chips, the rules on that
  edge as rule chips, and through a store who put it there; **Process** is
  the box's words as pills in their colour — click one for its definition
  and the evidence; **Out** lists who takes what it produces, with the keys
  and who reads it next. Click a row and that path lights on the map; the
  rest dims. Chips are the software-spec chips.
- **Payload chips on the edges.** An edge that carries an operation or keys
  the code spells shows them as chips — the operation first, then the keys,
  then a short protocol — in exactly the room the router left for its label;
  what does not fit is "+N" (all of it on hover and in the inspector). A
  planned boundary keeps its "· N keys · 1 rule" label.
- **Words on the cards at Detail** (Tools, Payloads): each card carries its
  process words; the card's height counts them, so routes go around them.
- A project's own words (`.vibegraph/operations.json`) reach the screen
  (carried on the envelope, never written to an export) and draw dashed.

### Scope this node (part 3 of 3)

Where the code says little about what a box does (on the field project, 4 of
25 boxes — SDKs and platform clients), Claude can describe it — under the
same rules as the architecture proposal.

- **The dossier** (`src/server/node_scope.ts`): the box's call sites as
  numbered lines, its edges by id, any ratified software spec's definition
  and operations, and what the code already shows. Only those are citable.
- **The gate**: a word outside the vocabulary and a box that does not exist
  are refused and named; a citation it was not shown, or the box's own id, is
  dropped; a claim left uncited is kept as INFERRED (faded).
- **Proposed, then a person's decision.** The scope waits in
  `.vibegraph/architecture.json` (`scopes`) and changes nothing until it is
  ratified — in the inspector (**Scope with Claude** → Ratify / Reject, with an
  optional note to steer it) or with `vibegraph-knowledge scope <box>` /
  `scope ratify|reject <box>` (refused from Claude Code). A ratified scope's
  words and rows join In → Process → Out marked *scoped*, and
  `architecture.md` carries it.
- **A scope goes stale with its code.** Each scope records a hash of what it
  was shown (the citable code lines, edges and spec lines — not the list of
  other boxes, so a box added elsewhere stales nothing). When that changes it
  reads STALE in the inspector, in its words' evidence, in `architecture.md`
  and in `scope list` (exit 1); the flag is worked out on read, never stored.
- **Over MCP.** `vibegraph_node_io` answers any box's In → Process → Out —
  over the same map the GUI's Real view draws (store cards, decision
  structures, outside callers), with its scope — and names the nearest ids
  for a wrong one; `vibegraph_scope_node` drafts a scope (spends tokens), and
  ratifying stays a person's step.
- The scope button appears only on boxes the code derives (a store card, a
  decision structure or an outside caller is already drawn from facts).

## 0.25.0 — unreleased

### The System view: the project in its own words, simpler as you zoom out

From a field report on a finished project: the Real map showed the central
store as a five-zone "file store", none of the identities, no outside caller
and no decision structure, even though plan check called them realised; the
Overlay drew 11 zones for 5 families and the store twice; and Bird's-eye,
Overview and detail drew the same boxes in Plan and Overlay.
[docs/guide/VISUALISATION.md](docs/guide/VISUALISATION.md#3-start-with-the-architecture-map).

- **Real says what plan check found.** A process plan check calls realised
  carries the plan's name ("named · plan"; the code's name is in the
  inspector) and badges who it runs as. Each store is one card under its plan
  or declared name with its declared size and writers ("order ledger · 7
  zones · 5 writers"); the zones the code touches sit in its box, labelled by
  the plan, sized by the declaration, badged by who may write them, and a
  zone only one identity writes gets a "written only by …" box. A process that
  serves calls (routes, a `.listen()`) has an **outside caller** in front of
  it: the plan's external process when one has a boundary to it, else
  "Outside callers". Each declared state machine and decision tree is a card
  on the process that evaluates it; the declaration's and the code's reading
  of one structure are one card. The plan's flows are a **Flows** list: pick
  one and its path lights up.
- **Overlay matches by identity, not label.** A zone by its families, a
  process by its entry points or its `at` path, a store by its id or the tool
  it is reached through. A matched plan item adds its name and "planned ✓" to
  the real box and is never drawn again.
- **Every mode zooms semantically.** Bird's-eye: processes, stores, outside
  callers, decision structures and trust boundaries; zones and the store's
  SDKs fold into the store card; everything planned but not built folds into
  one "N planned, not built" chip; unclassified tools are left to Tools.
  Overview adds the zones; Tools / Payloads draw everything. Going from
  detail to Bird's-eye never adds a box, and switching Real / Plan / Overlay
  keeps your zoom.
- **The map shows the zones plan check sees.** A call to a planned store's
  `access` function with a literal zone is drawn as that zone, as plan check
  already counted it.
- **The System view opens on the project.** If Subsystems is remembered on a
  project with no subsystem tier, the map is drawn instead of an empty
  canvas, and a launchpad chosen only because the architecture had not
  arrived yet gives way to the map when it does.
- **Topology freshness on Windows.** A source registered with its inputs as
  one space-separated string (as a Windows shell passed them) matched no file,
  so it read stale for ever after every run. Inputs are now split on spaces
  and commas, `\` becomes `/` and a leading `./` is dropped, in `topology add`
  and for sources already registered; a run whose inputs match nothing says
  so.

## 0.24.0 — 2026-10-05

### The plan's open questions: shown whole, closed on purpose, kept on the record

From a field report (plan revision 205, 9 of 10 questions open): the only
control on a question was "✓ Answered", which read as a status badge, so the
operator could not tell how to close one; a dropped question was deleted and
looked like a broken panel; long questions were clipped to two lines with
the answer in the clipped part; and in "Everything" the questions sat
10,000 px down.
[docs/guide/VISUALISATION.md](docs/guide/VISUALISATION.md#8-planning--a-hypothetical-project-beside-the-real-one).

- **Shown whole.** A question card grows with its text, which wraps; no line
  clamp, no ellipsis, no inner scroll. A question may now be up to 1,200
  characters, room for the answer as it is found.
- **Close and Drop are labelled actions.** "Close — answered" and "Drop — not
  needed", each confirmed, each with an optional note recorded in the plan
  history (`close open q3 — <note>`). "ANSWERED …" at the start of a question
  shows as a passive tag. A person's step: refused from an agent, and from the
  CLI under Claude Code (`plan close|drop|reopen open qN [--note]`).
- **Closed and dropped stay on the record.** A collapsed "Closed and dropped
  (n)" group shows each one's state, revision, who, when and note, with
  Reopen. Only open questions count against the cap of 10. `plan show` lists
  them.
- **Reachable.** A summary near the top of "Everything" ("9 open questions (cap
  10) · 4 look answered") jumps to the questions; at the cap, adding one more
  lists those that look answered with "Close all answered" (one confirm naming
  every id).
- **The panel follows edits made elsewhere.** A plan or architecture store
  changed by the CLI or another session reaches an open panel within a second
  (they are polled by modification time: an atomic save replaces the file, and
  the directory watcher lost it after the first one).

### The map: the plan switch and legend below the lens bar

The Real / Plan / Overlay switch and the legend sat on the lens bar's row and
covered its end on narrower windows. The lens bar now publishes its measured
bottom edge; the proposal bar, the switch with the legend under it, and the
node inspector all start below it.

## 0.23.1 — 2026-10-05

0.23.0's content, published whole. 0.23.0 (like 0.21.1) went to npm with 3
files instead of ~93: the package's build output is never committed, and it
was published straight after a fresh export with nothing built. `npm
publish` now builds the package itself (`prepublish.mjs`, run as
`prepublishOnly`) and refuses to publish if the CLI bundle, the viewer or the
parser scripts are missing. Use 0.23.1, not 0.23.0.

## 0.23.0 — 2026-10-05 (broken publish: 3 files — use 0.23.1)

### Architecture groups that stay true as the project grows

A ratified group used to name exactly the boxes it wrapped, so every cluster
added later fell outside every group without a word, the proposing model
never saw the plan, and a ratified map was never re-checked.
[docs/guide/VISUALISATION.md](docs/guide/VISUALISATION.md#3-start-with-the-architecture-map).

- **Membership by rule.** A group carries `match` rules over facts the map
  already holds (folder, package root, family, framework, tool role or name;
  `src/shared/arch_rules.ts`) beside the boxes it names. Code that fits a rule
  joins the group on the next change, with no model. A named box stays put;
  otherwise the most specific rule wins; `exclude` keeps a box out.
- **The plan in the proposal.** Claude sees the objective and the planned
  processes, modules and stores with their folders, is asked for rules that
  will hold as the plan is built, and may anchor a group to a planned item
  (`planned`, citable as `plan:processes:<id>`) before its code exists. The
  zero-token **Seed groups** gives every planned process a rule on its `at`
  folder; one not built yet waits instead of being refused.
- **Drift since ratification.** Ratifying stores a baseline. On every change
  the map compares against it (`src/server/arch_drift.ts`): new clusters the
  rules placed are counted; clusters no group holds, a new deployment unit, a
  new planned process or an emptied group are *substantial* and the bar offers
  **Update groups** — a model extends the ratified groups (fixed: it may only
  add), a person ratifies. CLI `architecture --drift` (exit 0/1/2) and
  `--update`.

**Behaviour changes:** `--seed-plan` seeds unbuilt planned processes as
waiting groups; the map re-reads `architecture.json` and the plan when they
change on disk, not only on a re-derive.

## 0.22.0 — 2026-10-05

### Rules you can review, one panel frame, one colour per kind of thing

From a field inspection of the viewer: the stated rules were reachable only
half-way down the Agent Manager's legacy run form, with no id, no verdict, no
proposals and no Accept button; every panel was a different shape in the same
grey; a plan's verdicts were walls of italic prose. Six changes,
[docs/guide/VISUALISATION.md](docs/guide/VISUALISATION.md#7-knowledge-that-survives-rules-skills-stack).

- **One colour per kind.** A single table (`src/shared/kinds.ts`) gives each
  kind of code object a hue and an icon — process, function, module, store,
  zone (dashed), path, type, JSON, XML, identity, setting, external service,
  rule, open question (dashed). Every chip and the legend (**Key** in any
  panel) derive from it; adding a kind is one row. A kind comes from a fact
  the analysis holds, never from the words. Clicking a chip goes to the object.
  Verdicts are a different shape (a pill with a dot).
- **A light theme.** The toolbar's theme button: dark (the default, as
  before), light, or follow the system. The code view stays dark.
- **One panel sheet.** Plan, Rules, Stack, Agent Manager, Direction, Models and
  the Board open in the same centred sheet (`min(1100px, 92vw)` ×
  `min(820px, 88vh)`), each with its own faint tint, a tab row to switch
  without closing, a section column, Esc to close, and **Dock** to keep it at
  the side. A pin opens the Board docked, so the graph stays usable.
- **Concise plan items.** A header line and at most three labelled bullets of
  chips, longer lists cut to three and "+N", the verdict prose folded under
  "Why realised · 14 files · 9 entry points", a scorecard that filters.
  `plan check --json` findings carry `facts` (the bullets, typed chips) and
  `numbers` beside `detail`.
- **A Rules panel.** Its own toolbar button, with a badge counting reviews that
  wait for a person (agent-stated rules plus open proposals). Each rule shows
  its id, who stated it and its live verdict from the same function
  `vibegraph-knowledge check` prints (`src/server/constraint_report.ts`, now
  shared). **Awaiting you**: Ratify / Remove an agent's rule; Accept / Reject a
  proposal shown before and after. The thread view gains a **rules** chip
  listing the rules on that thread.
- **History names the person.** Accept, reject, edit and ratify — from the
  panel or the CLI — record `who` (git `user.name`, else the account name);
  a rejection and a ratification are recorded too (they were not).

### Thread view: `if` and `try` boxes no longer cover cards

On a script thread whose functions call the same helper from many `if`
blocks, a box stretched from its own call site to wherever the shared card was
drawn, over every card between (one 276-card thread: 99 cards straddling a box
edge, sibling boxes overlapping, chips on cards). Four causes, all fixed:

- A card several calls reach is drawn once; a box now wraps only the members
  placed by a call written inside it (the call site's structural id starts
  with the box's). A block whose calls are all drawn elsewhere keeps its old
  box only if that covers no other card.
- A box hugs the column of its own calls; a call nested in another call's
  arguments, drawn one column right, no longer widens it over other callees.
- Boxes are sized from the cards' measured size, not a 200×75 guess; rows are
  spaced by their tallest measured card on threads up to 400 cards.
- The row spacing that reserves room for box chrome never saw the boxes in the
  live view (the drawn thread carries none); it is now given them.

**Behaviour changes:** panels no longer open as right-hand drawers (use Dock);
opening one panel closes another; the Stack panel's "state a policy" opens the
Rules panel's form; the brief's light-theme chip lightness (30%) failed its own
4.5:1 test on teal, so light chips use 25%.

## 0.21.1 — 2026-10-05

### A large Resources lens stays responsive

On a topology where every principal may read every zone, the lens drew one
edge per grant. A generated catalogue of ~50 zones and ~24 principals drew
over 1,500 edges, spent ~0.4 s laying them out on every open, panned slowly,
and laid out again whenever the project re-derived.

- **Reads that carry no information per edge are folded onto the cards.** A
  zone every principal may read says "read by all N", and a principal that may
  read every zone says "reads every zone". If the remaining reads still exceed
  150 edges, they are summarised on the zone cards too. Writes and drift are
  always drawn.
- **Select a zone or principal to draw its reads.** The cards stay where the
  folded map put them, so nothing moves when you click.
- **A large map is laid out behind a spinner.** Over 600 cards and connections,
  the layout runs after a paint, so the click returns at once. Over 200 edges,
  only what is in the viewport is rendered.
- **No re-layout when nothing changed.** The app ignores a topology reply
  identical to the last one, and the server reuses the derived topology until
  the next derive pass.

Measured on the 1,260-grant fixture (`test/fixtures/topology/scale_demo`):
60 edges instead of 1,260, layout 31 ms instead of 383 ms. On a real 1,513-grant
project: 200 edges, no long task while panning.

**Behaviour change:** universal read grants no longer appear as edges. Select
the zone or principal, or read the card.

## 0.21.0 — 2026-10-02

### Where data lives, decided at run time ("the location split")

Seven fixes from a field report on a system that builds each resource name at
run time (configuration plus a key looked up in a table), decides who may
write each zone in a function, reaches the store through injected functions,
and chooses each process's identity by configuration. Every piece was already
in the IR; these join them.
[docs/guide/DATA-ARCHITECTURE.md](docs/guide/DATA-ARCHITECTURE.md#where-data-lives-decided-at-run-time).

- **M1 — one pattern type.** Catalogue paths, built names, zone names with
  holes and plan globs are compared as patterns everywhere: `record_{Type}`
  covers `record_X`, and `request_*` covers `request_{Role}__{Person}`.
  Transforms (lowercase, `_` to `-`) apply to literal runs only.
- **M2 — resource names and zones verified by the table.** A builder fed from
  configuration names each zone's resource, typed and with its default:
  `acme-ledger`, from `{BUCKET_PREFIX=acme}-{zone}` and its transform chain.
  `plan check` realises a planned zone when the zones the code declares unify
  with what it holds, instead of looking for a literal in the router.
- **M3 — effective writers.** In the function that builds the writer map from
  the catalogue, later `out.zone = [...]` replaces and `add("zone", [...])`
  extends, with string constants resolved. A key built at run time is listed
  with its line.
- **M4 — the call path behind a write.** A write charged through reach carries
  the path its process's thread takes to it (`decider via main.ts →
  onRequest`), preferring the process's declared entry point.
- **M5 — structural implementations.** A class with every required member of
  an interface implements it without saying so. It is reported as
  `structural` and never walked in threads.
- **M6 — who a process signs in as.** Read from where its entry point builds
  its client: a literal config, an env variable's default, a settings field,
  or a documented launch line or `package.json` script that sets the
  variable. A write's own client is followed back to its identity. A
  process's `runsAs` is proposed, never applied. A script that signs in once
  per person acts as many, and says so.
- **M7 — one topology model.** The derived topology joins every reader: the
  rule checks (`single-writer` on a derived zone is now checkable), the
  `topology` commands, `plan check`, the lenses and the export. A role no
  declared principal holds is still an answer to `who-writes`.

## 0.20.1 — 2026-10-02

Three findings from running 0.20.0 on a real plan, each fixed generally.

- **A store write is charged to the processes that reach its function, not
  its file.** The write matrix placed a write by the folder its file lives in,
  so a file holding one process's write closure and another process's
  read-only helper charged the write to both. It is now placed through the
  threads that reach the enclosing function. An entry point maps to a planned
  process by the plan's `entryPoints`, else by the process that owns the entry
  file. A write reached only from entry points in no planned process reads
  unverifiable, saying why. File ownership is the fallback only for code no
  thread reaches.
- **A planned tool is realised through its software spec and its store.**
  A planned database tool read "drifted: the code uses <another db library>"
  while the store of the same name was realised through the platform SDK. A planned tool now also matches
  the packages its ratified software spec names as its identity, and the tools
  a same-named planned store is reached through. The finding says which.
- **The system map draws the store's zones.** Each zone the code writes, reads
  or watches is a box, grouped the way the plan's store groups families when a
  plan is open. Every process doing so is an edge labelled write, read or
  watch. A zone no operation reaches is not drawn.

## 0.20.0 — 2026-10-02

### The data architecture, read from the code (eight modules)

Systems on a shared data platform keep their architecture in data tables,
computed resource names, SDK verbs, injected I/O and documents two processes
share. `export` now derives all of it from the IR, with zero tokens, as
`data-architecture.md` (`data_topology.json` with `--with-ir`); its topology
joins the declared one as the lowest-ranked source, so the Resources and
Decisions lenses work without a generator.
[docs/guide/DATA-ARCHITECTURE.md](docs/guide/DATA-ARCHITECTURE.md).

Measured against a reference architecture a project's own team wrote for a
sync-document platform (178 facts, scored section by section by
`scripts/dev/score_reference.mjs`): **14 → 157** found. Each module was built
against two codebases unlike the reference first (`test/fixtures/declared/`: a
TypeScript billing service on a broker, a Python object-store pipeline). The
21 not found are stated: principals (in a local, ignored file), the link from
records to the fields a fold reads, two SDK calls whose receiver is an untyped
callback parameter or an array element, and three flow steps that need a zone
list computed at run time.

- **Literal tables:** a module-level constant holding data keeps its rows in
  the IR (`table`), in TypeScript and Python.
- **Name patterns:** a small pure builder is stamped with the pattern it
  returns (`returnsPattern`). Call sites fill its holes from literal
  arguments, through locals, agreeing callers and router functions;
  everything else is "computed at file:line".
- **SDK effects:** a receiver is tied to its tool through imports, typed
  parameters, constructors, factory return types and class fields. The verb
  names the effect (read / write / admin / watch / grant), payload keys are
  kept, and an untied effect-looking call is listed.
- **Injected capabilities:** a call through an interface-typed parameter
  links to every implementation (a returned object literal, a typed constant,
  a subclass). The TypeScript linker adds `viaInjection` edges, so threads walk
  into the adapter; test fakes are counted, never walked.
- **Stores, zones, families:** these come from a catalogue table and a naming
  record, with writers and readers as grants.
- **Data-coupled flows:** a family written in one process and watched or read
  in another, including writes made through a port or a project funnel. The
  order is never claimed.
- **Decision structures:** state machines and decision trees are recognised
  by shape, linked to their evaluating functions and declared evidence.
- **Library vs deployable** (`plan check`): a process with nothing of its own
  is not built (it read "realised (0 files)"). An entry point named like the
  process outside its folder is reported. Derived writes reach the write
  matrix, which used to pass zones the code writes as "no write to it yet".
- **TypeScript calls in argument objects** (`send({ topic: topicFor(t) })`)
  are minted as nodes, as Python mints keyword arguments' calls.
- **`docs stamp <path>`:** a byte-identical regeneration no longer stays stale
  for ever.
- **`constraints.json` round-trips:** unreadable rules and unknown fields are
  carried through, their ids are never reused, and a file of an unknown
  version is never rewritten.

## 0.19.0 — 2026-10-02

### Fixes from field use

- **Thread view: long block headers wrap; nothing overlaps.** A container
  chip such as `FOR [label, sid, doc] of [[ …a long literal… ]]` ran far off
  its box to the right. A chip is now never wider than its own box, wraps
  onto at most two lines, and ends in "…" past that (the whole label is its
  hover title). The layout leaves room for the wrapped chip and for the
  nested boxes' headers between rows, and an inner box paints above its
  outer one, so a FINALLY chip is no longer buried under the box above.
  Pinned in both orientations by `test:e2e-chip-long`.
- **No more mojibake from Python on Windows.** `→` read as `â†'` because
  Python decoded and encoded the pipe in the Windows locale (cp1252). Every
  script now reads and writes UTF-8, and the app and the CLI set
  `PYTHONUTF8=1` for the interpreters they start.
- **`software plan` adds what fits, instead of refusing the lot.** A spec
  with 25 rules was refused whole ("policies: 25 items, over the cap of
  10") and nothing entered the plan. The rules now go in core first, as many
  as the plan has room for. The ones that did not fit are named in the
  reply, and `--rules s1,s4` chooses which. Updates to rules already in the
  plan take no room. The Plan panel's button behaves the same way.
  `test:software-plan-cap`.

### Declared topology (topology brief, Modules 1–6)

On a shared data platform the architecture that matters is declared as data
and its resource names are computed at run time, so static analysis showed
none of it. A project now hands it over through a generator it owns. Zero
tokens, opt-in, and a project with no generator sees no change.
[docs/guide/TOPOLOGY.md](docs/guide/TOPOLOGY.md).

- **`topology add|remove|list|run|show|check`**: register a generator
  (command + inputs). Its JSON output is validated against
  `schemas/topology.schema.json`: stores, zones, families, principals, grants,
  routers, state machines, decision trees, each item optionally citing
  `file:line`. Output is stored under `.vibegraph/topology/`, stale when the
  inputs' content changes, re-run by `export` (which writes `topology.md`) and
  flagged by the session-start hook.
- **Resources lens** and **`topology who-writes | can-write | touches`**:
  stores as boxes of zones, principals with read / write edges (roles
  expanded, grants cited), each zone with its router's threads. `touches`
  reads the IR of the functions a thread walks.
- **Rules over the topology**: `single-writer` (declared form: `zone`,
  `writer`), `writer-subset`, `no-write`. A missing, undeclared or STALE
  topology reads unverifiable, never a pass.
- **Decision structures**: state machines and decision trees in the JSON. The
  **Decisions lens** links each node to its evaluating function, the families
  it reads, their zones and who may write them; `topology explain
  <tree>:<node>` prints the same chain.
- **`topology live --command`**: a read-only inventory command's output is
  diffed against the declaration (undeclared zones, missing and extra
  grants), saved, and drawn on the Resources lens. Nothing is written to the
  platform.
- **`topology trace <log.jsonl> [--save]`**: each event is checked against
  the grants and decision structures, and the app's trace bar steps through a
  saved run on either lens.

Also: the map's layout gained `keepAll`, so an edge-less card (a zone nobody
may touch) is drawn in these lenses.

Tests: test:topology (7), test:topology-rules (5, a pass / fail /
unverifiable case per kind), test:e2e-topology (3). Fixture
`test/fixtures/topology/topo_demo`.

## 0.18.1 — never published on its own; shipped in 0.19.0

### The viewer on Windows (two bugs reported against 0.17 and 0.18)

- **A missing file in the package.** `discover_project.mjs` imports
  `package_entries.mjs` (new in 0.17), and the build never vendored it, so every
  `view` logged "project-level entry-point discovery failed" and lost the
  package.json and program entry points. The build now follows every vendored
  script's relative imports, copies what is missing, and refuses to finish when
  an import still does not resolve.
- **Windows paths.** Under a native Windows Node the viewer keyed files with
  backslashes (`packages\rules\src\index.ts`), so every manual seed, rule
  scope, plan folder and Python module identity keyed with `/` missed ("manual
  seed … not used: no such file"). Project-relative keys are now always `/`.
  And a Linux-side CLI given a Windows-form path (`\\wsl.localhost\…`,
  `//wsl.localhost/…`, `C:\…`) translates it; on Windows it is left as is.

Tests: test:windows-paths (4). Checked by hand on Windows (Node 24, project on
C:, a manual seed) and on WSL with a `\\wsl.localhost` path.

## 0.18.0 — 2026-10-01

### The proposal backlog (plan-architecture brief, Module 11)

- **`plan review`** puts every pending proposal on one page: a new item in
  full, a change to an agreed item as a field diff against the version a
  person agreed to (kept as `agreedAs` when an agent edits it), the evidence
  for each, the command that decides it, and the rule changes agents proposed
  to `constraints.json`.
- **`plan review --agree … --reject …`** decides several at once (a person
  only). A new `reject` op restores the agreed version of a change, or drops
  a new item.
- The **session-start hook** gives the backlog count. The Plan panel shows the
  count, an agent's change and a **Reject change** button.

Tests: test:plan-review (4).

**Migration (Modules 1–11).** Nothing to migrate: every new plan section and
field is optional, a plan without them saves byte-for-byte as before, and
`version` stays "1". See the migration note in
[docs/guide/PLAN-ARCHITECTURE.md](docs/guide/PLAN-ARCHITECTURE.md#migration-note).

### Generated documents go stale visibly (plan-architecture brief, Module 10)

- **`docs add|remove|list|check`** registers a project's generated documents
  (path, generator command, inputs) in `.vibegraph/docs.json`. `check` reports
  each as fresh, **stale since <commit>** (the first later commit that changed
  an input, or the working tree) or unknown, and exits 1 when any is stale.
- The **session-start hook** lists stale documents with the command that
  regenerates them.

Tests: test:docs-registry (5).

### Rename safety and change impact (plan-architecture brief, Module 9)

- **`plan affected [--uncommitted] [<file>…]`** lists the plan items whose
  named steps, routers, access functions, rule targets or entry points the
  change touches, and any name now **gone** (defined in a changed file at
  HEAD, nowhere now).
- The **post-edit hook** says when an edit removed a function the plan names,
  once per name per session, with the op that fixes it.
- **`rename-symbol`** (a `plan edit` op) renames a function in every place the
  plan names it.

Tests: test:plan-affected (4).

### Assumptions and evidence (plan-architecture brief, Module 8)

- Any plan item may list **`assumes`** (open-question ids), and a question or
  an item may carry **`evidence`**: command, expected result, date and, once
  run, the result. The latest run decides whether an assumption is confirmed,
  refuted or unverified. VibeGraph never runs the command.
- `plan check` adds "realised in code, assumption UNVERIFIED / REFUTED" to an
  item's finding without changing its verdict. A refuted assumption is its own
  violated finding that flags every item resting on it. Shown in `plan.md`, the
  hook's plan and the Plan panel.
- A question something rests on can't be dropped, only answered with
  evidence.

Tests: test:plan-assumptions (4), test:e2e-plan-stores.

### Access and authority rules that are checked (plan-architecture brief, Module 7)

- Three new verbs in the constraint grammar:
  - **`single-writer`**: only these functions or files write a zone or
    document family, through the store's write functions;
  - **`always-with`**: every path through function X also calls Y;
  - **`id-scheme`**: ids of a family come only from its producer functions.
- Each says what it checked and what it could not. A computed zone, an id from
  a parameter or an absent function is **unverifiable**, never a pass.
- In the plan they take the plan's own names (`zone: "store/zone"`, process
  ids), expanded on promotion.
- Like `layer`, they fail `check` and are advice in the hooks until calibrated.

Tests: test:plan-authority (5, fixture `test/fixtures/plan/authority_demo`: a
passing and a failing case of each).

### Layering rules that are checked (plan-architecture brief, Module 6)

- A new verb in the constraint grammar, **`layer`**: `{rule: "layer", files,
  mayImport, allowStdlib?}`. It says the files of a layer may import only what
  `mayImport` names (project folders, globs, package names, `@acme/*` scopes;
  the standard library unless `allowStdlib: false`). It is checked against the
  project import graph, and a violation names each import with file and line.
  A layer with no parsed file is unverifiable, never a pass.
- In the plan, a layer rule may name **planned module ids**. `plan check`
  expands them, and `plan promote` writes folders into `constraints.json`.
- **`plan layers [--apply]`** proposes each module's rule from today's import
  graph.
- Like `payload-keys` before calibration, a `layer` violation fails `check`
  (exit 1) but is advice in the hooks.

Tests: test:plan-layers (5).

### Library vs deployable (plan-architecture brief, Module 5)

- A plan may hold **`modules`** (code units: `at`, kind `library` | `app` |
  `tool`), and a process may say what it starts from (**`entryPoints`**) and
  what it runs (**`uses`**). A process's files are its own plus its modules'.
  A library two processes use belongs to neither when placing a write.
- A planned thread with no `process` attaches to the process its entry point
  lives in, so the "threads the plan gives no process" card no longer fills up.
- **Workspace packages imported by name are project code.** `import … from
  "@acme/rules"` in a multi-package repository is resolved by the parser
  (`scripts/frontends/jsts/workspace.mjs`) into the package's source and
  linked, so threads cross the package boundary. **Behaviour change:** such
  packages are no longer listed as third-party tools in the stack, and threads
  that stopped at them now continue into them.

Tests: test:plan-modules (4, fixture `test/fixtures/plan/deploy_demo`).

### Coordination through the store (plan-architecture brief, Module 4)

- A plan may hold **`flows`**: ordered steps across processes, each "process
  writes / reads / watches store/zone (family)". `plan check` reports each step
  found or missing, and the flow as realised, drifted or not built.
- **Indirect hops** are derived from the code: a write of a family in one
  process and a watch or read of it in another. The map joins the two
  processes with a dashed edge labelled by the family, so request → decision →
  verdict reads as A → B → A. A computed zone never makes a hop.

Tests: test:plan-flows (5), test:e2e-plan-stores (3).

### Principals and who may write (plan-architecture brief, Module 3)

- A plan may hold **`principals`** (`service`, `human-role`, `owner`). A
  process says what it **`runsAs`**, and a zone's **`writers`** / **`readers`**
  name principals, so "only P writes zone Z" is data. Every name is validated,
  and a rename carries it everywhere.
- `plan check` derives the **write matrix** (principal × zone) from the code's
  access sites and checks each zone's writers: **pass**, **violated** (a
  process writes a zone its principal may not, with file and line) or
  **unverifiable** (a write it cannot place). It is shown in `plan.md`, the Plan
  panel and on the map's zone and process cards.

Tests: test:plan-principals (4), test:e2e-plan-stores (2).

### Zones inside a store (plan-architecture brief, Module 2)

- A store may list **`zones`** (`holds` document families or key patterns,
  `writers`, `readers`, `routedBy`) and its **`access`** functions (the
  client's own `write` / `read` / `watch` API). A call to an access function is
  an access site, read with its literal arguments.
- `plan check` marks a zone **realised** where the code's routing names it:
  an access call's literal, or the router function the plan names. A zone the
  code only reaches with a computed argument is **unverified**, never a pass.
- A boundary may name the **`zone`** it writes. It is realised at its own
  process's access to that zone, and **drifted** when that process touches
  only other zones.
- The map draws the store as a box with its zones inside it, and a boundary
  with a zone ends on that zone.

Tests: test:plan-zones (5), test:e2e-plan-stores (1).

### Stores are resources, not processes (plan-architecture brief, Module 1)

- A plan may hold **`stores`**: a database, sync service, object store or queue
  the processes share, with what the code reaches it through (tools, a project
  funnel, a folder or a workspace package name). `plan check` marks a store
  realised when any of those is used. A boundary may target a store, and is
  then realised or unverified, never drifted or orphaned while the store lives.
- **`to-store`** (a `plan edit` op) converts a database or cache that was
  modelled as a process into a store under the same id. A db/cache process,
  and an orphaned boundary into a dropped one, now say so.
- The map draws a store as its own card (or marks the real tool box that
  realises it), and `plan.md` and the hook's plan list stores.
- Found on the way: a planned tool whose role no table knows (`unknown`) read
  as **drifted**. Silence is not a contradiction, so it now reads realised,
  with a note.

**Behaviour change.** Plans that don't use `stores` load and save exactly as
before. The only verdict that moves on an existing plan is a stack tool the
tables don't know, which goes from drifted to realised.

Tests: test:plan-stores (5, fixture `test/fixtures/plan/store_demo`).
Docs: [docs/guide/PLAN-ARCHITECTURE.md](docs/guide/PLAN-ARCHITECTURE.md).

## 0.17.0 — 2026-10-01

### The planned architecture on the map (brief Module 1)

- **Planned threads on their process.** A planned process card on the
  architecture map carries an **N threads** chip; it opens the threads that
  name the process (`process` on a plan thread) as dashed step chains,
  coloured by their plan-check verdict, with a step plan check did not find
  struck through. Plan check now reports a drifted thread's missing steps as
  data (`missing`) and a realised process's entry points (`entryPoints`).
- **Rules and open questions where they belong.** Plan rules and open
  questions take an optional `about` (a planned process, thread, boundary or
  tool id, validated); they show as **N rules** / **N open** chips on that
  item. A rule without `about` lands on the one process whose files it names;
  anything else is listed under the Real / Plan / Overlay switch.
- **Boundary keys.** A planned boundary's edge reads `protocol · N keys`, the
  keys on hover.
- **Trust zones.** A planned boundary whose ends sit in two different stated
  (or proposed) trust / zone groups is drawn in the warning colour, the
  crossing named on hover.
- **Seed groups from the plan.** `architecture --seed-plan [--force]` and the
  **Seed groups** button propose `.vibegraph/architecture.json` groups read off
  the plan — a process group per realised planned process, and project /
  outside trust zones — with no model and no tokens. Pending until ratified,
  gated like a model's proposal.

**Behaviour change for existing users.** In the **Overlay**, a planned item the
code has realised used to be hidden on the assumption that its real box stood
for it — but nothing marked which box, and an item the real map draws no box
for (a web framework, a library with no entry point) was drawn nowhere, along
with its threads and rules. Now a realised item marks its real box with a
**planned ✓** chip and moves its threads and rules there; one with no real box
is its own card, chipped the same. The Overlay can therefore show one more card
than before (the plan_demo fixture: 3 → 4, the realised `flask`). Plans that
use none of the new fields (`about`) are read exactly as before; a plan whose
`about` names nothing is refused with the reason, like any other invalid plan.

Tests: test:plan-map (6, fixture `test/fixtures/plan/map_demo`),
test:e2e-plan-map (2), test:e2e-plan (updated: the Overlay's fourth card).

### Hooks and rules on a multi-package TypeScript repo (hooks-feedback brief)

What an agent hit building a TypeScript monorepo with the hooks, fixed
generally. `check`, every hook and `plan check` keep their exit codes: 0 pass,
1 violated, 2 unverifiable (a hook: 0, or 2 to block).

- **A rule can change without being deleted.** `constraint show <id>` (history
  and open proposals), `constraint edit <id> --check '<json>' --text …` (a
  person; applied and recorded field by field), `constraint propose <id> …
  --why "<reason>"` (an agent, or an edit run from inside Claude Code: stored,
  never applied), `constraint accept|reject <id> <pN>` (a person). Every change
  is validated as the whole rule. `constraint` is an alias of `constraints`.
- **A hook blames only what this edit introduced.** A violation an earlier edit
  introduced is one summary line, not a block (the end-of-turn check still holds
  the turn to it). Offenders are de-duplicated and capped per check, the reason
  given once, and a block names the `constraint propose` command for a rule
  that is now scoped too tightly. **Behaviour change:** an edit to a file that
  was already in violation no longer blocks unless it adds a violation.
- **Allow-lists that do not go stale.** `import-only` / `callers-only` `files`
  take an exact path, a folder (`src/db/`) or a glob (`packages/*/src/**`), and
  `allowTests: true` adds every test file. Exact lists behave as before. `plan
  promote` warns when a rule's only allowed file is one test file.
- **Programs found without manual seeds.** A `package.json` `bin` (mapped from
  `dist/` back to the parsed source) or a script whose runner (node, tsx,
  ts-node, bun, deno, vite-node — through npx / pnpm / yarn) names a file makes
  that file an entry point; so does a JS/TS file that awaits at the top level,
  calls `.listen()` or reads `process.argv`. `seed` is an alias of `seeds`.
  **Behaviour change:** projects like this gain entry points, and threads, they
  did not have; `package.json` now invalidates the envelope cache.
- **Planned threads with human names.** A plan thread may set `entryPoint` (an
  entry id, or a file with one entry) and is matched on it first; an unmatched
  thread lists the nearest entry points (a word-match guess, said as one); a
  drifted thread says why each step is missing. A `plan edit` op
  `{"op":"rename","section":…,"from":…,"to":…}` renames an item and every
  reference to it.
- **Plan state that goes stale is said.** Removing a constraint demotes the
  planned rule promoted into it back to agreed; a boundary whose end is a
  dropped process is **orphaned**; a stack tool may name the client libraries
  it is reached `via`; a cap refusal lists items to drop and pairs to merge.
- **Greenfield prompts.** A prompt about a planned thread the code does not
  have yet gets that thread's plan (what it serves, where it will live, its
  steps and the boundaries they cross) instead of a keyword guess at existing
  code.
- **Hooks across OS boundaries.** `hook install [--target posix|wsl]` installs
  the hooks alone (`wsl` = the form a Windows-side Claude Code can run against a
  WSL project); `hook run <event> --file <path>` (or `--command`, `--prompt`)
  builds the Claude Code payload itself and keeps the hook's exit codes;
  `doctor` says whether the hooks are installed, can run from this side, and
  have fired since they were installed (every hook now leaves a one-line record
  under `~/.cache`, never in the project).

Tests: test:constraint-amend (4), test:hooks (17), test:allow-lists (5),
test:program-entries (5), test:plan-thread-match (5), test:plan-stale (5),
test:plan-prompt (2), test:hook-tools (4).

## 0.16.0 — 2026-10-01

- `init --hooks --windows`: hooks a Windows-side Claude Code runs against a
  WSL project. `handles-failure` reads TypeScript / JavaScript. `this.field.method()`
  links when the class names the field's type. Plan check matches a step
  written `Class.method`. A `files`-scoped check reads the files its rule
  names. Sibling container chips no longer overlap.
