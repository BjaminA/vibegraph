# Plan for the task (derived — dependencies first; the same decomposition a live run starts from)

Task: Devices now report a `region`. Persist it in `telemetry/storage.py` (the schema, `insert_readings`, `readings_between`), accept it on ingest (`telemetry/ingest.py`, `telemetry/schema.py`, `telemetry/normalize.py`), include it in the CSV export (`telemetry/export.py`), show it on the device summary (`telemetry/devices.py`) and the gateway fleet view (`gateway/server.ts`, `getFleet`), and let the operators know when a device's region changes (`telemetry/alerts.py`).

**Code-shaped tokens in the task that matched NO thread:** `region` — the plan does not cover them; look before editing there.

Build order is dependencies-first: a packet's `depends on` packets are built BEFORE it. `outside this plan` names threads the packet touches that no packet owns — a change needed there is outside the task as decomposed, so say so rather than guessing. The decomposition is lexical over the IR (which threads own the code the task names), never a semantic guess; what each packet should DO is yours to decide.

## p1 · telemetry/ingest:ingest_batch

- entry point: `telemetry/ingest.py:ingest_batch` (public_api); matched on `telemetry/storage.py`, `telemetry/ingest.py`, `telemetry/schema.py`, `telemetry/normalize.py`, `telemetry/alerts.py`, `insert_readings`
- files reached (this packet's edit scope): telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py
- depends on: nothing in this plan
- outside this plan: reaches telemetry/alerts.py:evaluate, telemetry/http_client.py:post_json, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_batch, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 14 runtime dispatch, 1 uncaptured
- contract: 1 param(s), returns no declared type, effects db×2, 0 round trip(s) in loops, 4 stated rule(s) routed (c1, c3, c5, c6)
- thread contract: threads/telemetry_ingest.py_ingest_batch.md
- closing bar (what a review of this packet checks): edits inside telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p2 · telemetry/backfill:backfill_from_file

- entry point: `telemetry/backfill.py:backfill_from_file` (public_api); matched on `telemetry/storage.py`, `telemetry/schema.py`, `telemetry/normalize.py`, `telemetry/export.py`, `insert_readings`
- files reached (this packet's edit scope): telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py
- depends on: nothing in this plan
- outside this plan: reaches telemetry/export.py:parse_export, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings; reached by —
- boundaries: statically complete — 0 resolution gap(s), 8 runtime dispatch, 0 uncaptured
- contract: 1 param(s), returns int, effects db×2 fs×1, 1 round trip(s) in loops, 5 stated rule(s) routed (c1, c2, c3, c5, c6)
- thread contract: threads/telemetry_backfill.py_backfill_from_file.md
- closing bar (what a review of this packet checks): edits inside telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p3 · gateway/server.ts:getFleet

- entry point: `gateway/server.ts:getFleet` (route); matched on `gateway/server.ts`, `getFleet`
- files reached (this packet's edit scope): gateway/server.ts, gateway/api_client.ts
- depends on: nothing in this plan
- outside this plan: reaches —; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 5 runtime dispatch, 1 uncaptured
- contract: 2 param(s), returns no declared type, effects http×2, 1 round trip(s) in loops, 2 stated rule(s) routed (c2, c4)
- thread contract: threads/gateway_server.ts_getFleet.md
- closing bar (what a review of this packet checks): edits inside gateway/server.ts, gateway/api_client.ts; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 2 stated check(s) pass or are reviewed: guards, not-in-loop; 1 advisory check(s) named, never rejecting; evidence derived+stated

## p4 · telemetry/app:export_route

- entry point: `telemetry/app.py:export_route` (route); matched on `telemetry/storage.py`, `telemetry/export.py`, `readings_between`
- files reached (this packet's edit scope): telemetry/app.py, telemetry/export.py, telemetry/storage.py
- depends on: nothing in this plan
- outside this plan: reaches telemetry/export.py:export_csv, telemetry/storage.py:readings_between; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 6 runtime dispatch, 2 uncaptured
- contract: 0 param(s), returns no declared type, effects db×3, 0 round trip(s) in loops, 5 stated rule(s) routed (c1, c2, c3, c5, c6)
- thread contract: threads/telemetry_app.py_export_route.md
- closing bar (what a review of this packet checks): edits inside telemetry/app.py, telemetry/export.py, telemetry/storage.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p5 · telemetry/devices:device_summary

- entry point: `telemetry/devices.py:device_summary` (public_api); matched on `telemetry/storage.py`, `telemetry/devices.py`, `readings_between`
- files reached (this packet's edit scope): telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py
- depends on: nothing in this plan
- outside this plan: reaches telemetry/metrics_math.py:rolling_mean, telemetry/storage.py:latest_for_device, telemetry/storage.py:readings_between; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 4 runtime dispatch, 3 uncaptured
- contract: 1 param(s), returns dict | None, effects db×4, 0 round trip(s) in loops, 4 stated rule(s) routed (c1, c3, c5, c6)
- thread contract: threads/telemetry_devices.py_device_summary.md
- closing bar (what a review of this packet checks): edits inside telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p6 · telemetry/app:ingest_route

- entry point: `telemetry/app.py:ingest_route` (route); matched on `telemetry/storage.py`, `telemetry/ingest.py`, `telemetry/schema.py`, `telemetry/normalize.py`, `telemetry/alerts.py`, `insert_readings`
- files reached (this packet's edit scope): telemetry/app.py, telemetry/auth.py, telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py
- depends on: p1
- outside this plan: reaches telemetry/alerts.py:evaluate, telemetry/auth.py:require_token, telemetry/http_client.py:post_json, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_batch, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 16 runtime dispatch, 2 uncaptured
- contract: 0 param(s), returns no declared type, effects db×2, 0 round trip(s) in loops, 5 stated rule(s) routed (c1, c2, c3, c5, c6)
- thread contract: threads/telemetry_app.py_ingest_route.md
- closing bar (what a review of this packet checks): edits inside telemetry/app.py, telemetry/auth.py, telemetry/ingest.py, telemetry/schema.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/alerts.py, telemetry/http_client.py, telemetry/storage.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p7 · telemetry/cli:main

- entry point: `telemetry/cli.py:main` (cli); matched on `telemetry/storage.py`, `telemetry/schema.py`, `telemetry/normalize.py`, `telemetry/export.py`, `insert_readings`, `readings_between`
- files reached (this packet's edit scope): telemetry/cli.py, telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py
- depends on: p2
- outside this plan: reaches telemetry/export.py:export_csv, telemetry/export.py:parse_export, telemetry/metrics_math.py:clamp, telemetry/normalize.py:normalize_reading, telemetry/schema.py:validate_reading, telemetry/storage.py:insert_readings, telemetry/storage.py:readings_between; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 19 runtime dispatch, 2 uncaptured
- contract: 0 param(s), returns int, effects db×4 fs×2, 1 round trip(s) in loops, 5 stated rule(s) routed (c1, c2, c3, c5, c6)
- thread contract: threads/telemetry_cli.py_main.md
- closing bar (what a review of this packet checks): edits inside telemetry/cli.py, telemetry/backfill.py, telemetry/normalize.py, telemetry/metrics_math.py, telemetry/storage.py, telemetry/schema.py, telemetry/export.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

## p8 · telemetry/app:device_route

- entry point: `telemetry/app.py:device_route` (route); matched on `telemetry/storage.py`, `telemetry/devices.py`, `readings_between`
- files reached (this packet's edit scope): telemetry/app.py, telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py
- depends on: p5
- outside this plan: reaches telemetry/metrics_math.py:rolling_mean, telemetry/storage.py:latest_for_device, telemetry/storage.py:readings_between; reached by —
- boundaries: NOT statically complete — 0 resolution gap(s), 4 runtime dispatch, 3 uncaptured
- contract: 1 param(s), returns no declared type, effects db×4, 0 round trip(s) in loops, 5 stated rule(s) routed (c1, c2, c3, c5, c6)
- thread contract: threads/telemetry_app.py_device_route.md
- closing bar (what a review of this packet checks): edits inside telemetry/app.py, telemetry/devices.py, telemetry/storage.py, telemetry/metrics_math.py; every edited file re-parsed; entry-point signature unchanged; nothing loosened; 9 stated check(s) pass or are reviewed: c1, c3, c3, c3, c5, guards, handles-failure, not-in-loop, annotated; 2 advisory check(s) named, never rejecting; evidence derived+stated

