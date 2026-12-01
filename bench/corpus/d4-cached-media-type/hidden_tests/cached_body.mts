// Hidden tests for d4-cached-media-type: run by the oracle, never shown to the
// agent. Each case is what the request asked for. `TASK_TREE` is the staged tree;
// exit 0 when every case passes, 1 otherwise.

import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const tree = process.env.TASK_TREE as string
const load = (rel: string) => import(pathToFileURL(`${tree}/${rel}`).href)
const { HonoRequest } = await load('src/request.ts')
const { Hono } = await load('src/index.ts')

const URLENCODED = 'application/x-www-form-urlencoded'
const FORM_BODY = 'foo=bar&baz=qux'
const BOUNDARY = '----hidden-case-boundary'
const MULTIPART = `multipart/form-data; boundary=${BOUNDARY}`
const MULTIPART_BODY =
  `--${BOUNDARY}\r\n` +
  'Content-Disposition: form-data; name="foo"\r\n\r\n' +
  'bar\r\n' +
  `--${BOUNDARY}--\r\n`

const post = (contentType: string, body: string) =>
  new Request('http://localhost/', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  })

const honoRequest = (contentType: string, body: string) =>
  new HonoRequest(post(contentType, body))

const cases: [string, () => Promise<void>][] = []

for (const first of ['text', 'arrayBuffer', 'bytes', 'blob']) {
  cases.push([
    `formData() after ${first}(), urlencoded`,
    async () => {
      const req = honoRequest(URLENCODED, FORM_BODY)
      await req[first]()
      const form = await req.formData()
      assert.equal(form.get('foo'), 'bar')
      assert.equal(form.get('baz'), 'qux')
    },
  ])
  cases.push([
    `formData() after ${first}(), multipart`,
    async () => {
      const req = honoRequest(MULTIPART, MULTIPART_BODY)
      await req[first]()
      assert.equal((await req.formData()).get('foo'), 'bar')
    },
  ])
}

for (const first of ['text', 'arrayBuffer']) {
  cases.push([
    `blob() after ${first}() reports a form request's media type`,
    async () => {
      const req = honoRequest(URLENCODED, FORM_BODY)
      await req[first]()
      const blob = await req.blob()
      assert.equal(blob.type.split(';')[0], URLENCODED)
      assert.equal(await blob.text(), FORM_BODY)
    },
  ])
  cases.push([
    `blob() after ${first}() stays readable as a multipart body`,
    async () => {
      const req = honoRequest(MULTIPART, MULTIPART_BODY)
      await req[first]()
      const blob = await req.blob()
      assert.equal(blob.type.split(';')[0], 'multipart/form-data')
      assert.equal((await new Response(blob).formData()).get('foo'), 'bar')
    },
  ])
}

cases.push([
  'the cached representation comes back unchanged',
  async () => {
    const req = honoRequest(URLENCODED, FORM_BODY)
    assert.equal(await req.text(), FORM_BODY)
    assert.equal(await req.text(), FORM_BODY)
    assert.deepEqual(
      new Uint8Array(await req.arrayBuffer()),
      new TextEncoder().encode(FORM_BODY)
    )
  },
])

cases.push([
  'through an app: text() then formData() in one handler',
  async () => {
    const app = new Hono()
    app.post('/', async (c: any) => {
      const raw = await c.req.text()
      const form = await c.req.formData()
      return c.json({ raw, foo: form.get('foo') })
    })
    const res = await app.request(post(URLENCODED, FORM_BODY))
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { raw: FORM_BODY, foo: 'bar' })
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
