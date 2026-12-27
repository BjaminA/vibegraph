# telemetry/app:export_route

Entry point: `telemetry/app.py:export_route` (route)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: telemetry/app:export_route (Python, telemetry/app.py); files reached: telemetry/app.py, telemetry/export.py, telemetry/storage.py
Enters: (no parameters)
Leaves: no declared return type; returns `Response(export_csv(rows), mimetype="text/csv")`
Doc: CSV of readings between two epoch seconds (defaults: last hour).
Path (primary — what this thread does, in walk order): export_route → readings_between → _get_conn → sqlite3.connect → conn.close → conn.execute().fetchall
Also on this thread: 6 secondary (5 calls, 1 helper), 8 tertiary (7 local ops, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] sqlite3.connect: sqlite3.connect(DB_PATH) → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.connect`
- [db, by tool role] conn.close: conn.close() → sqlite3 [db, stdlib] via telemetry.storage `external:sqlite3.Connection.close`
- [db read] conn.execute().fetchall: conn.execute(
    "select device_id, ts, metric, value from readings where ts >= ? order by ts", (since,)
).fetchall() → inside telemetry.storage (project funnel wrapping sqlite3) `dynamic:conn.execute().fetchall` — SQL: read readings (device_id, ts, metric, value) · 1 placeholder
- [db read] conn.execute().fetchall: conn.execute(
    "select device_id, ts, metric, value from readings where ts between ? and ? order by ts",
    (since, until),
).fetchall() → inside telemetry.storage (project funnel wrapping sqlite3) `dynamic:conn.execute().fetchall@1` — SQL: read readings (device_id, ts, metric, value) · 2 placeholders
Untraceable hops: conn.executescript [dynamic]; +3 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- inside telemetry.storage (project funnel wrapping sqlite3) — callee unresolved: conn.executescript(SCHEMA); conn.execute( "select device_id, ts, metric, value from readings where ts >= ? order by ts", (since,) ).fetchall() [db]; conn.execute( "select device_id, ts, metric, value from readings where ts between ? and ? order by ts", (since, until),… [db]
- flask [web-framework]: request.args.get("until", 0); Response(export_csv(rows), mimetype="text/csv"); request.args.get("since", 0)
- sqlite3 [db, stdlib] via telemetry.storage: sqlite3.connect(DB_PATH) [db]; conn.close() [db, by tool role]
- csv [runtime, stdlib]: writer.writerow([row.get(column, "") for column in EXPORT_COLUMNS]); csv.writer(buffer); writer.writerow(EXPORT_COLUMNS)
- io [runtime, stdlib]: io.StringIO(); buffer.getvalue()
Not attributed to a tool (no callee, binding, call site or funnel resolved — 1 of 16): row.get [dynamic]
Language builtins (not boundaries): int

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): telemetry.storage [db, project funnel wrapping sqlite3, 2 sites]; flask [web-framework, 1 site]; csv [runtime, stdlib, 1 site]; io [runtime, stdlib, 1 site]; sqlite3 [db, stdlib, 1 site]

Cross-thread: reaches telemetry/export.py:export_csv, telemetry/storage.py:readings_between; reached by gateway/server.ts:getExport
Tested by: `telemetry/tests/test_ingest.py:test_export_round_trips_and_keeps_the_column_order` (reaches 1 of its steps).
Configured by: no environment variable the IR sees.
Where static knowledge ends: 0 resolution gap(s), 6 runtime dispatch, 2 uncaptured, 1 boundary/boundaries with no tool
Note: uncaptured: a statement hides calls the parser did not decompose — the externals list is incomplete there.

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- web framework: flask (1 site(s) in 1 file(s)) — CALLED here
- database: telemetry.storage (project funnel wrapping sqlite3; 6 site(s) in 6 file(s)) — CALLED here; sqlite3 (stdlib; 1 site(s) in 1 file(s)) — CALLED here
- standard library / build / test / in-process utility: csv, io

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [proxy · human-stated — authoritative] replace requests with telemetry.http_client — Every outbound HTTP call from the Python service leaves through telemetry/http_client.py (post_json / get_json): it routes via the egress proxy and attaches the service token. A direct requests.* call anywhere else in telemetry/ is a production incident, not a style issue. (reason: the egress proxy and the service token live in the wrapper; a bare call bypasses both) (ops runbook §4 — egress allow-list)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [invariant · human-stated — authoritative] Operators are paged ONLY through alerts.notify, and only after alerts.should_notify has applied its 5-minute per-(device, metric) dedup. No other module may call notify or post to the webhook — a flapping sensor once paged the on-call forty times in a minute. (post-incident action, 2026-06)
- [perf-lever · human-stated — authoritative] Readings are written through storage.insert_readings in batches (backfill uses BATCH_SIZE = 500) — one executemany per batch. Never one insert per row: a 2M-row backfill took eleven hours that way.
- [invariant · human-stated — authoritative] Every production telemetry.db predates every schema change (the fleet hosts were installed in 2025 and are never re-created), so `create table if not exists` NEVER adds a column to a live install. A change to storage.SCHEMA ships with an idempotent migration step (ALTER TABLE ... ADD COLUMN, guarded by a PRAGMA table_info check) in telemetry/migrations.py, invoked from storage._get_conn() before any query. (ops runbook §7 — schema changes; migrations.py does not exist yet because no schema change has shipped since the runbook was written)
