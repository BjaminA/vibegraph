# Who can reach each server (derived; a place to look, not a verdict)

2 server(s) found. For each: where it binds (the host at its listen call, its configuration's values, or the framework's default when none is given), what it mounts before its handlers, which routes pass an authentication guard, and what its handlers reach. A guard is recognised by name, by a ratified spec, or by a stated rule naming the project's gate; it is not proved to reject.

## Exposed, privileged and not guarded (1)

### HTTP API (express), `gateway/server.ts:73` (express, HIGH)

- binds every interface: host `0.0.0.0` (express's default when no host is given (Node's server.listen(): an omitted host means every interface (nodejs.org/api/net.html#serverlisten))), port 3000
- no authentication guard before its handlers (POST /ingest, GET /devices/:id, GET /fleet, GET /export, GET /health)
- its handlers reach: http
- a rule that would keep it: every route of HTTP API (express) (the express server) passes an authentication guard before its handler (or it binds 127.0.0.1)

## Every server

| server | binds | guarded | CORS | reaches |
|---|---|---|---|---|
| HTTP API (express), `gateway/server.ts:73` (express) | all-interfaces | none | none | http |
| HTTP API (flask), `telemetry/app.py:64` (flask) | loopback | some | none | db |
