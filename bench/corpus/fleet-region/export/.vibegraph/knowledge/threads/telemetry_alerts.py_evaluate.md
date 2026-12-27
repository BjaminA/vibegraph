# telemetry/alerts:evaluate

Entry point: `telemetry/alerts.py:evaluate` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/alerts:evaluate (Python, telemetry/alerts.py); files reached: telemetry/alerts.py, telemetry/http_client.py
Enters: reading: dict
Leaves: declared return dict | None; returns `None`, `None`, `event`
Doc: Turn a stored reading into an alert event when it crosses a threshold.
Path (primary — what this thread does, in walk order): evaluate
Also on this thread: 11 secondary (5 helpers, 4 calls, 2 guards), 2 tertiary (1 local op, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 4 boundary/boundaries leave the project (listed below).
Untraceable hops: response.json [dynamic], response.raise_for_status [dynamic]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.http_client (project funnel wrapping requests) — callee unresolved: _session().post(url, json=body, timeout=TIMEOUT_SECONDS); response.json(); response.raise_for_status()
- time [runtime, stdlib]: time.time()
Language builtins (not boundaries): int

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.http_client [http-client, project funnel wrapping requests, 2 sites]; time [runtime, stdlib, 1 site]; requests [http-client, 1 site]; os [runtime, stdlib, 1 site]

Cross-thread: reaches telemetry/http_client.py:post_json; reached by telemetry/app.py:ingest_route, telemetry/ingest.py:ingest_batch
Tested by: `telemetry/tests/test_alerts.py:test_second_page_inside_the_window_is_suppressed` (reaches 2 of its steps); `telemetry/tests/test_alerts.py:test_windows_are_per_device_and_metric` (reaches 2 of its steps).
Configured by: `FLEET_EGRESS_PROXY`, `FLEET_SERVICE_TOKEN`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 2 runtime dispatch, 1 uncaptured, 0 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)) — CALLED here; requests (1 site(s) in 1 file(s)) — present, not called on this thread
- standard library / build / test / in-process utility: os, time

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
