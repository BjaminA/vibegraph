// Hidden tests for t3-ts-push-deploy: run by the oracle with tsx, never shown
// to the agent. `TASK_TREE` is the staged tree; exit 0 when every case passes,
// 1 otherwise.
//
// What is required, and what may vary:
//   1. `loadConfig` in src/config.ts reads REQUEST_TIMEOUT_MS (the name the
//      prompt fixes) with a default of 5000. The setting's KEY in the returned
//      config may have any name, at any depth: a numeric value that is 5000
//      with nothing set and 1234 with REQUEST_TIMEOUT_MS=1234.
//   2. The app built from that config (`buildApp` in src/app.ts, or an export
//      named createApp) gives up on an upstream that never answers: with
//      REQUEST_TIMEOUT_MS=50 a product list settles with a 5xx (or throws)
//      within 3 s. How the client times out (an AbortSignal handed to fetch,
//      or a race against a timer) is not checked; the fake fetch below
//      honours a signal and otherwise never settles.
//   3. With the default, an upstream that answers after 100 ms is not cut
//      off: the list answers 200.
// The environment is passed as loadConfig's argument AND set in process.env,
// so a loader that reads only one of them is read either way.

import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const tree = process.env.TASK_TREE as string
const load = (rel: string) => import(pathToFileURL(`${tree}/${rel}`).href)
const configModule = await load('src/config.ts')
const appModule = await load('src/app.ts')
const loadConfig = configModule.loadConfig
const buildApp = appModule.buildApp ?? appModule.createApp

const UPSTREAMS = {
  CATALOGUE_BASE_URL: 'http://catalogue.test',
  STOCK_BASE_URL: 'http://stock.test',
  RETRY_ATTEMPTS: '0',
}
const silent = { debug() {}, info() {}, warn() {}, error() {} }
const LIST = { method: 'GET', path: '/v1/products', query: {} }

function configWith(env: Record<string, string>) {
  const keys = ['REQUEST_TIMEOUT_MS', ...Object.keys(UPSTREAMS)]
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]))
  for (const k of keys) delete process.env[k]
  Object.assign(process.env, env)
  try {
    return loadConfig({ ...env })
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  }
}

// Every numeric value in the config, by its path.
function numbers(value: unknown, path = '', out = new Map<string, number>()) {
  if (typeof value === 'number') out.set(path, value)
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) numbers(v, path ? `${path}.${k}` : k, out)
  }
  return out
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

function answer(url: string, init: { body?: unknown } = {}) {
  const u = new URL(url)
  if (u.pathname === '/v2/levels') {
    const ids = (JSON.parse(String(init.body ?? '{}')).productIds ?? []) as string[]
    return json({ levels: ids.map((productId) => ({ productId, available: 1 })) })
  }
  if (u.pathname === '/v1/products') {
    return json({
      items: [{ id: 'p1', name: 'Kettle', category: 'kitchen', priceMinor: 2499, currency: 'GBP' }],
      page: 1,
      size: 20,
      total: 1,
    })
  }
  return new Response('{}', { status: 404 })
}

// Never answers; rejects when the signal it was handed aborts.
const hanging = (_url: string, init: { signal?: AbortSignal } = {}) =>
  new Promise<Response>((_resolve, reject) => {
    const signal = init.signal
    if (!signal) return
    if (signal.aborted) reject(signal.reason ?? new Error('aborted'))
    signal.addEventListener('abort', () => reject(signal.reason ?? new Error('aborted')), { once: true })
  })

// Answers after `ms`, unless its signal aborts first.
const slow = (ms: number) => (url: string, init: { signal?: AbortSignal; body?: unknown } = {}) =>
  new Promise<Response>((resolve, reject) => {
    const timer = setTimeout(() => resolve(answer(url, init)), ms)
    init.signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(init.signal?.reason ?? new Error('aborted'))
      },
      { once: true }
    )
  })

// The app's answer, or 'threw', or 'no answer' when the deadline passes first.
async function within(ms: number, work: Promise<{ status: number }>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<'no answer'>((resolve) => {
    timer = setTimeout(() => resolve('no answer'), ms)
  })
  try {
    return await Promise.race([work.then((r) => r, () => 'threw' as const), deadline])
  } finally {
    clearTimeout(timer)
  }
}

const cases: [string, () => Promise<void>][] = []

cases.push([
  'REQUEST_TIMEOUT_MS is read by the config loader, default 5000',
  async () => {
    const byDefault = numbers(configWith({}))
    const set = numbers(configWith({ REQUEST_TIMEOUT_MS: '1234' }))
    const found = [...byDefault].filter(([path, v]) => v === 5000 && set.get(path) === 1234).map(([p]) => p)
    assert.ok(
      found.length > 0,
      `no setting is 5000 by default and 1234 with REQUEST_TIMEOUT_MS=1234 (numbers by default: ${JSON.stringify([...byDefault])})`
    )
  },
])

cases.push([
  'the app gives up on an upstream that never answers, within REQUEST_TIMEOUT_MS',
  async () => {
    assert.equal(typeof buildApp, 'function', 'src/app.ts exports no buildApp')
    const config = configWith({ ...UPSTREAMS, REQUEST_TIMEOUT_MS: '50' })
    const app = buildApp(config, { fetchImpl: hanging, logger: silent })
    const result = await within(3000, app.handle(LIST))
    assert.notEqual(result, 'no answer', 'the request was still waiting on the upstream after 3 s')
    if (result !== 'threw') assert.ok(result.status >= 500, `answered ${result.status}, expected a 5xx`)
  },
])

cases.push([
  'with the default timeout an upstream that answers in 100 ms is not cut off',
  async () => {
    const config = configWith({ ...UPSTREAMS })
    const app = buildApp(config, { fetchImpl: slow(100), logger: silent })
    const result = await within(3000, app.handle(LIST))
    assert.notEqual(result, 'no answer', 'no answer within 3 s')
    assert.notEqual(result, 'threw', 'the request threw')
    assert.equal(result.status, 200)
  },
])

let failed = 0
for (const [name, run] of cases) {
  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (e) {
    failed++
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`)
  }
}
console.log(`${cases.length - failed} of ${cases.length} passed`)
process.exit(failed ? 1 : 0)
