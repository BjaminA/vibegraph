<!-- vibegraph:begin hash=eefd97b72233800a text=c5e68267d5160e61 -->
## Derived from the code by VibeGraph

Written by `vibegraph readme sync` from the code alone: no rules are stated in `.vibegraph/constraints.json`. Do not edit between the markers: sync rewrites this block and refuses to overwrite a hand edit. `vibegraph readme sync --check` says whether it is current.

### Architecture groups

- CLI (argparse): 8 entry points, no folder of its own
- CLI (python): 157 entry points, no folder of its own
- CLI (python) · examples/realtime/twilio: 1 entry point, code under `examples/realtime/twilio/` (details in `examples/realtime/twilio/CLAUDE.md`)
- CLI (python) · examples/sandbox/tutorials/data/dataroom: 1 entry point, code under `examples/sandbox/tutorials/data/dataroom/` (details in `examples/sandbox/tutorials/data/dataroom/CLAUDE.md`)
- HTTP API (fastapi): 6 entry points, code under `examples/` (details in `examples/CLAUDE.md`)
- HTTP API (fastapi) · examples/realtime/twilio: 2 entry points, code under `examples/realtime/twilio/` (details in `examples/realtime/twilio/CLAUDE.md`)
- HTTP API (fastapi) · examples/realtime/twilio_sip: 2 entry points, code under `examples/realtime/twilio_sip/` (details in `examples/realtime/twilio_sip/CLAUDE.md`)
- Library: 546 entry points, no folder of its own
- Library · examples/realtime/twilio: 1 entry point, code under `examples/realtime/twilio/` (details in `examples/realtime/twilio/CLAUDE.md`)
- Library · examples/realtime/twilio_sip: 1 entry point, code under `examples/realtime/twilio_sip/` (details in `examples/realtime/twilio_sip/CLAUDE.md`)
- Library · src/agents/tracing: 30 entry points, code under `src/agents/tracing/` (details in `src/agents/tracing/CLAUDE.md`)
- Scripts: 6 entry points, no folder of its own
- 719 entry points are in no group with a folder of its own and are not listed in any file (`vibegraph brief <entry point>` gives one).

### Boundaries (from -> to: protocol · payload keys)

- CLI (argparse) -> CLI (python): command · next(str(finding["comment"]) for finding in fin…
- CLI (argparse) -> SQL tables: read
- CLI (argparse) -> SQL tables: write
- CLI (argparse) -> examples: read
- CLI (python) -> .cache/agent_patterns/human_in_the_loop: read
- CLI (python) -> .cache/agent_patterns/human_in_the_loop: write
- CLI (python) -> .cache/healthcare_support/output/{scenario_id}: write
- CLI (python) -> .cache/healthcare_support: write
- CLI (python) -> CLI (argparse): command · { root, entries, entries.setup_db.py, entries.schema, … }
- CLI (python) -> CLI (python) · examples/realtime/twilio: command
- CLI (python) -> SQL tables: read
- CLI (python) -> SQL tables: write
- CLI (python) -> Scripts: command · { name, params, params.command, params.args }
- CLI (python) -> examples/sandbox/extensions/daytona/usaspending_text2sql/schema: read
- CLI (python) -> examples/sandbox/extensions/daytona/usaspending_text2sql: read
- CLI (python) -> examples/sandbox/extensions/daytona/usaspending_text2sql: write
- CLI (python) -> examples/sandbox/healthcare_support/data/fixtures: read
- CLI (python) -> examples: read
- Library -> .cache/healthcare_support/output/{scenario_id}: write
- Library -> .cache/healthcare_support: write
- Library -> SQL tables: read
- Library -> examples/sandbox/healthcare_support/data/fixtures: read
- Library -> src/agents/sandbox/memory/prompts: read

### Data written from one file only

- `.cache/agent_patterns/human_in_the_loop/result.json`: written only by examples/agent_patterns/human_in_the_loop.py
- `.cache/healthcare_support/output/*/*`: written only by examples/sandbox/healthcare_support/workflow.py
- `.cache/healthcare_support/pending_state.json`: written only by examples/sandbox/healthcare_support/workflow.py
- `examples/sandbox/extensions/daytona/usaspending_text2sql/.session_state.json`: written only by examples/sandbox/extensions/daytona/usaspending_text2sql/agent.py
- table `branch_reservations`: written only by src/agents/extensions/memory/advanced_sqlite_session.py
- table `events`: written only by examples/sandbox/extensions/runloop/capabilities.py
- table `message_structure`: written only by src/agents/extensions/memory/advanced_sqlite_session.py
- table `session_clear_generations`: written only by src/agents/extensions/memory/advanced_sqlite_session.py
- table `spending`: written only by examples/sandbox/extensions/daytona/usaspending_text2sql/setup_db.py
- table `turn_usage`: written only by src/agents/extensions/memory/advanced_sqlite_session.py
<!-- vibegraph:end -->
