# zones_demo

A made-up project for `test:data-zones`: two processes share a file cache and a
database.

- `web/app/api/snapshot/route.ts` writes `company/{cn}/accounts/snapshot.json`
  as an array (checked by `lib/validate.ts`), with a meta file beside it.
- `mcp/src/build.ts` writes the same file as an object (its merge function is
  declared to return a `Record`), through an atomic-write helper.
- `mcp/src/financials.ts` reads the file and casts it to a list.
- `mcp/src/db.ts` upserts and reads `md.company` and `md.psc`, one query longer
  than the parser keeps.
- `scripts/prune.sh` deletes from `md.psc` with `psql -c`.
