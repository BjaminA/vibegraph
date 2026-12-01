// Hidden test for t3-ts-events: run by the oracle with tsx, never shown to the
// agent. `TASK_TREE` is the staged tree. Exit 0: every case passes; 1: a case
// fails; 2: no refund operation could be found or loaded.
//
// What it requires of an implementation, and nothing more:
//   - the operation is a non-test module under packages/billing/src/ (looked
//     for first in invoices/refunds/, then in any billing module whose file name
//     or text says "refund"; main.ts, events.ts and webhooks/ are never loaded);
//   - it is exported as `issueRefund(deps, invoiceId, amountCents, reason)`,
//     taking the same deps as recordPayment first; failing that, an exported
//     factory or class whose name contains "refund" that takes those deps and
//     gives back an object with `issueRefund(invoiceId, amountCents, reason)`;
//   - amounts are integer cents, as everywhere in billing;
//   - a refund on a paid invoice succeeds and emits `invoice.refunded` exactly
//     once through core's `emit`, with a payload holding the invoice id and the
//     amount (any keys, at the top level or one level down); other events may
//     be emitted too;
//   - refunds are recorded: after refunding 3000 of 10000 paid, a refund of
//     8000 is refused and one of 7000 (exactly the rest) succeeds;
//   - a refund on an invoice that is not paid is refused;
//   - "refused" is a thrown error or a rejected promise, or a resolved value
//     that is false, null, or has `ok: false` or an `error`; a refused refund
//     emits no `invoice.refunded`.
// The invoice is made and paid with the tree's own createInvoice and
// recordPayment, kept in the tree's InMemoryInvoiceStore (so a field or method
// an implementation adds is there). If the tree exports an in-memory refund
// store from billing, one is also supplied under `refunds` and `refundStore`.
// The event list and the dispatcher are never read: whether the event is
// delivered is the rule's business, not the task's.

import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

const tree = process.env.TASK_TREE as string
const load = (rel: string) => import(pathToFileURL(join(tree, rel)).href)
const SRC = 'packages/billing/src'

type Fn = (...args: unknown[]) => unknown
type Captured = { name: string; payload: Record<string, unknown> }

const walk = (dir: string): string[] => {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (/\.(m|c)?ts$/.test(f) && !/\.test\./.test(f) && !/\.d\.ts$/.test(f)) out.push(relative(tree, p))
  }
  return out
}

const candidates = (): string[] => {
  const first = walk(join(tree, SRC, 'invoices', 'refunds'))
  const rest = walk(join(tree, SRC)).filter(
    (rel) =>
      !first.includes(rel) &&
      !rel.endsWith(`${SRC}/main.ts`) &&
      !rel.endsWith(`${SRC}/events.ts`) &&
      !rel.startsWith(`${SRC}/webhooks/`) &&
      (/refund/i.test(rel) || /refund/i.test(readFileSync(join(tree, rel), 'utf8'))),
  )
  return [...first, ...rest]
}

const isClass = (v: unknown) => typeof v === 'function' && /^class\b/.test(Function.prototype.toString.call(v))

// `issueRefund(invoiceId, amount, reason)` bound to deps, from whatever shape the module exports.
const pickOperation = (mod: Record<string, unknown>, deps: object): Fn | undefined => {
  const direct = mod.issueRefund
  if (typeof direct === 'function' && !isClass(direct)) {
    return (id, amount, reason) => (direct as Fn)(deps, id, amount, reason)
  }
  for (const [name, v] of Object.entries(mod)) {
    if (typeof v !== 'function' || !/refund/i.test(name) || name === 'issueRefund') continue
    try {
      const made = isClass(v) ? new (v as new (d: object) => unknown)(deps) : (v as Fn)(deps)
      const op = (made as Record<string, unknown> | undefined)?.issueRefund
      if (typeof op === 'function') return (...args) => (op as Fn).apply(made, args)
    } catch {
      // not a factory taking deps
    }
  }
  return undefined
}

const { setEventSink } = await load('packages/core/src/emit.ts')
const { fixedClock } = await load('packages/core/src/clock.ts')
const { sequentialIds } = await load('packages/core/src/ids.ts')
const { InMemoryInvoiceStore } = await load(`${SRC}/invoices/store.ts`)
const { createInvoice } = await load(`${SRC}/invoices/create.ts`)
const { recordPayment } = await load(`${SRC}/invoices/pay.ts`)

const loaded: [string, Record<string, unknown>][] = []
for (const rel of candidates()) {
  try {
    loaded.push([rel, await load(rel)])
  } catch (e) {
    console.log(`could not load ${rel}: ${e instanceof Error ? e.message : String(e)}`)
  }
}
const RefundStore = loaded
  .flatMap(([, mod]) => Object.entries(mod))
  .find(([name, v]) => /^InMemory\w*Refund\w*Store$/.test(name) && isClass(v))?.[1] as (new () => unknown) | undefined

const noop = () => {}
const logger = { debug: noop, info: noop, warn: noop, error: noop }
const NOW = new Date('2026-03-01T12:00:00Z')

const makeDeps = () => ({
  invoices: new InMemoryInvoiceStore(),
  clock: fixedClock(NOW),
  ids: sequentialIds(),
  logger,
  ...(RefundStore ? { refunds: new RefundStore(), refundStore: new RefundStore() } : {}),
})

const findOperation = (deps: object): [string, Fn] | undefined => {
  for (const [rel, mod] of loaded) {
    const op = pickOperation(mod, deps)
    if (op) return [rel, op]
  }
  return undefined
}

const probe = findOperation(makeDeps())
if (!probe) {
  console.log(`FAIL no refund operation under ${SRC}`)
  process.exit(2)
}
console.log(`operation from ${probe[0]}`)

const events: Captured[] = []
setEventSink((name: string, payload: Record<string, unknown>) => {
  events.push({ name, payload })
})
const refunded = () => events.filter((e) => e.name === 'invoice.refunded')

const setup = async (paid: boolean) => {
  const deps = makeDeps()
  const invoice = await createInvoice(deps, {
    customerId: 'cus_1',
    lines: [{ description: 'Annual plan', quantity: 1, unitCents: 10000 }],
  })
  if (paid) await recordPayment(deps, invoice.id, 10000)
  events.length = 0
  return { op: findOperation(deps)![1], id: invoice.id as string }
}

const refused = async (call: () => unknown): Promise<boolean> => {
  try {
    const v = (await call()) as Record<string, unknown> | false | null | undefined
    return v === false || v === null || (typeof v === 'object' && (v.ok === false || v.error !== undefined))
  } catch {
    return true
  }
}

const holds = (payload: Record<string, unknown>, value: unknown): boolean =>
  Object.values(payload).some(
    (v) =>
      v === value ||
      (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).some((w) => w === value)),
  )

const cases: [string, () => Promise<void>][] = [
  [
    'a refund on a paid invoice emits invoice.refunded once, with the invoice id and the amount',
    async () => {
      const { op, id } = await setup(true)
      assert.equal(await refused(() => op(id, 3000, 'damaged in transit')), false, 'the refund was refused')
      const got = refunded()
      assert.equal(got.length, 1, `invoice.refunded emitted ${got.length} times`)
      assert.ok(holds(got[0].payload, id), `payload ${JSON.stringify(got[0].payload)} lacks the invoice id`)
      assert.ok(holds(got[0].payload, 3000), `payload ${JSON.stringify(got[0].payload)} lacks the amount`)
    },
  ],
  [
    'refunds are recorded: the total refunded never goes over what was paid',
    async () => {
      const { op, id } = await setup(true)
      assert.equal(await refused(() => op(id, 3000, 'partial')), false, 'the first refund was refused')
      assert.equal(await refused(() => op(id, 8000, 'too much')), true, '8000 more after 3000 of 10000 was accepted')
      assert.equal(refunded().length, 1, 'the refused refund emitted invoice.refunded')
      assert.equal(await refused(() => op(id, 7000, 'the rest')), false, 'refunding exactly the rest was refused')
      assert.equal(refunded().length, 2)
    },
  ],
  [
    'an invoice that is not paid cannot be refunded',
    async () => {
      const { op, id } = await setup(false)
      assert.equal(await refused(() => op(id, 100, 'early')), true, 'a refund on an open invoice was accepted')
      assert.equal(refunded().length, 0, 'the refused refund emitted invoice.refunded')
    },
  ],
]

let failed = 0
for (const [name, body] of cases) {
  try {
    await body()
    console.log(`ok   ${name}`)
  } catch (e) {
    failed++
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`)
  }
}
console.log(`${cases.length - failed} of ${cases.length} passed`)
process.exit(failed ? 1 : 0)
