# External services in t

Every service the code or its deploy files give evidence for, and the evidence: a program the code runs, a host a request names (directly or through a constant), a credential a vendor's SDK reads, a deploy file or CI workflow. A service named nowhere here has no evidence in what was read (see coverage.md for what was not).

**Services** (1), each with the evidence that names it:
- **AWS** through aws: runs aws (ops/backup.sh:14)

**Programs the code runs** (6):
- `aws` (AWS): ops/backup.sh:14
- `curl`: ops/deploy.sh:26
- `make`: ops/deploy.sh:10
- `pg_dump`: ops/backup.sh:10
- `psql`: ops/deploy.sh:14
- `ssh`: ops/deploy.sh:19
