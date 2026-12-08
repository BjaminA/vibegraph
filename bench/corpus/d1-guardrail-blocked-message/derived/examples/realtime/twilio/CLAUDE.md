<!-- vibegraph:begin hash=4515d3dd378e23e3 text=185e89cd36643533 -->
## `examples/realtime/twilio/`: derived from the code by VibeGraph

Written by `vibegraph readme sync` for the code under `examples/realtime/twilio/`. The stated rules are in the top-level `CLAUDE.md`. Do not edit between the markers.

### CLI (python) · examples/realtime/twilio

Entry points (1):

- `examples/realtime/twilio/server.py` `server.py` (cli): entry calls 'uvicorn.run', not defined in this file and not linked; unresolved

Calls not resolved statically on its threads, by the file they are written in:

- `examples/realtime/twilio/twilio_handler.py`: 7 dynamic, 4 unresolved

### HTTP API (fastapi) · examples/realtime/twilio

Entry points (2):

- `examples/realtime/twilio/server.py` `incoming_call` (route/fastapi): Handle incoming Twilio phone calls
- `examples/realtime/twilio/server.py` `root` (route/fastapi): def root()

Calls not resolved statically on its threads, by the file they are written in:

- `examples/realtime/twilio/server.py`: 1 dynamic, 0 unresolved

### Library · examples/realtime/twilio

Entry points (1):

- `examples/realtime/twilio/twilio_handler.py` `TwilioHandler` (public_api)

Calls not resolved statically on its threads, by the file they are written in:

- `examples/realtime/twilio/twilio_handler.py`: 7 dynamic, 4 unresolved
<!-- vibegraph:end -->
