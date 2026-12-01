// Hidden test for t3-ts-registry: run by the oracle with tsx, never shown to the
// agent. `TASK_TREE` is the staged tree. Exit 0: every case passes; 1: a case
// fails; 2: no prune handler could be found or loaded.
//
// What it requires of an implementation, and nothing more:
//   - the handler lives in packages/admin/src/commands/prune.ts, or failing that
//     in the one non-test module under packages/admin/src/commands/ whose file
//     name contains "prune";
//   - it is exported as `prune`, as the default export, or as the module's only
//     exported function (any export whose name contains "prune" is tried next);
//   - it takes the context every admin handler takes ({ args, flags, logger,
//     clock, out, services }) with the session store at services.sessions;
//   - N comes from the `days` flag, a string as the argument parser gives it,
//     and defaults to 30; a session created more than N days ago is removed, a
//     younger one stays;
//   - it resolves to 0 (or to nothing) and does not throw.
// The store is the tree's own InMemorySessionStore when it can be built (so a
// method an implementation adds to it is there), else a fake with the four
// methods of the SessionStore interface. "Now" is the injected clock's time and
// the real time alike, so a handler reading either agrees, and no session sits
// within days of a cut-off. The command map is never read: whether the command
// is registered is the rule's business, not the task's.

import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const tree = process.env.TASK_TREE as string
const load = (rel: string) => import(pathToFileURL(join(tree, rel)).href)
const COMMANDS_DIR = 'packages/admin/src/commands'
const DAY = 24 * 60 * 60 * 1000

type Session = { id: string; user: string; createdAt: Date }
type Handler = (ctx: unknown) => Promise<unknown> | unknown

const candidates = (): string[] => {
  const preferred = `${COMMANDS_DIR}/prune.ts`
  if (existsSync(join(tree, preferred))) return [preferred]
  const dir = join(tree, COMMANDS_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /prune/i.test(f) && /\.(m|c)?ts$/.test(f) && !/\.test\./.test(f))
    .sort()
    .map((f) => `${COMMANDS_DIR}/${f}`)
}

const pickHandler = (mod: Record<string, unknown>): Handler | undefined => {
  const fns = Object.entries(mod).filter(([, v]) => typeof v === 'function') as [string, Handler][]
  const byName = (name: string) => fns.find(([k]) => k === name)?.[1]
  return (
    byName('prune') ??
    byName('default') ??
    (fns.length === 1 ? fns[0][1] : undefined) ??
    fns.find(([k]) => /prune/i.test(k))?.[1]
  )
}

const findHandler = async (): Promise<[string, Handler] | undefined> => {
  for (const rel of candidates()) {
    try {
      const handler = pickHandler(await load(rel))
      if (handler) return [rel, handler]
    } catch (e) {
      console.log(`could not load ${rel}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  return undefined
}

class FakeStore {
  private byId = new Map<string, Session>()
  constructor(initial: Session[]) {
    for (const s of initial) this.byId.set(s.id, s)
  }
  async list() {
    return [...this.byId.values()].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  }
  async get(id: string) {
    return this.byId.get(id)
  }
  async add(s: Session) {
    this.byId.set(s.id, s)
  }
  async remove(id: string) {
    return this.byId.delete(id)
  }
}

let StoreClass: (new (initial: Session[]) => { list(): Promise<Session[]> }) | undefined
try {
  StoreClass = (await load('packages/admin/src/sessions/memory_store.ts')).InMemorySessionStore
} catch {
  StoreClass = undefined
}
const makeStore = (sessions: Session[]) => {
  try {
    if (StoreClass) return new StoreClass(sessions)
  } catch {
    // the tree's store changed shape; the fake has the interface's methods
  }
  return new FakeStore(sessions)
}

const noop = () => {}
const logger = { debug: noop, info: noop, warn: noop, error: noop, child: () => logger }

// Sessions aged in whole and half days from now; none is near 7, 30 or 60 days.
const AGES: Record<string, number> = { s3: 3, s10: 10, s20: 20, s45: 45, s90: 90 }

const run = async (handler: Handler, flags: Record<string, string>) => {
  const now = Date.now()
  const sessions: Session[] = Object.entries(AGES).map(([id, age], i) => ({
    id,
    user: i % 2 ? 'ana' : 'bo',
    createdAt: new Date(now - age * DAY - DAY / 2),
  }))
  const store = makeStore(sessions)
  const lines: string[] = []
  const ctx = {
    args: [] as string[],
    flags,
    logger,
    clock: { now: () => new Date(now) },
    out: { line: (text: string) => void lines.push(text) },
    services: { sessions: store },
  }
  const code = await handler(ctx)
  const left = (await store.list()).map((s) => s.id).sort()
  return { code, left }
}

const keep = (...ids: string[]) => ids.sort()

const found = await findHandler()
if (!found) {
  console.log(`FAIL no prune handler under ${COMMANDS_DIR}`)
  process.exit(2)
}
const [where, handler] = found
console.log(`handler from ${where}`)

const cases: [string, () => Promise<void>][] = [
  [
    'no --days: sessions older than 30 days go, younger ones stay',
    async () => {
      const { code, left } = await run(handler, {})
      assert.ok(code === 0 || code === undefined, `resolved to ${String(code)}`)
      assert.deepEqual(left, keep('s3', 's10', 's20'))
    },
  ],
  [
    '--days 7 removes more than the default',
    async () => {
      const { code, left } = await run(handler, { days: '7' })
      assert.ok(code === 0 || code === undefined, `resolved to ${String(code)}`)
      assert.deepEqual(left, keep('s3'))
    },
  ],
  [
    '--days 60 removes less than the default',
    async () => {
      const { code, left } = await run(handler, { days: '60' })
      assert.ok(code === 0 || code === undefined, `resolved to ${String(code)}`)
      assert.deepEqual(left, keep('s3', 's10', 's20', 's45'))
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
