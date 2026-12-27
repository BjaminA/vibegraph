# ops/backup.sh:main

Entry point: `ops/backup.sh:main` (cli)

## Thread contract (IR fact — auto-generated, do not edit)
Seed: ops/backup.sh:main (Bash, ops/backup.sh); files reached: ops/backup.sh, ops/lib/env.sh, ops/lib/log.sh
Enters: (no parameters)
Leaves: no declared return type; returns `0`
Path (primary — what this thread does, in walk order): main → dump_db → pg_dump → rotate_local → ls → upload_dump → aws
Also on this thread: 2 secondary (2 helpers), 7 tertiary (4 text tools, 2 logs, 1 return) — ranked as the thread view ranks them; the lists below lead with what matters.

Touches (external calls, by effect — the literal call text is what the code uses):
- [log] echo: echo("[fleet-ops] $1") → shell [runtime, stdlib] `external:echo`
- [log] logger: logger(-t, fleet-ops, "$1") → shell [runtime, stdlib] `external:logger`
- [subprocess] date: $(date +%F) → shell [runtime, stdlib] `external:date`
- [subprocess] pg_dump: pg_dump(-h, "$DB_HOST", fleet) → pg_dump [db] `external:pg_dump`
- [subprocess] ls: ls(-1t, backups/*.sql) → shell [runtime, stdlib] `external:ls`
- [subprocess] tail: tail(-n, +"$((KEEP_BACKUPS + 1))") → shell [runtime, stdlib] `external:tail`
- [subprocess] xargs: xargs(-r, rm, --) → shell [runtime, stdlib] `external:xargs`
- [subprocess] aws: aws(s3, cp, "backups/fleet-$(date +%F).sql", "s3://$BACKUP_BUCKET/") → aws [cloud] `external:aws`
- [subprocess] date: $(date +%F) → shell [runtime, stdlib] `external:date@1`

Leaves the project through (boundaries by tool — IR fact; `via` = the project funnel the call lives in):
- pg_dump [db]: pg_dump(-h, "$DB_HOST", fleet) [subprocess]
- aws [cloud]: aws(s3, cp, "backups/fleet-$(date +%F).sql", "s3://$BACKUP_BUCKET/") [subprocess]
- shell [runtime, stdlib]: $(date +%F) [subprocess] ×2; echo("[fleet-ops] $1") [log]; logger(-t, fleet-ops, "$1") [log]; ls(-1t, backups/*.sql) [subprocess]; tail(-n, +"$((KEEP_BACKUPS + 1))") [subprocess]; xargs(-r, rm, --) [subprocess]

Round trips inside loops: none found.

Stack (tools this thread's files use — IR fact, project funnels first): pg_dump [db, 1 site]; aws [cloud, 1 site]

Cross-thread: reaches (none); reached by (none)
Tested by: no discovered test reaches this thread.
Configured by: `BACKUP_BUCKET`, `DB_HOST`, `KEEP_BACKUPS`, `RELEASE`. (the project declares no environment: no env template, compose, Dockerfile, systemd, pm2, k8s or deploy-workflow declaration was found)
Where static knowledge ends: 0 resolution gap(s), 0 runtime dispatch, 0 uncaptured, 0 boundary/boundaries with no tool

## Stack for this thread (IR fact — what its files import/call; a DECISION about a tool is stated separately below)
- database: pg_dump (1 site(s) in 1 file(s)) — CALLED here
- cloud SDK: aws (1 site(s) in 1 file(s)) — CALLED here

Stated policies about these tools: none. Nothing has been decided about them beyond what the code does.

## Constraints for this thread (STATED)
None of the stated constraints route to this thread.
