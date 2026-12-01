# unstartable_demo

A made-up project for `test:walk-hygiene`: `legacy/src/index.ts` is a server
that imports `./routes/orders`, which is not in the tree, so it cannot start.
Its other imports are there: `./routes/health` is a module, and
`./data.json` is a file the parser does not read.
