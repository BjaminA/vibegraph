# Flows (derived — every hop that leaves a thread's language or process)

A hop is a weighed claim over parsed data on both sides: the caller names its target by a literal (a URL shape, a script path, a tool name) and the callee declares it (a route, a parsed file, a registration). `path` = one target; `ambiguous` = several named, none claimed; `unmatched` = the literal names nothing this project parses. Read top-down from what the user sees to the script that ingests; the reverse index below reads the other way. A hop never widens a thread: each thread's own files stay one language.

## Commands — a thread runs a script

- `ops/deploy.sh:main` — deploy.sh (shell) → psql `migrations/latest.sql` (ops/deploy.sh) → **unmatched**: no parsed file's path ends with that literal — a script outside the parsed tree, a typo, or a path assembled at runtime; named by a string literal in psql; the command that carries it (a platform CommandSocket, exec, child_process) is attributed on the boundary node, not here

## HTTP — a thread calls a route

- `gateway/server.ts:postIngestRoute` — POST /ingest (express) → fetch `/ingest` (gateway/api_client.ts) → `telemetry/app.py:ingest_route` — ingest_route (flask) [path+method]
  - the target leaves through: jsonify, request.get_json, ?.strip, isinstance, len, enumerate, max, min, …
- `gateway/server.ts:getDevice` — GET /devices/:id (express) → fetch `/devices/*` (gateway/api_client.ts) → `telemetry/app.py:device_route` — device_route (flask) [path]
  - the target leaves through: jsonify, int, time.time, sqlite3.connect, conn.close, ValueError, len, sum
- `gateway/server.ts:getFleet` — GET /fleet (express) → fetch `/devices/*` (gateway/api_client.ts) → `telemetry/app.py:device_route` — device_route (flask) [path]
  - the target leaves through: jsonify, int, time.time, sqlite3.connect, conn.close, ValueError, len, sum
- `gateway/server.ts:getFleet` — GET /fleet (express) → fetch `/devices` (gateway/api_client.ts) → `telemetry/app.py:devices_route` — devices_route (flask) [path]
  - the target leaves through: jsonify, sqlite3.connect, conn.close
- `gateway/server.ts:getExport` — GET /export (express) → fetch `/export` (gateway/api_client.ts) → `telemetry/app.py:export_route` — export_route (flask) [path]
  - the target leaves through: int, request.args.get, Response, io.StringIO, buffer.getvalue, csv.writer, sqlite3.connect, conn.close
- `ops/deploy.sh:main` — deploy.sh (shell) → curl `/health` (ops/deploy.sh) → `gateway/server.ts:getHealth` — GET /health (express) [ambiguous]
  - the target leaves through: no external boundary the IR sees
- `ops/deploy.sh:main` — deploy.sh (shell) → curl `/health` (ops/deploy.sh) → `telemetry/app.py:health` — health (flask) [ambiguous]
  - the target leaves through: jsonify

## Reverse index — what runs each target

- `gateway/server.ts:getHealth` — GET /health (express) ← `ops/deploy.sh:main` (http: /health)
- `telemetry/app.py:device_route` — device_route (flask) ← `gateway/server.ts:getDevice` (http: /devices/*); `gateway/server.ts:getFleet` (http: /devices/*)
- `telemetry/app.py:devices_route` — devices_route (flask) ← `gateway/server.ts:getFleet` (http: /devices)
- `telemetry/app.py:export_route` — export_route (flask) ← `gateway/server.ts:getExport` (http: /export)
- `telemetry/app.py:health` — health (flask) ← `ops/deploy.sh:main` (http: /health)
- `telemetry/app.py:ingest_route` — ingest_route (flask) ← `gateway/server.ts:postIngestRoute` (http: /ingest)
