<!-- vibegraph:begin hash=4f5743478344622a text=b7fe8c905e861d90 -->
## `examples/`: derived from the code by VibeGraph

Written by `vibegraph readme sync` for the code under `examples/`. The stated rules are in the top-level `CLAUDE.md`. Do not edit between the markers.

### HTTP API (fastapi)

Entry points (6):

- `examples/mcp/manager_example/app.py` `add` (route/fastapi): def add(req)
- `examples/mcp/manager_example/app.py` `health` (route/fastapi): def health()
- `examples/mcp/manager_example/app.py` `list_tools` (route/fastapi): def list_tools()
- `examples/mcp/manager_example/app.py` `reconnect` (route/fastapi): def reconnect(req)
- `examples/mcp/manager_example/app.py` `run_agent` (route/fastapi): def run_agent(req)
- `examples/realtime/app/server.py` `read_index` (route/fastapi): def read_index()

Calls not resolved statically on its threads, by the file they are written in:

- `examples/mcp/manager_example/app.py`: 2 dynamic, 0 unresolved
- `src/agents/_config_coercion.py`: 1 dynamic, 0 unresolved
- `src/agents/model_settings.py`: 13 dynamic, 0 unresolved

### Stated rules with places in this folder

- c63: `tool` at examples/tools/apply_patch.py:105, `tool` at examples/tools/codex.py:75
<!-- vibegraph:end -->
