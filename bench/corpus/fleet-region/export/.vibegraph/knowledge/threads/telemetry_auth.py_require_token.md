# telemetry/auth:require_token

Entry point: `telemetry/auth.py:require_token` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/auth:require_token (Python, telemetry/auth.py); files reached: telemetry/auth.py
Enters: req
Leaves: declared return bool; returns `token is not None and token in INGEST_TOKENS`
Doc: True when the request carries a known ingest token.
Path (primary — what this thread does, in walk order): require_token
Also on this thread: 1 secondary (1 helper), 4 tertiary (3 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls on this thread (pure as far as the IR sees).
Untraceable hops: (none that matter); +2 tertiary (local data work, runtime, logging)
Not attributed to a tool (no callee, binding, call site or funnel resolved — 3 of 3): ?.strip [external]; req.headers.get [dynamic]; header.startswith [dynamic]

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): os [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/app.py:ingest_route
Tested by: no discovered test reaches this thread.
Configured by: `FLEET_INGEST_TOKENS`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 2 runtime dispatch, 1 uncaptured, 3 boundary/boundaries with no tool
Note: Unannotated Python params (no type in the source signature — the IR carries every annotation that exists): req.
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- standard library / build / test / in-process utility: os

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
