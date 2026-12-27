# t — system map

Derived from the code by vibegraph 0.55.1 at `no-git`: 6 processes · 0 dispatchers · 8 boundary tools · 3 hops between processes · 0 deployment/trust groups · 46 entry points · 5 subsystems.

Every line is DERIVED from the code unless marked **stated** (a person decided it) or *proposed* (a model suggested it; nobody has ratified it). The same facts as data: `architecture.vibegraph.json` (every record, every lens). The picture, for people: `architecture.html`. Per-thread detail: `threads/INDEX.md`; end-to-end chains: `flows.md`; the rules: `constraints.md`.

## Start here

No primary path is stated. Read the Bird's-eye below, then the process with the most entry points. (A person can state one in `.vibegraph/architecture.json`, or `vibegraph-knowledge architecture --propose` drafts one for review.)

## Bird's-eye

_the system in a dozen named boxes: who reaches it, the processes and dispatchers that carry the flow, the most-called tools, one arrow per pair._

- **HTTP API (express)** → HTTP API (flask) (HTTP ×5) · fetch (HTTP ×10)
- **HTTP API (flask)** → sqlite3 (SQL ×11) · SQL tables (write ×9)
- **Scripts** → HTTP API (express) (HTTP) · HTTP API (flask) (HTTP) · AWS S3 (HTTPS · cloud API) · curl (HTTP) · pg_dump (SQL) · psql (SQL) · ssh (SSH)
- not drawn at this height: 1 process no hop touches (Library)

## Where things run

No deployment or trust group is stated, so this is the derived nesting only (a dispatcher sits under the process it runs in).

- process **HTTP API (express)** — 5 entry points · 6 files · express
- process **HTTP API (flask)** — 6 entry points · 11 files · flask
- process **CLI (argparse)** — 1 entry point · 7 files · argparse
- process **CLI (cpp)** — 1 entry point · 2 files
- process **Library** — 20 entry points · 11 files
- process **Scripts** — 2 entry points · 4 files · shell

## Processes

_Each process: what it is, its entry points, the tools it calls, and its hops to and from other processes (the Flows lens). A hop's protocol is read from a fact; where that fact is weak (a presence claim, an ambiguous match) the reason is given._

### HTTP API (express)

`cluster:api-express:.` · api-express · frameworks express · root `.` · 5 entry points · 6 files reached
- entry points: `POST /ingest`, `GET /devices/:id`, `GET /fleet`, `GET /export`, `GET /health`
- calls: `fetch` HTTP ×10 via api_client
- → **HTTP API (flask)** http `HTTP` (GET, POST) ×5, path
- ← from **Scripts** (HTTP)

### HTTP API (flask)

`cluster:api-flask:.` · api-flask · frameworks flask · root `.` · 6 entry points · 11 files reached
- entry points: `alerts_route`, `device_route`, `devices_route`, `export_route`, `health`, `ingest_route`
- calls: `sqlite3` SQL ×11 via storage, `zone:sql:tables` write ×5, `zone:sql:tables` read ×4
- ← from **HTTP API (express)** (HTTP ×5) · **Scripts** (HTTP)

### CLI (argparse)

`cluster:cli-argparse:.` · cli-argparse · frameworks argparse · root `.` · 1 entry point · 7 files reached
- entry points: `main`
- calls: `sqlite3` SQL ×5 via storage, `zone:sql:tables` write ×5, `zone:sql:tables` read ×4

### CLI (cpp)

`cluster:cli-cpp:.` · cli-cpp · root `.` · 1 entry point · 2 files reached
- entry points: `main.cpp`

### Library

`cluster:library:.` · library · root `.` · 20 entry points · 11 files reached
- entry points: `evaluate`, `recent_events`, `require_token`, `backfill_from_file`, `device_summary`, `list_device_ids`, `export_csv`, `parse_export` +12 more
- calls: `sqlite3` SQL ×27 via storage, `zone:sql:tables` write ×5, `zone:sql:tables` read ×4

### Scripts

`cluster:scripts:.` · scripts · frameworks shell · root `.` · 2 entry points · 4 files reached
- entry points: `backup.sh`, `deploy.sh`
- calls: `cloud:aws:s3` HTTPS · cloud API, `curl` HTTP, `pg_dump` SQL, `psql` SQL, `ssh` SSH
- → **HTTP API (express)** http `HTTP` (GET), ambiguous
- → **HTTP API (flask)** http `HTTP` (GET), ambiguous
- weak evidence: the caller's URL shape matches a route this project serves

## Boundaries (what the processes talk to)

| tool | category | role | protocol | called by | via | origin |
|---|---|---|---|---|---|---|
| `AWS S3` | cloud | cloud | HTTPS · cloud API | Scripts ×1 | — | third-party |
| `curl` | external | http-client | HTTP | Scripts ×1 | — | third-party |
| `fetch` | external | http-client | HTTP | HTTP API (express) ×10 | api_client | stdlib |
| `pg_dump` | database | db | SQL | Scripts ×1 | — | third-party |
| `psql` | database | db | SQL | Scripts ×1 | — | third-party |
| `sqlite3` | database | db | SQL | HTTP API (flask) ×11, CLI (argparse) ×5, Library ×27 | storage | stdlib |
| `ssh` | external | remote | SSH | Scripts ×1 | — | third-party |
| `sql:tables` | database | db | read, write | HTTP API (flask) ×4, HTTP API (flask) ×5, CLI (argparse) ×4, CLI (argparse) ×5 +2 more | — | project |

## What crosses the edges (the Payloads lens)

- **HTTP API (express)** → **HTTP API (flask)** (HTTP): sends keys `method`, `headers`, `headers.content-type`, `headers.authorization`, `body`, accepts `ingest_route() → jsonify({"error": "unauthorised"}), 401 | …`, sends `fetch('${API_BASE}/devices/${encodeURIComponent(id)}')`, accepts `device_route(device_id) → jsonify({"error": "unknown device…` +5 more
- **Scripts** → **HTTP API (express)** (HTTP): accepts `getHealth(req, res) → no declared or literal return`, stated (stated) `The /export CSV is consumed by the nightly BI job, which re…`
- **Scripts** → **HTTP API (flask)** (HTTP): accepts `health() → jsonify({"ok": True})`, stated (stated) `The /export CSV is consumed by the nightly BI job, which re…`
- **HTTP API (express)** → **fetch** (HTTP): sends keys `method`, `headers`, `headers.content-type`, `headers.authorization`, `body`

## Deployment and trust boundaries (the Trust lens)

None stated. The map cannot say which host or network anything runs in until a person states it (or ratifies a proposal).

## Subsystems (the System view's subsystem tier)

- **Express backend** — backend · express · 32 files · 21 threads touch it
- **Database** — db · 15 threads touch it (effectKind:db)
- **Filesystem** — fs · 3 threads touch it (effectKind:fs)
- **Subprocess** — subprocess · 2 threads touch it (effectKind:subprocess)
- **Logging** — log · 3 threads touch it (effectKind:log)
- 4 effect edges (fs, log, subprocess, db); 5 call edges

## Which threads drive which (the Threads toggle)

50 thread-to-thread calls, 7 hops across processes.
- `POST /ingest` → `ingest_route` hop `POST /ingest`, path+method
- `GET /devices/:id` → `device_route` hop `GET /devices/*`, path
- `GET /fleet` → `device_route` hop `GET /devices/*`, path
- `GET /fleet` → `devices_route` hop `GET /devices`, path
- `GET /export` → `export_route` hop `GET /export`, path
- `deploy.sh` → `GET /health` hop `GET /health`, ambiguous
- `deploy.sh` → `health` hop `GET /health`, ambiguous
- `alerts_route` → `recent_events` call
- `device_route` → `device_summary` call
- `device_route` → `latest_for_device` call
- `device_route` → `readings_between` call
- `device_route` → `rolling_mean` call
- `devices_route` → `list_device_ids` call
- `devices_route` → `list_devices` call
- `export_route` → `export_csv` call
- `export_route` → `readings_between` call
- `ingest_route` → `require_token` call
- `ingest_route` → `ingest_batch` call
- `ingest_route` → `validate_batch` call
- `ingest_route` → `normalize_reading` call
- `ingest_route` → `clamp` call
- `ingest_route` → `validate_reading` call
- `ingest_route` → `evaluate` call
- `ingest_route` → `post_json` call
- `ingest_route` → `insert_readings` call
- +32 more in `architecture.vibegraph.json` → `threads`

## What each box does (in → process → out)

_In and out follow the DATA (a read brings data back to the caller). Process words: serves, renders, calls, runs, mediates, routes, reads, writes, watches, stores, queues, decides, validates, transforms — each said only with its evidence. Keys are what the code spells at the call, never values; → after a store names who takes it next._

- **HTTP API (express)** — in: Scripts (HTTP) · **serves (routes in gateway/server.ts) · calls (to HTTP API (flask) (HTTP); call on fetch (fetch(`${API_BASE}/ingest`, { method: "POST", headers: { "content-type": "application/json", authori)))** · out: fetch (call: method, headers, headers.content-type, headers.authorization, body); HTTP API (flask) (HTTP: method, headers, headers.content-type, headers.authorization, body)
- **HTTP API (flask)** — in: HTTP API (express) (HTTP: method, headers, headers.content-type, headers.authorization, body); Scripts (HTTP); SQL tables (read) → CLI (argparse) writes, Library writes · **serves (routes in telemetry/app.py) · calls (call on sqlite3 (sqlite3.connect(DB_PATH))) · reads (reads SQL tables) · writes (write on sqlite3 (sqlite3.connect(DB_PATH)); writes SQL tables)** · out: SQL tables (write) → CLI (argparse) reads, Library reads; sqlite3 (call); sqlite3 (write)
- **CLI (argparse)** — in: SQL tables (read) → HTTP API (flask) writes, Library writes · **calls (call on sqlite3 (sqlite3.connect(DB_PATH))) · reads (reads SQL tables) · writes (write on sqlite3 (sqlite3.connect(DB_PATH)); writes SQL tables)** · out: SQL tables (write) → HTTP API (flask) reads, Library reads; sqlite3 (call); sqlite3 (write)
- **CLI (cpp)** — in: — · **—** · out: —
- **Library** — in: SQL tables (read) → HTTP API (flask) writes, CLI (argparse) writes · **calls (call on sqlite3 (sqlite3.connect(DB_PATH))) · reads (reads SQL tables) · writes (write on sqlite3 (sqlite3.connect(DB_PATH)); writes SQL tables)** · out: SQL tables (write) → HTTP API (flask) reads, CLI (argparse) reads; sqlite3 (call); sqlite3 (write)
- **Scripts** — in: — · **calls (to HTTP API (express) (HTTP); to HTTP API (flask) (HTTP); call on AWS S3 (aws(s3, cp, "backups/fleet-$(date +%F).sql", "s3://$BACKUP_BUCKET/")); call on curl (curl(-fsS, "http://$host/health")); call on pg_dump (pg_dump(-h, "$DB_HOST", fleet)); call on psql (psql(-h, "$DB_HOST", -f, migrations/latest.sql)); call on ssh (ssh("deploy@$host", "systemctl restart fleet-api")))** · out: AWS S3 (call); curl (call); HTTP API (express) (HTTP); HTTP API (flask) (HTTP); pg_dump (call); psql (call); +1 more
- **AWS S3** — in: Scripts (call) · **—** · out: —
- **curl** — in: Scripts (call) · **calls (its role is http-client)** · out: —
- **fetch** — in: HTTP API (express) (call: method, headers, headers.content-type, headers.authorization, body) · **calls (its role is http-client)** · out: —
- **pg_dump** — in: Scripts (call) · **stores (its role is db)** · out: —
- **psql** — in: Scripts (call) · **stores (its role is db)** · out: —
- **sqlite3** — in: CLI (argparse) (call); CLI (argparse) (write); HTTP API (flask) (call); HTTP API (flask) (write); Library (call); Library (write) · **stores (its role is db)** · out: —
- **ssh** — in: Scripts (call) · **calls (its role is remote)** · out: —
- **SQL tables** — in: CLI (argparse) (write); HTTP API (flask) (write); Library (write) · **stores (holds devices, readings; its role is db)** · out: CLI (argparse) (read); HTTP API (flask) (read); Library (read)

## Not on this map (counted, never dropped)

- 11 test entry points; 1 hop that matched no receiver; 26 boundary call sites no rule attributed to a tool
- imported but never seen called: `requests`
- 11 test entry point(s) are not architecture and are left out of the picture.
- 1 hop(s) name nothing this project parses (flows.md lists them with the reason).
- 26 distinct boundary call site(s) on cluster threads reach no tool an attribution rule could name — they are not drawn.
- 1 file-cache or SQL zone(s) drawn from the code's paths and queries.
