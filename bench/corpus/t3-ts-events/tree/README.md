# commerce

The services behind the shop, kept in one repository. Each runs as its own
process.

- **billing**: invoices: creating them, recording payments, voiding them.
- **accounts**: customer accounts: opening, changing the email, closing.
- **shipping**: shipments: rate quotes, creating a shipment, marking it shipped.
- **core**: what the three share: the clock, ids, money helpers, typed errors,
  the logger, events and their delivery.

## Running

There is nothing to install. You need Node 20 or later and `tsx` on your path.

    npm run billing
    npm run accounts
    npm run shipping

Each service reads its settings from environment variables in its
`src/main.ts`: the log level, and `<SERVICE>_WEBHOOKS`, a comma-separated list
of `name=url` subscribers that receive the service's events.

## Layout

    packages/<service>/src/main.ts      wires the service for its process
    packages/<service>/src/<area>/      the operations, one module each, each with its test
    packages/<service>/src/webhooks/    delivery of the service's events to subscribers
    packages/core/src/                  the shared pieces

Operations take their dependencies (store, clock, ids, logger) as a first
argument and announce what happened with core's `emit(name, payload)`.

The services import core by relative path; there are no npm dependencies.

## Tests

    npm test

Tests call the operations directly with in-memory stores, a fixed clock and
sequential ids from `packages/core/src/testing.ts`, and read what was emitted
with `captureEvents()`.
