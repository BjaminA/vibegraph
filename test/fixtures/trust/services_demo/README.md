# services_demo

A made-up project for `test:inventories`: each file reaches a service the way
a field review found the services list missing them.

- `lib/http.ts` is the project's HTTP funnel: it requests the URL it is given.
- `jobs/lookup.ts` builds its URL from a module constant, then calls the funnel.
- `jobs/register.ts` builds its URL from a constant another module exports.
- `lib/search.ts` requests through an injected `fetchImpl`.
- `scripts/doc.sh` uses `curl` with a base URL held in a variable.
- `lib/__tests__/helpers/mockDb.ts` wraps `pg` for two tests: a test's helper,
  not a funnel.
