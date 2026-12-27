# telemetry/http_client:post_json

Entry point: `telemetry/http_client.py:post_json` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/http_client:post_json (Python, telemetry/http_client.py); files reached: telemetry/http_client.py
Enters: url: str, body: dict
Leaves: declared return dict; returns `response.json() if response.content else {}`
Doc: POST a JSON body; returns the decoded reply.
Path (primary — what this thread does, in walk order): post_json
Also on this thread: 3 secondary (3 calls), 1 tertiary (1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches: no effectful external calls the parser could prove — but 3 boundary/boundaries leave the project (listed below).
Untraceable hops: response.json [dynamic], response.raise_for_status [dynamic]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.http_client (project funnel wrapping requests) — callee unresolved: _session().post(url, json=body, timeout=TIMEOUT_SECONDS); response.json(); response.raise_for_status()

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.http_client [http-client, project funnel wrapping requests, 1 site]; requests [http-client, 1 site]; os [runtime, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/alerts.py:evaluate, telemetry/app.py:ingest_route, telemetry/ingest.py:ingest_batch
Tested by: no discovered test reaches this thread.
Configured by: `FLEET_EGRESS_PROXY`, `FLEET_SERVICE_TOKEN`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 2 runtime dispatch, 1 uncaptured, 0 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)) — CALLED here; requests (1 site(s) in 1 file(s)) — present, not called on this thread
- standard library / build / test / in-process utility: os

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
