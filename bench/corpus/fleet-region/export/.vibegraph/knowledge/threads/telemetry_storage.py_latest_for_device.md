# telemetry/storage:latest_for_device

Entry point: `telemetry/storage.py:latest_for_device` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/storage:latest_for_device (Python, telemetry/storage.py); files reached: telemetry/storage.py
Enters: device_id: str
Leaves: declared return list; returns `[{"metric": r[0], "value": r[1], "ts": r[2]} for r in rows]`
Doc: The newest reading per metric for one device.
Path (primary — what this thread does, in walk order): latest_for_device → _get_conn → sqlite3.connect → conn.close → conn.execute().fetchall
Also on this thread: 1 secondary (1 call), 1 tertiary (1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] sqlite3.connect: sqlite3.connect(DB_PATH) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.connect`
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close`
- [db read] conn.execute().fetchall: conn.execute(
    "select metric, value, max(ts) from readings where device_id = ? group by metric",
    (device_id,),
).fetchall() → inside telemetry.storage (project funnel wrapping sqlite3) `dynamic:conn.execute().fetchall` — SQL: read readings (metric, value, ts, device_id) · 1 placeholder
Untraceable hops: conn.executescript [dynamic]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.storage (project funnel wrapping sqlite3) — callee unresolved: conn.executescript(SCHEMA); conn.execute( "select metric, value, max(ts) from readings where device_id = ? group by metric", (device_id,), ).fetcha… [db]
- sqlite3 [db, stdlib] via telemetry.storage: sqlite3.connect(DB_PATH) [db]; conn.close() [db, by tool role]

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 1 site]; sqlite3 [db, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/app.py:device_route, telemetry/devices.py:device_summary
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 2 runtime dispatch, 1 uncaptured, 0 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — CALLED here; sqlite3 (stdlib; 1 site(s) in 1 file(s)) — CALLED here

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
- [perf-lever · human-stated — authoritative] Readings are written through storage.insert_readings in batches (backfill uses BATCH_SIZE = 500) — one executemany per batch. Never one insert per row: a 2M-row backfill took eleven hours that way.
- [invariant · human-stated — authoritative] Every production telemetry.db predates every schema change (the fleet hosts were installed in 2025 and are never re-created), so `create table if not exists` NEVER adds a column to a live install. A change to storage.SCHEMA ships with an idempotent migration step (ALTER TABLE ... ADD COLUMN, guarded by a PRAGMA table_info check) in telemetry/migrations.py, invoked from storage._get_conn() before any query. (ops runbook §7 — schema changes; migrations.py does not exist yet because no schema change has shipped since the runbook was written)
