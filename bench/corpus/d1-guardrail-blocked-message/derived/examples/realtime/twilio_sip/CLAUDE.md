<!-- vibegraph:begin hash=0e0417a8eb331dc7 text=b0dba5c3036b902e -->
## `examples/realtime/twilio_sip/`: derived from the code by VibeGraph

Written by `vibegraph readme sync` for the code under `examples/realtime/twilio_sip/`. The stated rules are in the top-level `CLAUDE.md`. Do not edit between the markers.

### HTTP API (fastapi) · examples/realtime/twilio_sip

Entry points (2):

- `examples/realtime/twilio_sip/server.py` `healthcheck` (route/fastapi): def healthcheck()
- `examples/realtime/twilio_sip/server.py` `openai_webhook` (route/fastapi): def openai_webhook(request)

Calls not resolved statically on its threads, by the file they are written in:

- `examples/realtime/twilio_sip/server.py`: 2 dynamic, 0 unresolved
- `src/agents/_tool_identity.py`: 1 dynamic, 0 unresolved
- `src/agents/realtime/_default_tracker.py`: 1 dynamic, 0 unresolved
- `src/agents/realtime/_tool_filtering.py`: 1 dynamic, 0 unresolved
- `src/agents/realtime/_tool_validation.py`: 3 dynamic, 0 unresolved
- `src/agents/realtime/_util.py`: 6 dynamic, 0 unresolved
- `src/agents/realtime/audio_formats.py`: 2 dynamic, 0 unresolved
- `src/agents/realtime/handoffs.py`: 3 dynamic, 0 unresolved
- `src/agents/realtime/openai_realtime.py`: 86 dynamic, 5 unresolved
- `src/agents/realtime/session.py`: 243 dynamic, 1 unresolved
- `src/agents/tool.py`: 4 dynamic, 0 unresolved
- `src/agents/util/_asyncio_tasks.py`: 4 dynamic, 1 unresolved

### Library · examples/realtime/twilio_sip

Entry points (1):

- `examples/realtime/twilio_sip/agents.py` `get_starting_agent` (public_api): Return the agent used to start each realtime call.
<!-- vibegraph:end -->
