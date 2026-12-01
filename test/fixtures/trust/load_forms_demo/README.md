# load_forms_demo

Two packages only `lib/` may import. Pinned by `test/jsts_load_forms.test.mjs`.

- `lib/init.ts`: the allowed place. Static imports of both packages.
- `tools/cli.mjs`: outside the allowed place. It declares its names first and
  fills them inside a `try`: one package through a parenthesised assignment
  from `await import(...)`, the other through `createRequire(...)(...)`. Both
  rules must name it.
- `tools/inline.mjs`: outside the allowed place. It loads one package with no
  name bound (`require("…").start()` through a require made by
  `createRequire`). The rule must name it.
- `tools/clean.mjs`: imports neither. No rule names it.
