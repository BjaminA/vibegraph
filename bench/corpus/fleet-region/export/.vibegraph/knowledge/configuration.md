# Configuration (derived — the environment variables the code reads)

8 variable(s) are read by name. A read is `process.env.X`, `import.meta.env.X`, `os.environ["X"]`, `getenv("X")`, `env::var("X")`, or an UPPERCASE `$X` a bash script expands and never assigns. A name built at runtime is not a name and is not here. A variable counts as SET when something that reaches a host writes it: an env template, a compose `environment:`, a Dockerfile `ENV`/`ARG`, a systemd `Environment=`, a pm2 `env` block, a k8s `env:` list, or a GitHub workflow (`env:` keys, an `envs:` passthrough, or a run step that writes it onward).

The project declares no environment anywhere this can read (no env template, compose, Dockerfile, systemd, pm2, k8s or deploy workflow), so nothing can be checked against a declaration.

## Values the code and the deploys give (0 disagree)

Kept only for names that say where something runs or connects (a host, a port, a URL, a command); never a secret's, and a URL's credentials are cut. A `.env` file is never read; one a deploy step writes is seen in that step.

- `BACKUP_BUCKET`: `fleet-backups` (the code's default, ops/lib/env.sh:7)
- `DB_HOST`: `db.internal` (the code's default, ops/lib/env.sh:6)
- `FLEET_API`: `http://localhost:5000` (the code's default, gateway/api_client.ts:4)
- `FLEET_EGRESS_PROXY`: `http://egress.internal:3128` (the code's default, telemetry/http_client.py:7)
- `FLEET_INGEST_TOKENS`: `gateway-dev-token` (the code's default, telemetry/auth.py:5)
- `FLEET_SERVICE_TOKEN`: `dev-token` (the code's default, telemetry/http_client.py:8)
- `KEEP_BACKUPS`: `7` (the code's default, ops/lib/env.sh:8)
- `RELEASE`: `v3.1.0` (the code's default, ops/lib/env.sh:5)

## Every variable

| variable | if unset | set by | read in | threads |
|---|---|---|---|---|
| `BACKUP_BUCKET` | no default | — | `ops/backup.sh`, `ops/lib/env.sh` | 2 |
| `DB_HOST` | no default | — | `ops/backup.sh`, `ops/deploy.sh`, `ops/lib/env.sh` | 2 |
| `FLEET_API` | has a default | — | `gateway/api_client.ts` | 4 |
| `FLEET_EGRESS_PROXY` | has a default | — | `telemetry/http_client.py` | 4 |
| `FLEET_INGEST_TOKENS` | has a default | — | `telemetry/auth.py` | 2 |
| `FLEET_SERVICE_TOKEN` | has a default | — | `telemetry/http_client.py` | 4 |
| `KEEP_BACKUPS` | has a default | — | `ops/lib/env.sh` | 2 |
| `RELEASE` | no default | — | `ops/deploy.sh`, `ops/lib/env.sh` | 2 |
