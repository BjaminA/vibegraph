# runs_in_demo

A made-up Next.js app for `test:runs-in`: where each file runs.

- `web/app/page.tsx` is a server component (a Next.js convention). It renders
  `components/Dashboard.tsx`, which says `"use client"`.
- The dashboard imports `lib/rpc.ts`, a gRPC client that runs in the browser
  and reads a variable the browser never gets. It imports `lib/types.ts` for
  types only, and calls `app/actions.ts`, a `"use server"` module.
- `lib/format.ts` is imported by both halves.
- `lib/db.ts` and `lib/secrets.ts` say `server-only`; `components/Leaky.tsx`
  imports the second one from the browser.
- `lib/config.ts` makes a secret-named variable public.
- `lib/orphan.ts` is imported by nothing.
- `scripts/seed.py` runs on a host.
- `worker/src/sync.ts` is imported by nothing, and its package depends on no
  browser framework.
