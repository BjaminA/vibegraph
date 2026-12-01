# sched_demo

A synthetic project whose processes are scheduled: four ways in its own
files, and the rest in a host's crontab, saved under `host/` as `vibegraph
host --from` reads it (the line that sets `API_KEY` checks a value is never
kept).

| schedule | where | runs |
|---|---|---|
| `0 2 * * 1-5` | host crontab | `jobs/nightly.py`, under `flock`, `nice`, with its output to `logs/nightly.log` |
| `*/15 9-16 * * 1-5` | host crontab | `ops/feed.sh` |
| `30 6 * * *` | host crontab | a script outside the repository |
| `0 1 * * 0` | host `cron.d/sched` | `python3 -m jobs.rollup` |
| `0 4 * * *` | `ecosystem.config.cjs` `cron_restart` | `dashboard/serve.py` |
| `*/30 * * * *` | `deploy/k8s/rollup-cronjob.yaml` | the CronJob `rollup` |
| `*-*-* 03:00` | `deploy/units/report.timer` | `jobs/report.py` (its service) |
| `0 5 * * *` | `.github/workflows/nightly.yml` | the workflow |

Pinned by `npm run test:schedules`.
