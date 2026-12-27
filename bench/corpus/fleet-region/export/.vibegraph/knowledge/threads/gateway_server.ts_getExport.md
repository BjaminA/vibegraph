# gateway/server.ts:getExport

Entry point: `gateway/server.ts:getExport` (route)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: gateway/server.ts:getExport (TypeScript, gateway/server.ts); files reached: gateway/server.ts, gateway/api_client.ts, gateway/format.ts
Enters: req, res
Leaves: no declared return type
Doc: GET /export — proxy the CSV, parsed to rows for the dashboard table.
Path (primary — what this thread does, in walk order): getExport → fetchExport → fetch
Also on this thread: 2 secondary (1 output, 1 helper), 9 tertiary (9 local ops) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [http] fetch: fetch(`${API_BASE}/export?since=${since}`) → fetch [http-client, stdlib] via gateway.api_client `external:fetch`
Untraceable hops: res.json [dynamic]; +5 tertiary (local data work, runtime, logging)

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- express [web-framework]: res.json({ rows: csvToRows(csv) })
- fetch [http-client, stdlib] via gateway.api_client: fetch(`${API_BASE}/export?since=${since}`) [http]; res.text()
Not attributed to a tool (no callee, binding, call site or funnel resolved — 6 of 11): line.split [dynamic]; header.forEach [dynamic]; lines[0].split [external]; csv.split("\n").filter [external]; csv.split [external]; lines.slice [dynamic]
Local data operations (not boundaries - the receiver is a literal in this file): rows.push [list]
Language builtins (not boundaries): Number

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): gateway.api_client [http-client, project funnel wrapping fetch, 6 sites]; express [web-framework, 1 site]; fetch [http-client, stdlib, 4 sites]

Crosses into (hops that leave this thread's language or process — HTTP to a route, a command to a script, a tool call to its registration; a weighed claim, never a resolved edge; this thread's own files stay one language):
- GET /export -> telemetry/app.py:export_route [GET assumed, flask] (path)
  what this match could not establish: gateway/server.ts:getExport serves this path but is inside this thread's own files — a service calling itself is not a crossing; the caller states no method; fetch defaults to GET; telemetry/app.py:export_route declares no methods, so its framework's default (GET) is assumed; the request's base URL is not resolved, so the match is on path shape alone

Cross-thread: reaches telemetry/app.py:export_route; reached by (none)
Tested by: `gateway/gateway.test.ts:checkCsvParsesByHeader` (reaches 1 of its steps).
Configured by: `FLEET_API`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 6 runtime dispatch, 0 uncaptured, 6 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- web framework: express (1 site(s) in 1 file(s)) — present, not called on this thread
- HTTP client: gateway.api_client (project funnel wrapping fetch; 6 site(s) in 3 file(s)) — CALLED here; fetch (stdlib; 4 site(s) in 1 file(s)) — CALLED here

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED — not IR fact; the source of each line is named)
- [payload-schema · human-stated — authoritative] The /export CSV is consumed by the nightly BI job, which reads columns BY POSITION: device_id, ts, metric, value must stay the first four columns in exactly that order. Any new column is APPENDED after value, never inserted. (BI team contract — positional reader, no header parsing)
- [backend-call · human-stated — authoritative] The gateway never calls the Python service's /ingest without forwarding the caller's bearer token (auth.bearerToken); unauthenticated ingest is rejected at the edge with 401 and a {problems: [...]} body, never forwarded.
