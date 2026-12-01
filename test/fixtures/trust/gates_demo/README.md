# gates_demo

Synthetic fixture for test:behaviour-gates (src/server/gate_behaviour.ts,
process_identity.ts). Gates no name table knows, recognised by what the
handler does with their answer:

- `web/app/api/op/route.ts`: `identifyCaller` returns `{ ok, status }`; the
  handler returns its status when it fails, and its definition answers 401/403.
- `web/app/api/chat/route.ts`: POST hands its work to `gated()` in the same
  file, which tests `gateMessage`, whose definition calls `requireSignedRequest`;
  DELETE refuses with a literal 403 when `isAdmin(…)` fails.
- `web/app/api/late/route.ts`: the same gate AFTER a subprocess runs: not a guard.
- `web/app/api/lookup/route.ts`: GET answers 404 when `findRow` fails: not a
  refusal of the caller, not a guard.
- `api/server.ts`: an Express route that refuses with 403 when `checkAccess` fails.
- `py/app.py`: a Flask route that aborts with 403 when `allowed()` fails.

The Next app is named as the architecture names it: "Next.js app · web".
