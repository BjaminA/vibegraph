# telemetry/alerts:recent_events

Entry point: `telemetry/alerts.py:recent_events` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/alerts:recent_events (Python, telemetry/alerts.py); files reached: telemetry/alerts.py
Enters: limit: int
Leaves: declared return list; returns `list(reversed(_events[-limit:]))`
Doc: Newest events first.
Path (primary — what this thread does, in walk order): recent_events
Also on this thread: 0 secondary, 3 tertiary (2 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Language builtins (not boundaries): list, reversed

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.http_client [http-client, project funnel wrapping requests, 1 site]; time [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/app.py:alerts_route
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)) — present, not called on this thread
- standard library / build / test / in-process utility: time

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
