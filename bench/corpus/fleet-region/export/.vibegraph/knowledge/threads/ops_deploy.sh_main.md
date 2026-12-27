# ops/deploy.sh:main

Entry point: `ops/deploy.sh:main` (cli)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: ops/deploy.sh:main (Bash, ops/deploy.sh); files reached: ops/deploy.sh, ops/lib/env.sh, ops/lib/log.sh
Enters: (no parameters)
Leaves: no declared return type; returns `0`
Doc: Build, migrate, restart, verify.
Path (primary — what this thread does, in walk order): main → build_codec → make → migrate_db → psql → restart_hosts → ssh → smoke_hosts → curl
Also on this thread: 2 secondary (2 helpers), 3 tertiary (2 logs, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [db] psql: psql(-h, "$DB_HOST", -f, migrations/latest.sql) → psql [db] `external:psql`
- [http] curl: curl(-fsS, "http://$host/health") → curl [http-client] `external:curl`
- [log] echo: echo("[fleet-ops] $1") → shell [runtime, stdlib] `external:echo`
- [log] logger: logger(-t, fleet-ops, "$1") → shell [runtime, stdlib] `external:logger`
- [subprocess] make: make(-C, codec, decode) → make [build] `external:make`
- [subprocess] ssh: ssh("deploy@$host", "systemctl restart fleet-api") → ssh [remote] `external:ssh`

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- curl [http-client]: curl(-fsS, "http://$host/health") [http]
- psql [db]: psql(-h, "$DB_HOST", -f, migrations/latest.sql) [db]
- ssh [remote]: ssh("deploy@$host", "systemctl restart fleet-api") [subprocess]
- make [build]: make(-C, codec, decode) [subprocess]
- shell [runtime, stdlib]: echo("[fleet-ops] $1") [log]; logger(-t, fleet-ops, "$1") [log]

Round trips inside loops (each iteration pays these — the lever to pull is batching, not micro-optimising):
- `ops/deploy.sh:restart_hosts.fn/for@0` (for host in "${API_HOSTS[@]}"): ssh [subprocess] → ssh [remote]
- `ops/deploy.sh:smoke_hosts.fn/for@0` (for host in "${API_HOSTS[@]}"): curl [http] → curl [http-client]

Stack (tools this thread's files use — IR fact, project funnels first): curl [http-client, 1 site]; psql [db, 1 site]; ssh [remote, 1 site]; make [build, 1 site]

Crosses into (hops that leave this thread's language or process — HTTP to a route, a command to a script, a tool call to its registration; a weighed claim, never a resolved edge; this thread's own files stay one language):
- GET /health -> AMBIGUOUS: gateway/server.ts:getHealth [GET, express] OR telemetry/app.py:health [GET assumed, flask] (ambiguous)
  what this match could not establish: 2 routes serve this path and nothing here separates them — both are named, neither is claimed; the caller states no method; curl defaults to GET; telemetry/app.py:health declares no methods, so its framework's default (GET) is assumed; the request's base URL is not resolved, so the match is on path shape alone
- runs `migrations/latest.sql` -> nothing in this project is that script (psql in ops/deploy.sh)
  what this match could not establish: no parsed file's path ends with that literal — a script outside the parsed tree, a typo, or a path assembled at runtime; named by a string literal in psql; the command that carries it (a platform CommandSocket, exec, child_process) is attributed on the boundary node, not here

Cross-thread: reaches gateway/server.ts:getHealth, telemetry/app.py:health; reached by (none)
Tested by: no discovered test reaches this thread.
Configured by: `BACKUP_BUCKET`, `DB_HOST`, `KEEP_BACKUPS`, `RELEASE`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- HTTP client: curl (1 site(s) in 1 file(s)) — CALLED here
- database: psql (1 site(s) in 1 file(s)) — CALLED here
- remote access: ssh (1 site(s) in 1 file(s)) — CALLED here
- standard library / build / test / in-process utility: make

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED)
None of the stated constraints route to this thread.
