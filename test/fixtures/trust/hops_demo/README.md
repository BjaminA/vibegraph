# hops_demo

A made-up project for `test:trust-hops`. Each file holds one shape a field
review found ranked wrongly:

- `web/app/report/[name]/page.tsx` hands a script path to a relay, the script
  runs another script, and that one sends its argument to `curl`. The
  argument is an operator's on paper; the page is what runs it.
- `tools/smoke.sh` sends its argument to `curl` too, but nothing runs it.
- `web/app/api/files/route.ts` checks a name with a regex and returns early,
  then shells out once per path built from it, in a loop.
- `mcp/server.ts` has three tools: one whose input schema pins its argument to
  a pattern, one pinned to an enum (the older `.tool` form), one not pinned.
- `web/lib/live.ts` calls a `listen` that is a function of its own, and a
  `.listen` on an object that is not a server.
- `web/app/api/*` is a Next.js app: one route checks who is calling, one only
  rate-limits, two do neither. `web/package.json` starts it on port 4000.
