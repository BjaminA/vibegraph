# accounts-service

A small accounts service: users, sessions and the HTTP routes over them. Data
lives in an in-memory database whose schema is built by migrations, so every
start begins from an empty store and applies the migrations in order.

The code is plain TypeScript run by Node's type stripping. There are no
dependencies to install.

## Commands

    npm start     # serve on PORT (default 8080) and HOST (default 127.0.0.1)
    npm test      # every *.test.ts under src/, with node:test

Node 22.6 or later is needed.

## Layout

    src/
      server.ts         start: open the database, migrate, listen
      config.ts         settings from the environment
      clock.ts          the time, passed in so tests can fix it
      db/
        database.ts     the in-memory engine: tables, columns, rows
        operations.ts   the schema operations a migration may list
        apply.ts        one operation applied to a database
        migrate.ts      lists src/migrations/ and applies what is new
        errors.ts       DatabaseError and its codes
      migrations/       0001_..., 0002_..., one file per schema change
      users/            the user model, validation and the repository
      sessions/         sign-in sessions
      http/             routes and JSON helpers

## Migrations

Each file in `src/migrations/` is named `NNNN_description.ts` and exports `up`,
a list of operations from `src/db/operations.ts`:

    import type { Operation } from "../db/operations.ts";

    export const up: Operation[] = [
      { op: "addColumn", table: "users", column: "nickname", type: "text", nullable: true },
    ];

`migrate()` lists the folder, applies the files it has not applied yet in
number order, and records each one in the `_migrations` table. To change the
schema, add the next number.

## Users

A user has a login (lower-case letters, digits and hyphens), an email address,
a role (`member`, `admin` or `owner`) and, once disabled, the time it was
disabled. `src/users/repository.ts` is the only module that reads or writes the
`users` table; `src/users/user.ts` maps a row to a `User`.

## HTTP

    POST /users         {"login": "...", "email": "..."}   201 and the user
    GET  /users         every user
    GET  /users/:id     the user, or 404
