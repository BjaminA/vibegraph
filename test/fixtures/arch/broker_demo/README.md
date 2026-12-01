# broker_demo

A made-up project for `test:arch-broker` and `test:broker-allows`: commands
handed to a platform's service, which starts them on its host.

- `@acme/relay-web` (the web app) and `@acme/relay-grpc` (a Node job, loaded
  with `await import`) are two clients of one service. Their roles are stated
  in `.vibegraph/constraints.json` (`platform`); no table knows them.
- `@acme/relay-store` (2026-11-03) is a third client of the same service,
  imported only by `web/lib/server/ledger.ts` (`server-only`, behind the route
  `web/app/api/balance/route.ts`): it reads, and hands no command. The broker
  lists it as a client with "no command seen through it".
- `bin/tool` is the dispatcher. It is installed as `tool-public` and
  `tool-metered`; the name it runs as decides the tier.
- `web/app/report/page.tsx` and `web/app/export/page.tsx` hand the service
  `tool-public` and `tool-metered`; `jobs/nightly.mjs` hands it
  `tool-metered`.
- `web/app/admin/page.tsx` hands it `bash`, with a script as bash's argument:
  allowing `bash` would allow everything, so a rule that the service may only
  be handed the two `tool-*` names reads this call as violated.
