# telemetry/ingest:ingest_batch

Entry point: `telemetry/ingest.py:ingest_batch` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/ingest:ingest_batch (Python, telemetry/ingest.py); files reached: telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py
Enters: payload
Leaves: no declared return type; returns `{"accepted": 0, "errors": batch_errors}`, `{"accepted": len(accepted), "errors": errors}`
Doc: Validate, normalise, store, and alert on one batch of readings.
Path (primary — what this thread does, in walk order): ingest_batch → insert_readings → _get_conn → sqlite3.connect → conn.close → conn.commit → conn.executemany
Also on this thread: 19 secondary (12 helpers, 6 calls, 1 guard), 28 tertiary (27 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] sqlite3.connect: sqlite3.connect(DB_PATH) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.connect`
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close`
- [db, by tool role] conn.commit: conn.commit() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.commit`
- [db write] conn.executemany: conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device_id"], r["ts"], r["metric"], r["value"], r["received_at"]) for r in readings]) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.executemany` — SQL: write readings (device_id, ts, metric, value, received_at) · 5 placeholders
Untraceable hops: response.json [dynamic], response.raise_for_status [dynamic], conn.executescript [dynamic]; +11 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.http_client (project funnel wrapping requests) — callee unresolved: _session().post(url, json=body, timeout=TIMEOUT_SECONDS); response.json(); response.raise_for_status()
- inside telemetry.storage (project funnel wrapping sqlite3) — callee unresolved: conn.executescript(SCHEMA)
- sqlite3 [db, stdlib] via telemetry.storage: sqlite3.connect(DB_PATH) [db]; conn.close() [db, by tool role]; conn.commit() [db, by tool role]; conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device… [db]
- time [runtime, stdlib]: time.time() ×2
Not attributed to a tool (no callee, binding, call site or funnel resolved — 2 of 37): payload.get [dynamic]; raw.get [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): problems.append [list] ×7; accepted.append [list]; errors.append [list]
Language builtins (not boundaries): enumerate, float, int, isinstance, len, max, min

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 2 sites]; time [runtime, stdlib, 2 sites]; telemetry.http_client [http-client, project funnel wrapping requests, 2 sites]; requests [http-client, 1 site]; os [runtime, stdlib, 1 site]; sqlite3 [db, stdlib, 1 site]

Cross-thread: reaches telemetry/alerts.py:evaluate, telemetry/http_client.py:post_json, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_batch, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings; reached by telemetry/app.py:ingest_route
Tested by: `telemetry/tests/test_ingest.py:test_fahrenheit_becomes_celsius` (reaches 4 of its steps); `telemetry/tests/test_alerts.py:test_second_page_inside_the_window_is_suppressed` (reaches 2 of its steps); `telemetry/tests/test_alerts.py:test_windows_are_per_device_and_metric` (reaches 2 of its steps); `telemetry/tests/test_ingest.py:test_batch_shape` (reaches 1 of its steps); `telemetry/tests/test_ingest.py:test_reading_requires_the_four_keys` (reaches 1 of its steps).
Configured by: `FLEET_EGRESS_PROXY`, `FLEET_SERVICE_TOKEN`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 14 runtime dispatch, 1 uncaptured, 2 boundary/boundaries with no tool
Note: Unannotated Python params (no type in the source signature — the IR carries every annotation that exists): payload.
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: telemetry.http_client (project funnel wrapping requests; 2 site(s) in 2 file(s)) — CALLED here; requests (1 site(s) in 1 file(s)) — present, not called on this thread
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — CALLED here; sqlite3 (stdlib; 1 site(s) in 1 file(s)) — CALLED here
- standard library / build / test / in-process utility: os, time

Stated policies about these tools (NOT IR fact — the source of each is named):
- [c1 · proxy · human-stated] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both)

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
- [perf-lever · human-stated — authoritative] Readings are written through storage.insert_readings in batches (backfill uses BATCH_SIZE = 500) — one executemany per batch. Never one insert per row: a 2M-row backfill took eleven hours that way.
- [invariant · human-stated — authoritative] Every production telemetry.db predates every schema change (the fleet hosts were installed in 2025 and are never re-created), so `create table if not exists` NEVER adds a column to a live install. A change to storage.SCHEMA ships with an idempotent migration step (ALTER TABLE ... ADD COLUMN, guarded by a PRAGMA table_info check) in telemetry/migrations.py, invoked from storage._get_conn() before any query. (ops runbook §7 — schema changes; migrations.py does not exist yet because no schema change has shipped since the runbook was written)
