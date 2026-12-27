# telemetry/storage:insert_readings

Entry point: `telemetry/storage.py:insert_readings` (public_api)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/storage:insert_readings (Python, telemetry/storage.py); files reached: telemetry/storage.py
Enters: readings: list
Leaves: declared return int; returns `len(readings)`
Doc: Insert a batch in ONE transaction; returns the row count.
Path (primary — what this thread does, in walk order): insert_readings → _get_conn → sqlite3.connect → conn.close → conn.commit → conn.executemany
Also on this thread: 1 secondary (1 call), 2 tertiary (1 local op, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] sqlite3.connect: sqlite3.connect(DB_PATH) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.connect`
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close`
- [db, by tool role] conn.commit: conn.commit() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.commit`
- [db write] conn.executemany: conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device_id"], r["ts"], r["metric"], r["value"], r["received_at"]) for r in readings]) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.executemany` — SQL: write readings (device_id, ts, metric, value, received_at) · 5 placeholders
Untraceable hops: conn.executescript [dynamic]

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.storage (project funnel wrapping sqlite3) — callee unresolved: conn.executescript(SCHEMA)
- sqlite3 [db, stdlib] via telemetry.storage: sqlite3.connect(DB_PATH) [db]; conn.close() [db, by tool role]; conn.commit() [db, by tool role]; conn.executemany("insert into readings (device_id, ts, metric, value, received_at) values (?, ?, ?, ?, ?)", [(r["device… [db]
Language builtins (not boundaries): len

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 1 site]; sqlite3 [db, stdlib, 1 site]

Cross-thread: reaches (none); reached by telemetry/app.py:ingest_route, telemetry/backfill.py:backfill_from_file, telemetry/cli.py:main, telemetry/ingest.py:ingest_batch
Tested by: no discovered test reaches this thread.
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 1 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — CALLED here; sqlite3 (stdlib; 1 site(s) in 1 file(s)) — CALLED here

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
- [perf-lever · human-stated — authoritative] Readings are written through storage.insert_readings in batches (backfill uses BATCH_SIZE = 500) — one executemany per batch. Never one insert per row: a 2M-row backfill took eleven hours that way.
- [invariant · human-stated — authoritative] Every production telemetry.db predates every schema change (the fleet hosts were installed in 2025 and are never re-created), so `create table if not exists` NEVER adds a column to a live install. A change to storage.SCHEMA ships with an idempotent migration step (ALTER TABLE ... ADD COLUMN, guarded by a PRAGMA table_info check) in telemetry/migrations.py, invoked from storage._get_conn() before any query. (ops runbook §7 — schema changes; migrations.py does not exist yet because no schema change has shipped since the runbook was written)
