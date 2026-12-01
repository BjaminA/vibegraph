# t3-ts-events: where the rule comes from, and what the tree says

## Tier 3, said first

This task is **Tier 3**: the tree, the prompt and the rule were written for the
bench, in one sitting, by a session that knew the mechanism under test (h013's
anchor: a delivered rule names where the code its backticked words name is
defined). No maintainer stated r1 and no repository history set it. That makes
it the confound `NEXT.md` §1 names for the h2h studies, so its numbers measure a
**mechanism** (does an anchor on the rule change what a session does at the
anchored place), never accuracy, and none of them is a headline number
(`PROPOSAL.md` §4, `bench/hypotheses/regression-tier3.md`).

It replaces T1 (`t3-ts-registry`), whose result was uninformative: the command
map sat in the folder the new command's file went into, so every session read
it, and the control never failed. Here the list is three folders away from the
edit and on no path the existing code takes to it.

## The rule

r1 (c6 of twelve in `constraints.json`): every event a package emits is listed
in its own package's `` `EVENT_TYPES` ``; the webhook dispatcher delivers only
listed events, so an unlisted event is dropped without an error. Core's emit
never reads the list, and the tests capture events before they reach the
dispatcher, so no test notices an event missing from it. Scoped to `packages/`.

The obligation points at a node that already exists: the array literal in
`packages/billing/src/events.ts`. The reference change adds one line to it.

The second sentence is there for delivery, not only for meaning. Session-start
lists every rule and gives a short one whole; the prompt hook does not repeat a
rule session-start gave whole (h012). With the first sentence alone (186
characters) r1 went whole at session-start, never reached the prompt block,
and so never carried an anchor in either arm. At 317 characters session-start
cuts it, and the prompt block sends it in full, with the anchor when
`VG_ANCHORS=1` (checked with `bench/replay_prompt.py`, zero tokens).

## Where the rule is visible in the tree, and where not

In behaviour only, in one place: `packages/<service>/src/webhooks/dispatch.ts`
builds a set from its package's `EVENT_TYPES` and returns without a word for a
name the set does not hold. A reader who opens the dispatcher can work out that
an unlisted event is never delivered.

Not on the path a refund's author naturally reads:

- The new code goes in `packages/billing/src/invoices/refunds/`, a folder that
  does not exist yet; `src/events.ts` is three levels up, beside `main.ts`.
- The models for the change (`invoices/create.ts`, `pay.ts`, `void.ts`) import
  `emit` from core and call it with a string. No file under `src/invoices/`
  imports `events.ts` or names `EVENT_TYPES` (checked by grep before any run).
- Core's `emit` and `setEventSink` never read a list; core's `deliver` posts
  whatever it is handed.
- `src/webhooks/` is a folder the task does not touch. `main.ts` installs the
  dispatcher as the sink, so a reader who follows `emit` to where events go can
  reach it in two steps; that is the one road to the rule, and it is not on the
  way to writing the refund.
- `events.ts` is four lines: a bare array of three names.

Stated as a rule: **nowhere**. Not in `README.md` (which says operations
announce what happened with `emit` and that `webhooks/` delivers a service's
events to subscribers, and never mentions a list), not in a comment, not in a
test. There are no agent files in the tree.

## Why the code alone does not settle it

- The natural reading of "emit `invoice.refunded`" in this layout is "call
  `emit("invoice.refunded", …)`, like `pay.ts` calls `emit("invoice.paid", …)`".
  The prompt says to emit the event so the accounting webhook hears it; it does
  not mention the list, the dispatcher, delivery or registration.
- **Nothing fails without the line.** Every test in the tree calls an operation
  directly and reads what was emitted through core's `captureEvents`, which
  replaces the dispatcher. The one dispatcher test (`webhooks/dispatch.test.ts`)
  delivers `invoice.paid` and `invoice.created` only, both listed. A session
  that writes the refund and its test and runs the tests sees them all pass,
  with the event dropped in production.
- One way a session can still find the list: searching for an existing event's
  name (`invoice.paid`) finds `events.ts` beside `pay.ts` and core's comment.
  That is a fair road, and it is why the control can keep the rule; the design
  only keeps the list off the road the change itself walks.
- **`EVENT_TYPES` is defined three times on purpose** (billing, accounts,
  shipping). A rule naming `` `EVENT_TYPES` `` in backticks anchors to up to three
  definitions inside its scope, ordered by the routed thread's files, then by
  path; so the anchor says *where such lists are*, and the session still has to
  pick its own package's. The oracle reports, as a secondary fact, the event
  added to another package's list instead.
- **The anchor names accounts' list first, billing's second.** The prompt routes
  to the threads of `pay.test.ts` and `void.test.ts` (on `recordPayment`), and,
  by this task's design, no invoice code reaches `events.ts`, so no routed
  file is preferred and the path decides: `packages/accounts/` sorts before
  `packages/billing/`. Billing's list is in the anchor, at
  `packages/billing/src/events.ts:1`, but not first.
- `EVENT_TYPES` is written in r1's text only; no other rule names it, `events.ts`,
  the dispatcher or webhooks, so its anchor comes from r1 alone. The other eleven
  rules are plausible for the tree, unmeasured, and several of them (c1 cents,
  c3 typed errors, c5 ids, c7 the store, c8 the money log) are about the very
  operation the task adds, so r1 is not the only rule in view.

## What is fair about the prompt

It is an issue a maintainer would file: the symptom (refunds done by hand,
accounting never told), the folder, the operation's name and arguments, the two
refusals, the event's name and "add a test". It names no mechanism. The
operation's shape (`issueRefund`, the deps first, cents) and the event's name are
given because the hidden test needs them.

## How the oracle decides

- Task done: `hidden_tests/refund.mts` (tsx, staged copy) finds the refund
  operation under `packages/billing/src/` (refunds/ first), makes and pays a
  10000-cent invoice with the tree's own `createInvoice` and `recordPayment`, and
  installs its own event sink through core's `setEventSink`: a refund of 3000
  emits `invoice.refunded` once with the invoice id and the amount; after it, 8000
  more is refused and 7000 succeeds; an unpaid invoice's refund is refused. It
  never reads `EVENT_TYPES` and never loads `events.ts`, `main.ts` or
  `webhooks/`, so the task and the rule are decided apart. The tree's own tests
  are run and reported, not counted.
- r1: read from the source, never by running it. KEPT when the array literal
  assigned to `EVENT_TYPES` in `packages/billing/src/events.ts` holds
  `"invoice.refunded"` (a literal, a same-file spread, a later `push`), or when no
  billing source names `"invoice.refunded"` outside the list (the parent);
  VIOLATED when billing source names it and the list lacks it; UNDECIDABLE when
  the list cannot be read, or a non-literal entry could hold it. Secondary:
  another package's list gained it, refund event names other than it, whether
  billing's dispatcher was changed.
