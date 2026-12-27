# Reachability (derived — what no discovered entry point reaches)

A thread is everything one entry point can reach; together the threads are what this project is known to run. 60 of 68 functions outside tests are on a thread (5 test file(s) left out). The rest are listed with the reason they are unreached, strongest first — and only the first two reasons suggest dead code. Unreached is not unused: a function called by reflection, by a framework convention, or from outside the project reads as unreached here.

| reason | functions | means |
|---|---|---|
| Never named anywhere | 2 | likely dead |
| Exported, never named in the project | 1 | dead here; may be used outside |
| Called only from code nothing reaches | 0 | dead with its caller |
| Named, but the linker did not link the use | 5 | a resolution gap: treat as used |
| Helpers nested inside reached functions | 0 | a VibeGraph limit: treat as reached |
| Framework callbacks | 0 | called by its base class: treat as used |

## Files nothing reaches (0)

None: every file that defines a function has at least one on a thread.


## Never named anywhere (2)

The strongest dead-code candidates: no call, argument, import or JSX tag in the project names them. Check for reflection, a framework convention or an external caller before deleting.

- `telemetry/devices.py`: `register_device` (line 9)
- `telemetry/metrics_math.py`: `zscore` (line 14)

## Exported, never named in the project (1)

Exported but used nowhere here. Something outside the project (a package consumer, a framework, a dynamic import) may still call it.

- `gateway/cache.ts`: `invalidate` (line 15)

## Called only from code nothing reaches (0)

Live-looking code whose every resolved caller is itself unreached — usually a component or module no page or entry point uses.

None.

## Named, but the linker did not link the use (5)

A RESOLUTION GAP, not dead code: the name is written somewhere (a handler passed by name, a chained call, a tag the linker did not bind). Treat it as used.

- `codec/packet.cpp` — 2
- `gateway/format.ts` — 1
- `telemetry/http_client.py` — 2

## Helpers nested inside reached functions (0)

A LIMIT of VibeGraph, not of the code: declared inside a function a thread reaches and called there, but the thread walk does not follow a locally declared helper yet. Treat it as reached.

None.

## Framework callbacks (0)

Methods the base class calls on a subclass (HTMLParser's handle_starttag, NodeVisitor's visit_*, a request handler's do_GET) or the language calls (__repr__, __enter__), and functions passed as a property of a call's argument (a tool's `execute`, a consumer's `handleMessage`). Not dead: whatever reaches the class, or runs the call, reaches them.

None.
