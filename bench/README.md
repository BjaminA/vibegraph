# bench: the controlled evaluation

The same coding task, run with and without VibeGraph's hooks, repeated, and
scored by an oracle that shares no code with VibeGraph. The design and the
decisions are in [`PROPOSAL.md`](PROPOSAL.md) (section 0 is what was decided),
the failure categories in [`taxonomy.md`](taxonomy.md), the arms in
[`arms.yaml`](arms.yaml), one line per experiment in [`LOG.md`](LOG.md).

Standard library Python only on the host. Everything that runs a task's code
(the agent, the oracle and its calibration) runs in the Docker sandbox; the
host only prepares trees, parses and reports.

## Layout

| path | what |
|---|---|
| `corpus/<task>/` | `task.json` (repo, pinned sha, tier, split), `prompt.txt`, `rules.json` (the English rules), `claudemd.md` and `constraints.json` (the rules as each arm receives them), `oracle.py`, `hidden_tests/`, `calibration/*.diff` |
| `oraclelib.py` | what the oracles share; never names the tool under test |
| `vgbench/` | the harness: config, working trees, the two executors, the stream reader and truncation classifier, VibeGraph's verdict, one run |
| `sweep.py` | N runs per (task, arm) in parallel; `--pilot` is the 20-run pilot |
| `pilot_report.py` | cost, time, throughput and discards per arm, from a sweep |
| `calibrate.py` | each oracle on the parent, the reference fix and the obvious violation |
| `docker/` | the sandbox image: Claude Code pinned, VibeGraph packed from this checkout, the hook and tool recorders |
| `mods/` | Claude Code mods an arm can load (`CLAUDE_CODE_PLUGIN_DIRS`); `vibegraph-tools` is the pull arms' |
| `hypotheses/` | one file per hypothesis, written before its code |
| `hook-completion.md` | whether the hooks completed in every earlier hooked study |
| `tests/` | the harness's own tests, on a stub task with a stub claude |
| [`arch/`](arch/README.md) | a separate benchmark: how well the architecture map's groupings match labelled fixtures. Offline, Node, no agent and no Docker (`npm run bench:arch`; candidate components: `npm run bench:arch:1b`) |

Sweeps live outside the repository, under `$VGBENCH_HOME` (default
`~/.cache/vibegraph-bench`); the pilot's report is written to `results/`.

**The warm cache.** A sweep first builds VibeGraph's parse once per image, task
and arm's files (`vgbench/warm.py`), through the real session-start hook in the
run's limits, and copies it into each run that reads an envelope. The parse is
outside every run's wall time. **Stated with every result: the bench does not
measure a cold first session** (`TODO.md`, scaling limit 2, is that product
defect).

## Running the pilot

1. Docker, once, in an Ubuntu terminal (it needs your password):
   `sudo bash bench/docker/install-docker.sh`, then open a new terminal so the
   `docker` group applies.
2. The subscription token, once: `claude setup-token` (a long-lived token for
   headless runs on your Claude plan; not this machine's login, which a
   container could rotate), then `bash bench/docker/save-token.sh` and paste
   it (hidden; saved owner-only to `~/.config/vgbench/claude-oauth-token`).
   The harness hands it to each agent container by name and never writes it
   to a record. An API key is used only with `--credential api-key`.
3. `bench/docker/build.sh` builds `vgbench:latest`.
4. `python3 bench/calibrate.py --vibegraph "node --experimental-strip-types --no-warnings scripts/cli/main.mjs"`:
   both pilot tasks' oracles, in the sandbox, must tell the three trees apart,
   and VibeGraph's check must agree on its side.
5. `python3 bench/sweep.py --pilot` runs every arm 5 times across the two tasks,
   2 at a time (`--arms` narrows it), and writes `results/pilot-<sweep>.md`. On a
   subscription the runs share the plan's usage window with everything else
   the account does; a run cut off by it is discarded and counted.

## Tests

`npm run test:bench`, or `python3 -m unittest discover -s bench/tests`.
