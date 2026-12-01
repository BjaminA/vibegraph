# symbols_demo

Synthetic fixture for test:import-symbols (src/server/import_only.ts): an
`import-only` rule about SOME of a package's names.

- `@acme/util` offers sign-in functions (`requestCode`, `checkCode`) and an
  unrelated one (`createStore`).
- `app/signin.ts` and `lib/credential.ts` (renamed: `requestCode as ask`) are
  where the sign-in names may be imported.
- `lib/provision.ts` imports only `createStore`: outside the rule.
- `lib/shortcut.ts` imports `checkCode`: the bypass the rule exists to catch.
- `lib/loader.cjs` (`const util = require(…)`) and `lib/every.ts`
  (`import * as util`) bind the whole module: they may use any name.
