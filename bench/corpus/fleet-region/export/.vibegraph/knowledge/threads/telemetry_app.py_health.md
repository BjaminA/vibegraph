# telemetry/app:health

Entry point: `telemetry/app.py:health` (route)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/app:health (Python, telemetry/app.py); files reached: telemetry/app.py
Enters: (no parameters)
Leaves: no declared return type; returns `jsonify({"ok": True})`
Doc: Liveness for the deploy script's smoke loop.
Path (primary — what this thread does, in walk order): health
Also on this thread: 1 secondary (1 output), 1 tertiary (1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 1 boundary/boundaries leave the project (listed below).

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- flask [web-framework]: jsonify({"ok": True})

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 1 site]; flask [web-framework, 1 site]

Cross-thread: reaches (none); reached by ops/deploy.sh:main
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- web framework: flask (1 site(s) in 1 file(s)) — CALLED here
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — present, not called on this thread

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
